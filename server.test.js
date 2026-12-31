import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './server.js'

async function post(
  t,
  key,
  request,
  kind = 'listing',
  data = { product: 'Desk' },
  sendLocal,
) {
  const server = createApp(key, request, sendLocal).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => server.close())
  return fetch('http://127.0.0.1:' + server.address().port + '/api/' + kind, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'openai', ...data }),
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
      assert.match(payload.input[0].content[0].text, /Etsy/)
      assert.match(payload.instructions, /marketplace/)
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
    { photo: 'data:image/png;base64,YQ==', language: 'Spanish', marketplace: 'Etsy' },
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
  test('handles OpenAI 429 for ' + (reason.code || reason.type), async (t) => {
    const res = await post(t, 'test', async () =>
      Response.json(
        { error: { ...reason, message: 'private' } },
        {
          status: 429,
          headers: { 'retry-after': '12' },
        },
      ),
    )
    assert.equal(res.status, 429)
    const { error } = await res.json()
    assert.match(error, expected)
    assert.doesNotMatch(error, /private/)
  })
}

test('photo-only Ollama listing uses image bytes and never calls OpenAI', async (t) => {
  let payload
  const listing = {
    title: 'Lamp',
    description: 'White shade',
    bullets: 'Shade',
    keywords: 'lamp',
    meta: 'Desk lamp',
  }
  const res = await post(
    t,
    'configured',
    () => assert.fail(),
    'listing',
    {
      provider: 'ollama',
      photo: 'data:image/jpeg;base64,YQ==',
      language: 'French',
      marketplace: 'Instagram',
      listingStyle: 'Include hashtags',
    },
    async (data) => {
      payload = data
      return {
        status: 200,
        body: JSON.stringify({ message: { content: JSON.stringify(listing) } }),
      }
    },
  )
  assert.deepEqual(await res.json(), listing)
  assert.deepEqual(payload.messages[1].images, ['YQ=='])
  assert.match(payload.messages[1].content, /French/)
  assert.equal(JSON.parse(payload.messages[1].content).marketplace, 'Instagram')
  assert.match(payload.messages[1].content, /Include hashtags/)
  assert.match(payload.messages[0].content, /listingStyle/)
  assert.equal(payload.model, 'gemma3:4b')
  assert.equal(payload.format.type, 'object')
})
for (const [status, expected] of [
  [404, /ollama pull/],
  [200, /Incomplete/],
  [0, /ollama serve/],
]) {
  test('local failure ' + status + ' never switches to paid API', async (t) => {
    let paid = false
    const res = await post(
      t,
      'configured',
      () => {
        paid = true
      },
      'listing',
      { provider: 'ollama', product: 'Lamp' },
      async () => {
        if (!status) throw Error()
        return { status, body: '{}' }
      },
    )
    assert.match((await res.json()).error, expected)
    assert.equal(paid, false)
  })
}
