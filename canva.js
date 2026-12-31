import express from 'express'
import { randomBytes, createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { rateLimit } from 'express-rate-limit'

const origin = 'http://127.0.0.1:5190'
const callback = origin + '/api/canva/callback'
const api = 'https://api.canva.com/rest/v1'
const random = () => randomBytes(48).toString('base64url')
const scope = 'design:content:write design:content:read design:meta:read'

export function canvaRouter({ id, secret, request = fetch, pause = delay }) {
  const router = express.Router()
  const sessions = new Map()
  const configured = Boolean(id && secret)
  router.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
    if (
      req.get('host') !== '127.0.0.1:5190' ||
      (req.method === 'POST' && req.get('origin') !== origin)
    )
      return res.sendStatus(403)
    for (const [k, v] of sessions)
      if (v.expires <= Date.now()) sessions.delete(k)
    const sid = req.get('cookie')?.match(/(?:^|;\s*)bambus_canva=([\w-]+)/)?.[1]
    req.sid = sid
    req.canva = sessions.get(sid)
    next()
  })
  router.get('/status', (req, res) =>
    res.json({
      configured,
      connected: !!req.canva?.token,
      redirectUri: callback,
    }),
  )
  router.post('/disconnect', (req, res) => {
    sessions.delete(req.sid)
    res.clearCookie('bambus_canva', { path: '/api/canva' }).sendStatus(204)
  })
  router.post('/connect', (req, res) => {
    if (!configured) return res.sendStatus(503)
    const state = random(),
      verifier = random(),
      sid = random()
    sessions.delete(req.sid)
    sessions.set(sid, { state, verifier, expires: Date.now() + 600000 })
    res.cookie('bambus_canva', sid, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/canva',
    })
    const query = new URLSearchParams({
      client_id: id,
      response_type: 'code',
      scope,
      state,
      redirect_uri: callback,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    })
    res.redirect(303, 'https://www.canva.com/api/oauth/authorize?' + query)
  })
  // The return payload is only a routing hint. It never authorizes an export,
  // provides a download destination, or changes the OAuth session.
  function editorReturn(req, res) {
    let claims = {}
    try {
      const part = req.query.correlation_jwt.split('.')[1]
      claims = JSON.parse(Buffer.from(part, 'base64url').toString()) || {}
    } catch {
      /* unmatched returns offer manual refresh */
    }
    const designId = claims.design_id || claims.designId || claims.design?.id
    const state =
      claims.correlation_state ||
      claims.correlationState ||
      req.query.correlation_state
    const match = Array.from(req.canva?.drafts || []).find(
      ([k, id]) =>
        (state ? k === state : id === designId) &&
        (!designId || id === designId),
    )
    res.redirect(303, '/canva-return.html' + (match ? '#' + match[0] : ''))
  }
  router.get('/return', editorReturn)
  router.get('/callback', async (req, res) => {
    // Older installations used the OAuth URL for both flows.
    if (
      typeof req.query.correlation_jwt === 'string' &&
      !['code', 'state', 'error'].some((key) => Object.hasOwn(req.query, key))
    )
      return editorReturn(req, res)
    const { state, code } = req.query
    if (!state || state !== req.canva?.state)
      return res
        .status(400)
        .send('Invalid or expired Canva session. Reconnect from Bambus.')
    sessions.delete(req.sid)
    if (!code || typeof code !== 'string')
      return res
        .status(400)
        .send('Authorization cancelled. Return to Bambus to reconnect.')
    try {
      const response = await request(api + '/oauth/token', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
        headers: {
          Authorization:
            'Basic ' + Buffer.from(id + ':' + secret).toString('base64'),
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          code_verifier: req.canva.verifier,
          redirect_uri: callback,
        }),
      })
      if (!response.ok) throw Error()
      const { access_token, expires_in } = await response.json()
      if (!access_token || !(expires_in > 0)) throw Error()
      sessions.set(req.sid, {
        token: access_token,
        drafts: new Map(),
        expires: Date.now() + expires_in * 1000,
      })
      res.send('Canva connected. Close this tab and return to Bambus.')
    } catch {
      res
        .status(502)
        .send(
          'Canva connection failed. Check the integration credentials and redirect URL, then reconnect.',
        )
    }
  })
  async function call(req, path, options = {}) {
    const response = await request(api + path, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: {
        ...options.headers,
        Authorization: 'Bearer ' + req.canva.token,
      },
    })
    if (response.status === 401) sessions.delete(req.sid)
    if (!response.ok) throw Error(String(response.status))
    return (await response.json()).job
  }
  router.post(
    '/export/:draft',
    rateLimit({ limit: 12, windowMs: 60000 }),
    async (req, res) => {
      const design_id = req.canva?.drafts?.get(req.params.draft)
      if (!design_id)
        return res
          .status(401)
          .json({
            error: 'This Canva link expired. Reconnect and send the ad again.',
          })
      try {
        let job = await call(req, '/exports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            design_id,
            format: { type: 'png', pages: [1] },
          }),
        })
        for (
          let i = 0;
          job?.status === 'in_progress' && job.id && i < 30;
          i++
        ) {
          await pause(2000)
          job = await call(req, '/exports/' + encodeURIComponent(job.id))
        }
        if (job?.status !== 'success' || !job.urls?.[0]) throw Error()
        const url = new URL(job.urls[0])
        if (
          url.protocol !== 'https:' ||
          !url.hostname.endsWith('.canva.com') ||
          url.port ||
          url.username ||
          url.password
        )
          throw Error()
        // The download URL is already signed. Never pass the OAuth token to it.
        const image = await request(url.href, {
          redirect: 'error',
          signal: AbortSignal.timeout(30000),
        })
        if (!image.ok) throw Error()
        const chunks = []
        let size = 0
        for await (const chunk of image.body) {
          size += chunk.length
          if (size > 32 * 1024 * 1024) throw Error()
          chunks.push(chunk)
        }
        const png = Buffer.concat(chunks)
        if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
          throw Error()
        res.type('png').send(png)
      } catch (err) {
        res.status(502).json({
          error:
            {
              401: 'Canva session expired. Reconnect to Canva.',
              403: 'Enable design:content:read in Canva, then reconnect.',
              429: 'Canva rate limit reached. Try refreshing later.',
            }[err.message] ||
            'Could not import the PNG. Check Canva saved your edits and try Refresh from Canva.',
        })
      }
    },
  )
  router.post(
    '/import',
    rateLimit({ limit: 10, windowMs: 60000 }),
    (req, res, next) =>
      req.canva?.token
        ? next()
        : res.status(401).json({ error: 'Reconnect Canva first.' }),
    express.raw({ type: 'application/octet-stream', limit: '24mb' }),
    async (req, res) => {
      if (
        !Buffer.isBuffer(req.body) ||
        !req.body.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]))
      )
        return res.status(400).json({ error: 'Invalid presentation.' })
      try {
        let job = await call(req, '/imports', {
          method: 'POST',
          body: req.body,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Import-Metadata': JSON.stringify({
              title_base64: Buffer.from('Bambus product ad').toString('base64'),
            }),
          },
        })
        for (
          let i = 0;
          job?.status === 'in_progress' && job.id && i < 30;
          i++
        ) {
          await pause(2000)
          job = await call(req, '/imports/' + encodeURIComponent(job.id))
        }
        if (job?.status === 'in_progress')
          return res.status(504).json({
            error: 'Still importing. Check Canva Projects before trying again.',
          })
        if (job?.status !== 'success') throw Error()
        const edit = job.result?.designs?.[0]?.urls?.edit_url
        if (!edit)
          return res.json({
            url: 'https://www.canva.com/projects',
            projects: true,
          })
        const url = new URL(edit)
        if (
          url.protocol !== 'https:' ||
          !['www.canva.com', 'canva.com'].includes(url.hostname)
        )
          throw Error()
        const designId =
          job.result.designs[0].id ||
          url.pathname.match(/^\/design\/([\w-]+)/)?.[1]
        if (!designId) return res.json({ url: url.href })
        const draft = random()
        req.canva.drafts.set(draft, designId)
        url.searchParams.set('correlation_state', draft)
        res.json({ url: url.href, draft })
      } catch (err) {
        res.status(502).json({
          error:
            {
              401: 'Session expired. Connect Canva again.',
              403: 'Check Canva integration permissions.',
              429: 'Canva rate limit reached. Wait before retrying.',
            }[err.message] ||
            'Canva import failed. Check Projects or import the PPTX manually.',
        })
      }
    },
  )
  router.use((err, req, res, next) =>
    res.status(400).json({ error: 'Upload failed. Try a smaller photo.' }),
  )
  return router
}
