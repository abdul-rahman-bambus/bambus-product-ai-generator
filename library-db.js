import express from 'express'

function validDraft(d) {
  const m = d?.market
  return (
    Array.isArray(d?.values) &&
    d.values.length === 5 &&
    d.values.every((v) => typeof v === 'string') &&
    (m === null ||
      (typeof m?.name === 'string' &&
        typeof m.columns === 'string' &&
        m.columns.split('|').length === 5 &&
        [m.width, m.height].every(
          (n) => Number.isInteger(n) && n > 0 && n <= 4096,
        ) &&
        ['png', 'jpeg', 'webp'].includes(m.format)))
  )
}

export function library(db) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS products(
 id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, revision INTEGER DEFAULT 1, updated INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS photos(
 id INTEGER PRIMARY KEY, product INTEGER REFERENCES products(id), kind TEXT NOT NULL, mime TEXT NOT NULL, bytes BLOB NOT NULL);
 CREATE INDEX IF NOT EXISTS photos_product ON photos(product);
 `)
  const router = express.Router()
  router.get('/', (req, res) => {
    const q = String(req.query.q || '').slice(0, 150)
    const offset = Math.max(0, Number.parseInt(req.query.offset) || 0)
    const rows = db
      .prepare(
        `SELECT id,title,updated,
 (SELECT max(id) FROM photos WHERE product=products.id) AS image
 FROM products WHERE instr(lower(title),lower(?))>0 ORDER BY updated DESC,id DESC LIMIT 21 OFFSET ?`,
      )
      .all(q, offset)
    res.json(rows)
  })
  router.get('/photos/:id', (req, res) => {
    const photo = db
      .prepare('SELECT mime,bytes FROM photos WHERE id=?')
      .get(req.params.id)
    if (!photo) return res.sendStatus(404)
    res
      .set({
        'Content-Type': photo.mime,
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
      })
      .send(Buffer.from(photo.bytes))
  })
  router.get('/:id', (req, res) => {
    const row = db
      .prepare('SELECT id,revision,body FROM products WHERE id=?')
      .get(req.params.id)
    if (!row) return res.sendStatus(404)
    const images = db
      .prepare(
        'SELECT id,kind,mime FROM photos WHERE product=? ORDER BY id DESC',
      )
      .all(row.id)
    res.json({
      ...JSON.parse(row.body),
      id: row.id,
      revision: row.revision,
      images,
    })
  })
  router.post(
    '/:id/photos/:kind',
    express.raw({
      type: ['image/jpeg', 'image/webp', 'image/png'],
      limit: '32mb',
    }),
    (req, res) => {
      const { id, kind } = req.params
      if (
        !['Reference', 'Generated', 'Studio', 'Canva'].includes(kind) ||
        !Buffer.isBuffer(req.body) ||
        !req.body.length
      )
        return res.sendStatus(400)
      if (!db.prepare('SELECT id FROM products WHERE id=?').get(id))
        return res.sendStatus(404)
      const mime = req.get('content-type').split(';')[0]
      const result = db
        .prepare('INSERT INTO photos(product,kind,mime,bytes) VALUES(?,?,?,?)')
        .run(id, kind, mime, req.body)
      db.prepare('UPDATE products SET updated=? WHERE id=?').run(Date.now(), id)
      res.json({ id: result.lastInsertRowid, kind, mime })
    },
  )
  router.post('/', express.json({ limit: '4mb' }), (req, res) => {
    const { id, revision, drafts, inputs, provider } = req.body || {}
    if (
      !Array.isArray(drafts) ||
      !drafts.every(validDraft) ||
      !inputs ||
      typeof inputs.product !== 'string' ||
      !['template', 'ollama', 'openai'].includes(provider)
    )
      return res.sendStatus(400)
    const title =
      drafts[0]?.values[0]?.trim() || inputs.product || 'Untitled product'
    const body = JSON.stringify({ drafts, inputs, provider })
    if (id === undefined) {
      const saved = db
        .prepare('INSERT INTO products(title,body,updated) VALUES(?,?,?)')
        .run(title, body, Date.now())
      return res.json({ id: saved.lastInsertRowid, revision: 1 })
    }
    if (!Number.isSafeInteger(id) || !Number.isSafeInteger(revision))
      return res.sendStatus(400)
    const result = db
      .prepare(
        'UPDATE products SET title=?,body=?,revision=revision+1,updated=? WHERE id=? AND revision=?',
      )
      .run(title, body, Date.now(), id, revision)
    if (!result.changes)
      return res
        .status(409)
        .json({
          error:
            'This product changed elsewhere. Export your edits before reopening it.',
        })
    res.json({ id, revision: revision + 1 })
  })
  return router
}
