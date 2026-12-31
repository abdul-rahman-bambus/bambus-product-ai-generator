import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { marketRouter } from './market-db.js'
import { fastRun } from './fast.js'

test('master survives reopening and rejects stale revisions, foreign origins and invalid logos', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/markets-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  async function open() {
    const router = marketRouter(dir + '/test.sqlite')
    const server = express().use(router).listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const url = 'http://127.0.0.1:' + server.address().port
    return {
      read: async () => (await fetch(url)).json(),
      save: (data, origin = url) =>
        fetch(url, {
          method: 'PUT',
          headers: { origin, 'content-type': 'application/json' },
          body: JSON.stringify(data),
        }),
      close() {
        server.close()
        router.close()
      },
    }
  }
  const first = await open()
  const data = await first.read()
  assert.equal(data.records.length, 10)
  data.records[0].logo = 'https://example.org'
  assert.equal((await first.save(data)).status, 400)
  data.records[0].logo =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
  assert.equal((await first.save(data, 'https://example.org')).status, 403)
  assert.equal((await first.save(data)).status, 200)
  assert.equal((await first.save(data)).status, 409)
  first.close()
  const next = await open()
  assert.deepEqual((await next.read()).records, data.records)
  next.close()
})
test('fast run shares only within a product and keeps independent edits', async () => {
  let calls = 0
  const run = fastRun(async (data) => {
    calls++
    assert.ok(data.concise)
    return { keywords: 'table lamp, home' }
  })
  const a = await run({}, { id: 6 }, 1)
  assert.equal(a.keywords, '#tablelamp #home')
  a.keywords = 'manual'
  assert.equal((await run({}, { id: 5 }, 1)).keywords, 'table lamp, home')
  await run({}, { id: 5 }, 2)
  assert.equal(calls, 2)
})
