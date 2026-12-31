import express from 'express'
import { randomBytes, createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { rateLimit } from 'express-rate-limit'

const origin = 'http://127.0.0.1:5190'
const callback = origin + '/api/canva/callback'
const api = 'https://api.canva.com/rest/v1'
const random = () => randomBytes(48).toString('base64url')
const scope = 'design:content:write design:meta:read'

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
    res.json({ configured, connected: !!req.canva?.token, redirectUri: callback }),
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
  // Editor returns are navigation only. Discard all parameters and keep OAuth intact.
  router.get('/return', (_, res) => res.redirect(303, '/'))
  router.get('/callback', async (req, res) => {
    // Older installations used the OAuth URL for both flows.
    if (
      typeof req.query.correlation_jwt === 'string' &&
      !['code', 'state', 'error'].some(key => Object.hasOwn(req.query, key))
    ) return res.redirect(303, '/')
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
      async function call(path, options = {}) {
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
      try {
        let job = await call('/imports', {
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
          job = await call('/imports/' + encodeURIComponent(job.id))
        }
        if (job?.status === 'in_progress')
          return res
            .status(504)
            .json({
              error:
                'Still importing. Check Canva Projects before trying again.',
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
        res.json({ url: url.href })
      } catch (err) {
        res
          .status(502)
          .json({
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
