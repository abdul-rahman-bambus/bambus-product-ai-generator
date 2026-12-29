import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './server.js'

async function post(
  t,
  key,
  request,
  kind = 'listing',
  data = { product: 'Desk' },
) {
  const server = createApp(key, request).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => server.close())
  return fetch('http://127.0.0.1:' + server.address().port + '/api/' + kind, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
}
test('missing key prevents outbound requests', async (t) => {
  assert.equal((await post(t, undefined, () => assert.fail())).status, 503)
})
test('multilingual photo listing via simulated Responses API', async (t) => {
  const listing = {
    title: 'Mesa',
    description: 'Mesa de estudio',
    bullets: 'Madera',
    keywords: 'Mesa',
    meta: 'Mesa',
  }
  const response = await post(
    t,
    'test',
    async (url, options) => {
      assert.equal(url, 'https://api.openai.com/v1/responses')
      const payload = JSON.parse(options.body)
      assert.equal(payload.text.format.strict, true)
      assert.match(payload.input[0].content[0].text, /Spanish/)
      assert.equal(payload.input[0].content[1].type, 'input_image')
      return Response.json({
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: JSON.stringify(listing) }],
          },
        ],
      })
    },
    'listing',
    { photo: 'data:image/png;base64,YQ==', language: 'Spanish' },
  )
  assert.deepEqual(await response.json(), listing)
})
test('image tool returns PNG data URL', async (t) => {
  const res = await post(
    t,
    'test',
    async (url, options) => {
      assert.equal(JSON.parse(options.body).tools[0].type, 'image_generation')
      return Response.json({
        output: [{ type: 'image_generation_call', result: 'YQ==' }],
      })
    },
    'image',
  )
  assert.equal((await res.json()).src, 'data:image/png;base64,YQ==')
})
test('invalid credentials produce actionable errors without provider response details', async (t) => {
  const res = await post(
    t,
    'test',
    async () => new Response('private', { status: 401 }),
  )
  const { error } = await res.json()
  assert.match(error, /API key/)
  assert.doesNotMatch(error, /private/)
})

for (const [reason, expected] of [
  [{ code: 'insufficient_quota' }, /quota exhausted/],
  [{ type: 'billing_hard_limit_reached' }, /spending limit/],
  [{ code: 'rate_limit_exceeded' }, /Retry in 12 seconds/],
  [{ code: 'unknown' }, /without a recognized reason/],
]) {
  test('handles OpenAI 429 for ' + (reason.code || reason.type), async t => {
    const res = await post(t, 'test', async () =>
      Response.json({ error: { ...reason, message: 'private' } }, {
        status: 429, headers: { 'retry-after': '12' },
      }),
    )
    assert.equal(res.status, 429)
    const { error } = await res.json()
    assert.match(error, expected)
    assert.doesNotMatch(error, /private/)
  })
}
