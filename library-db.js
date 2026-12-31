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
 CREATE TABLE IF NOT EXISTS deleted_ids(kind TEXT PRIMARY KEY, highest INTEGER NOT NULL);
 INSERT OR IGNORE INTO deleted_ids VALUES('products',0),('photos',0);
 CREATE TRIGGER IF NOT EXISTS retain_product_id AFTER DELETE ON products BEGIN
 UPDATE deleted_ids SET highest=max(highest,OLD.id) WHERE kind='products';
 END;
 CREATE TRIGGER IF NOT EXISTS retain_photo_id AFTER DELETE ON photos BEGIN
 UPDATE deleted_ids SET highest=max(highest,OLD.id) WHERE kind='photos';
 END;
 CREATE INDEX IF NOT EXISTS photos_product ON photos(product);
 `)
  const router = express.Router()
  router.get('/', (req, res) => {
    const q = String(req.query.q || '').slice(0, 150)
    const offset = Math.max(0, Number.parseInt(req.query.offset) || 0)
    const rows = db
      .prepare(
        `SELECT id,title,updated,revision,body,
 (SELECT max(id) FROM photos WHERE product=products.id) AS image
 FROM products WHERE instr(lower(title),lower(?))>0 ORDER BY updated DESC,id DESC LIMIT 21 OFFSET ?`,
      )
      .all(q, offset)
    res.json(
      rows.map(({ body, ...row }) => ({
        ...row,
        markets: JSON.parse(body)
          .drafts.map(
            (d) => d.market && { id: d.market.id, name: d.market.name },
          )
          .filter(Boolean),
      })),
    )
  })
  router.post('/delete', express.json({ limit: '1mb' }), (req, res) => {
    const items = req.body?.items
    if (
      !Array.isArray(items) ||
      !items.length ||
      !items.every(
        (r) =>
          Number.isSafeInteger(r?.id) &&
          Number.isSafeInteger(r.updated) &&
          Number.isSafeInteger(r.revision),
      )
    )
      return res.sendStatus(400)
    const photos = db.prepare('DELETE FROM photos WHERE product=?')
    const remove = db.prepare(
      'DELETE FROM products WHERE id=? AND updated=? AND revision=?',
    )
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const { id, updated, revision } of items) {
        photos.run(id)
        if (!remove.run(id, updated, revision).changes) {
          db.exec('ROLLBACK')
          return res.status(409).json({
            error:
              'A selected product changed. Clear the selection and refresh before deleting.',
          })
        }
      }
      db.exec('COMMIT')
      res.json({ deleted: items.length })
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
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
        .prepare(
          `INSERT INTO photos(id,product,kind,mime,bytes) SELECT max(highest,coalesce((SELECT max(id) FROM photos),0))+1,?,?,?,? FROM deleted_ids WHERE kind='photos'`,
        )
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
        .prepare(
          `INSERT INTO products(id,title,body,updated) SELECT max(highest,coalesce((SELECT max(id) FROM products),0))+1,?,?,? FROM deleted_ids WHERE kind='products'`,
        )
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
      return res.status(409).json({
        error:
          'This product changed elsewhere. Export your edits before reopening it.',
      })
    res.json({ id, revision: revision + 1 })
  })
  return router
}
