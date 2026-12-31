import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import http from 'node:http'
import express from 'express'
import { canvaRouter } from './canva.js'

test('Canva local authorization, callback replay protection and design import', async (t) => {
  const app = express()
  const redirect = 'http://127.0.0.1:5190/api/canva/callback'
  let challenge,
    uploads = 0
  const url = 'https://www.canva.com/design/sample/edit'
  const request = async (path, options) => {
    if (path.endsWith('/oauth/token')) {
      assert.equal(options.body.get('redirect_uri'), redirect)
      assert.equal(
        createHash('sha256')
          .update(options.body.get('code_verifier'))
          .digest('base64url'),
        challenge,
      )
      return Response.json({ access_token: 'mock', expires_in: 3600 })
    }
    if (path === 'https://export-download.canva.com/test') {
      assert.equal(options.headers, undefined)
      return new Response(Buffer.from('89504e470d0a1a0a', 'hex'))
    }
    assert.equal(options.headers.Authorization, 'Bearer mock')
    if (path.endsWith('/exports')) {
      assert.deepEqual(JSON.parse(options.body), {
        design_id: 'sample',
        format: { type: 'png', pages: [1] },
      })
      return Response.json({ job: { id: 'download', status: 'in_progress' } })
    }
    if (path.endsWith('/exports/download'))
      return Response.json({
        job: {
          status: 'success',
          urls: ['https://export-download.canva.com/test'],
        },
      })

    if (path.endsWith('/imports')) {
      uploads++
      assert.ok(options.headers['Import-Metadata'])
      return Response.json({ job: { id: 'example', status: 'in_progress' } })
    }
    assert.ok(path.endsWith('/imports/example'))
    return Response.json({
      job: {
        status: 'success',
        result: { designs: [{ urls: { edit_url: url } }] },
      },
    })
  }
  app.use(
    '/api/canva',
    canvaRouter({
      id: 'example',
      secret: 'test',
      request,
      pause: async () => {},
    }),
  )
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => server.close())
  let cookie = ''
  function call(path, method = 'GET', origin = 'http://127.0.0.1:5190') {
    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port: server.address().port,
          path: '/api/canva/' + path,
          method,
          headers: {
            Host: '127.0.0.1:5190',
            origin,
            cookie,
            'Content-Type': 'application/octet-stream',
          },
        },
        (res) => {
          let data = ''
          res.on('data', (chunk) => (data += chunk))
          res.on('end', () =>
            resolve({ code: res.statusCode, headers: res.headers, data }),
          )
        },
      )
      req.on('error', reject)
      req.end(path === 'import' ? Buffer.from([80, 75, 3, 4]) : undefined)
    })
  }
  assert.equal((await call('connect', 'POST', 'https://example.com')).code, 403)
  assert.equal((await call('import', 'POST')).code, 401)
  for (const path of ['return', 'callback']) {
    const result = await call(
      path + '?correlation_jwt=ignored&next=https://example.com',
    )
    assert.equal(result.code, 303)
    assert.equal(result.headers.location, '/canva-return.html')
    assert.equal(JSON.parse((await call('status')).data).connected, false)
  }
  const auth = await call('connect', 'POST')
  const params = new URL(auth.headers.location).searchParams
  assert.equal(JSON.parse((await call('status')).data).redirectUri, redirect)
  assert.deepEqual(params.getAll('redirect_uri'), [redirect])
  challenge = params.get('code_challenge')
  cookie = auth.headers['set-cookie'][0].split(';')[0]
  assert.equal((await call('callback?state=bad')).code, 400)
  const callback = 'callback?code=test&state=' + params.get('state')
  assert.equal((await call(callback)).code, 200)
  assert.equal((await call(callback)).code, 400)
  assert.equal((await call('callback?correlation_jwt=test&code=bad')).code, 400)
  for (const path of ['return', 'callback']) {
    assert.equal(
      (await call(path + '?correlation_jwt=ignored')).headers.location,
      '/canva-return.html',
    )
    assert.equal(JSON.parse((await call('status')).data).connected, true)
  }
  assert.ok(params.get('scope').includes('design:content:read'))
  const imported = JSON.parse((await call('import', 'POST')).data)
  assert.equal(
    new URL(imported.url).searchParams.get('correlation_state'),
    imported.draft,
  )
  const returned = async (claims) =>
    call(
      'return?correlation_jwt=x.' +
        Buffer.from(JSON.stringify(claims)).toString('base64url') +
        '.x',
    )
  assert.equal(
    (await returned({ design_id: 'other' })).headers.location,
    '/canva-return.html',
  )
  assert.equal(
    (await returned({ design_id: 'sample' })).headers.location,
    '/canva-return.html#' + imported.draft,
  )
  assert.equal((await call('export/unknown', 'POST')).code, 401)
  const png = await call('export/' + imported.draft, 'POST')
  assert.equal(png.headers['content-type'], 'image/png')

  assert.equal(uploads, 1)
  await call('disconnect', 'POST')
  assert.equal((await call('import', 'POST')).code, 401)
})
