import write from 'write-excel-file/browser'

// Convert WebP as well as large originals to portable Excel previews.
async function thumbnail(url) {
  const response = await fetch(url)
  if (!response.ok) throw Error('Could not download a saved image.')
  const bitmap = await createImageBitmap(await response.blob())
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 240
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, 240, 240)
  const scale = 240 / Math.max(bitmap.width, bitmap.height)
  const w = bitmap.width * scale,
    h = bitmap.height * scale
  ctx.drawImage(bitmap, (240 - w) / 2, (240 - h) / 2, w, h)
  bitmap.close()
  const image = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.9),
  )
  if (!image) throw Error('Unable to create preview.')
  return image
}

const generic = [
  'Title',
  'Description',
  'Highlights',
  'Keywords',
  'Meta description',
]
function cells(values, header = false) {
  return values.map((value) => ({
    type: String,
    value,
    wrap: true,
    height: header ? 32 : 104,
    ...(header
      ? { backgroundColor: '#174F40', color: '#FFFFFF', fontWeight: 'bold' }
      : {}),
  }))
}
export function buildSheets(products) {
  const groups = new Map()
  for (const { product, photos } of products) {
    const drafts = product.drafts.length
      ? product.drafts
      : [{ market: null, values: [product.inputs.product, '', '', '', ''] }]
    for (const { market, values } of drafts) {
      const name = market?.name || 'General'
      const headers = market ? market.columns.split('|') : generic
      const key = JSON.stringify([name, headers])
      if (!groups.has(key))
        groups.set(key, { name, headers, rows: [], kinds: new Set() })
      const group = groups.get(key)
      group.rows.push({ id: product.id, values, photos })
      for (const kind of photos.keys()) group.kinds.add(kind)
    }
  }
  const used = new Set()
  return Array.from(groups.values(), ({ name, headers, rows, kinds }) => {
    const title = name.replace(/[\\/?*:\[\]']/g, ' ').trim() || 'Listings'
    let sheet = title,
      index = 1
    while (used.has(sheet.toLowerCase()))
      sheet = title.slice(0, 25) + ' ' + ++index
    used.add(sheet.toLowerCase())
    const labels = [...kinds]
    const data = [cells(['Product ID', ...headers, ...labels], true)],
      images = []
    for (const { id, values, photos } of rows) {
      data.push(
        cells([
          String(id),
          ...values,
          ...labels.map((kind) => (photos.has(kind) ? '' : '—')),
        ]),
      )
      labels.forEach((label, i) => {
        const content = photos.get(label)
        if (content)
          images.push({
            content,
            contentType: 'image/jpeg',
            width: 120,
            height: 120,
            dpi: 96,
            anchor: { row: data.length, column: 7 + i },
            offsetX: 5,
            offsetY: 6,
          })
      })
    }
    return {
      sheet,
      data,
      images,
      columns: [14, 32, 54, 42, 32, 38, ...labels.map(() => 20)].map(
        (width) => ({ width }),
      ),
    }
  })
}
export async function exportLibrary(ids, read, url, report) {
  const products = []
  for (const id of ids) {
    report(
      'Preparing product ' + (products.length + 1) + ' of ' + ids.length + '…',
    )
    const product = await read(id)
    const photos = new Map()
    for (const image of product.images) {
      let label = image.kind,
        i = 1
      while (photos.has(label)) label = image.kind + ' ' + ++i
      try {
        photos.set(label, await thumbnail(url(image)))
      } catch {
        throw Error(
          'Could not read ' +
            label +
            ' for product ' +
            id +
            '. Check the saved image and retry.',
        )
      }
    }
    products.push({ product, photos })
  }
  const sheets = buildSheets(products)
  await write(sheets).toFile('bambus-product-library.xlsx')
  report(
    'Exported ' +
      products.length +
      ' product(s) across ' +
      sheets.length +
      ' worksheet(s).',
  )
}
