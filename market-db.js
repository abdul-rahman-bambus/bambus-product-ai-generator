import { library } from './library-db.js'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import express from 'express'
import { defaults } from './defaults.js'

function valid(records) {
  if (!Array.isArray(records) || records.length > 500) return false
  const ids = new Set(),
    names = new Set()
  for (const m of records) {
    if (
      !m ||
      !Number.isSafeInteger(m.id) ||
      ids.has(m.id) ||
      typeof m.active !== 'boolean'
    )
      return false
    for (const [key, max] of Object.entries({
      name: 26,
      guide: 500,
      columns: 250,
      mark: 32,
      color: 7,
    })) {
      if (typeof m[key] !== 'string' || !m[key].trim() || m[key].length > max)
        return false
    }
    const name = m.name.trim().toLowerCase()
    if (
      names.has(name) ||
      !/^#[a-f0-9]{6}$/i.test(m.color) ||
      !defaults.some((d) => d.mark === m.mark)
    )
      return false
    ids.add(m.id)
    names.add(name)
    const columns = m.columns.split('|')
    if (columns.length !== 5 || columns.some((c) => !c.trim())) return false
    if (
      ![m.width, m.height].every(
        (n) => Number.isInteger(n) && n >= 256 && n <= 4096,
      ) ||
      !['jpeg', 'png', 'webp'].includes(m.format)
    )
      return false
    if (
      m.logo !== undefined &&
      (typeof m.logo !== 'string' ||
        m.logo.length > 65536 ||
        !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(m.logo))
    )
      return false
  }
  return true
}

export function marketRouter(file) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  db.exec(
    'CREATE TABLE IF NOT EXISTS master (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, records TEXT NOT NULL)',
  )
  db.prepare('INSERT OR IGNORE INTO master VALUES(1,0,?)').run(
    JSON.stringify(defaults),
  )
  const router = express.Router()
  router.close = () => db.close()
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (
      !['127.0.0.1', 'localhost'].includes(req.hostname) ||
      (req.headers.origin &&
        req.headers.origin !== 'http://' + req.headers.host) ||
      ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])
    )
      return res.sendStatus(403)
    next()
  })
  router.get('/', (_, res) => {
    const { revision, records } = db
      .prepare('SELECT revision,records FROM master')
      .get()
    res.json({ revision, records: JSON.parse(records) })
  })
  router.put('/', express.json({ limit: '8mb' }), (req, res) => {
    const { revision, records } = req.body || {}
    if (!Number.isSafeInteger(revision) || !valid(records))
      return res
        .status(400)
        .json({ error: 'Invalid marketplace records or logo.' })
    const saved = db
      .prepare(
        'UPDATE master SET revision=revision+1,records=? WHERE revision=?',
      )
      .run(JSON.stringify(records), revision)
    if (!saved.changes)
      return res.status(409).json({
        error: 'Another browser saved changes. Reload before editing again.',
      })
    res.json({ revision: revision + 1 })
  })
  db.exec(
    'CREATE TABLE IF NOT EXISTS branding (id INTEGER PRIMARY KEY, logo TEXT NOT NULL)',
  )
  router.get('/branding', (_, res) =>
    res.json({
      logo:
        db.prepare('SELECT logo FROM branding WHERE id=1').get()?.logo || '',
    }),
  )
  router.put('/branding', express.json({ limit: '1mb' }), (req, res) => {
    const logo = req.body?.logo
    if (
      typeof logo !== 'string' ||
      (logo &&
        !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(logo))
    )
      return res.sendStatus(400)
    db.prepare('INSERT OR REPLACE INTO branding VALUES(1,?)').run(logo)
    res.json({ logo })
  })
  router.use('/library', library(db))
  return router
}
