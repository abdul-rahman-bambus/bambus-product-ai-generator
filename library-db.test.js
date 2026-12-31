import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { marketRouter } from './market-db.js'

test('local library survives restart, retains image bytes and rejects stale edits', async (t) => {
  const folder = mkdtempSync(tmpdir() + '/library-')
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  async function open() {
    const router = marketRouter(folder + '/markets.sqlite')
    const server = express().use(router).listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const path = 'http://127.0.0.1:' + server.address().port + '/library'
    return {
      get: (url) => fetch(path + url),
      post: (url, body, type = 'application/json') =>
        fetch(path + url, {
          method: 'POST',
          headers: { 'content-type': type },
          body: type === 'application/json' ? JSON.stringify(body) : body,
        }),
      close() {
        server.close()
        router.close()
      },
    }
  }
  const one = await open()
  const record = {
    inputs: { product: 'Lamp' },
    provider: 'ollama',
    drafts: [{ market: null, values: ['Desk lamp', 'Light', '', '', ''] }],
  }
  const { id } = await (await one.post('', record)).json()
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64',
  )
  assert.equal(
    (await one.post('/' + id + '/photos/Generated', png, 'image/png')).status,
    200,
  )
  one.close()
  const two = await open()
  t.after(() => two.close())
  const stored = await (await two.get('/' + id)).json()
  assert.deepEqual(stored.drafts, record.drafts)
  const image = await two.get('/photos/' + stored.images[0].id)
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png)
  stored.drafts[0].values[0] = 'Pendant'
  assert.equal((await two.post('', stored)).status, 200)
  assert.equal((await two.post('', stored)).status, 409)
  assert.equal((await (await two.get('?q=pendant')).json())[0].id, id)

  const items = await (await two.get('/')).json()
  const photoPath = '/photos/' + stored.images[0].id
  assert.equal(
    (await two.post('/delete', { items: [...items, { ...items[0], id: 999 }] }))
      .status,
    409,
  )
  assert.equal((await two.get(photoPath)).status, 200)
  assert.equal((await two.post('/delete', { items })).status, 200)
  assert.equal((await two.get(photoPath)).status, 404)
  assert.equal((await two.get('/' + id)).status, 404)
  const fresh = await (await two.post('', record)).json()
  assert.ok(fresh.id > id)
  assert.equal((await two.post('', { ...stored, revision: 1 })).status, 409)
})
