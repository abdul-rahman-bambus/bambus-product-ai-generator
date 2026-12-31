import { ready, localLibrary } from './markets.js'
const $ = (id) => document.getElementById(id)
const base = '/api/markets/library'
const imageUrl = (image) => base + '/photos/' + image.id
async function request(path = '', body) {
  const options = body
    ? {
        method: 'POST',
        ...(body instanceof Blob
          ? { body }
          : {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            }),
      }
    : {}
  const response = await fetch(base + path, options)
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => null))?.error ||
        'Local library request failed. Check disk space and the server.',
    )
  return response.json()
}
export async function storeProduct(product) {
  const { id, revision, drafts, inputs, provider } = product
  const snapshot = drafts.map(({ market, values }) => {
    if (!market) return { market: null, values }
    const { name, width, height, columns, format } = market
    return { market: { name, width, height, columns, format }, values }
  })
  Object.assign(
    product,
    await request('', { id, revision, inputs, provider, drafts: snapshot }),
  )
}
export async function attach(product, kind, src) {
  const blob = src instanceof Blob ? src : await (await fetch(src)).blob()
  const saved = await request('/' + product.id + '/photos/' + kind, blob)
  product.images.unshift(saved)
}
export async function source(image) {
  const res = await fetch(imageUrl(image))
  if (!res.ok) throw Error('Cannot load saved photo.')
  const blob = await res.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('Cannot read saved photo.'))
    reader.readAsDataURL(blob)
  })
}
export function gallery(product, edit) {
  $('savedPanel').hidden = false
  $('saveListing').hidden = !product.drafts.length
  $('savedImages').replaceChildren()
  for (const photo of product.images) {
    const item = document.createElement('div'),
      link = document.createElement('a'),
      img = new Image(),
      button = document.createElement('button')
    link.href = img.src = imageUrl(photo)
    link.download = photo.kind + '-' + photo.id + '.' + photo.mime.split('/')[1]
    img.alt = photo.kind
    link.append(img, '↓ ' + photo.kind)
    button.textContent = 'Edit photo'
    button.onclick = async () => {
      try {
        await edit(await source(photo))
      } catch (e) {
        $('saveNote').textContent = e.message
      }
    }
    item.append(link, button)
    $('savedImages').append(item)
  }
}
let offset = 0,
  serial = 0
export async function refreshLibrary() {
  if (!$('library').open) return
  const token = ++serial
  try {
    const results = await request(
      '?q=' +
        encodeURIComponent($('searchLibrary').value) +
        '&offset=' +
        offset,
    )
    if (token !== serial) return
    $('savedRows').replaceChildren()
    $('older').hidden = results.length <= 20
    $('newer').hidden = !offset
    $('libraryNote').textContent = results.length
      ? ''
      : 'No saved products found.'
    for (const row of results.slice(0, 20)) {
      const button = document.createElement('button')
      if (row.image) {
        const img = new Image()
        img.alt = ''
        img.loading = 'lazy'
        img.src = imageUrl({ id: row.image })
        button.append(img)
      }
      button.append(row.title + ' · ' + new Date(row.updated).toLocaleString())
      button.onclick = () => openProduct(row.id)
      $('savedRows').append(button)
    }
  } catch (e) {
    $('libraryNote').textContent = e.message
  }
}
let openProduct
export function setupLibrary(open) {
  openProduct = async (id) => open(() => request('/' + id))
  ready.then((ok) => {
    if (!ok || !localLibrary()) return
    $('library').hidden = $('archiveStudio').hidden = false
    $('library').ontoggle = refreshLibrary
    $('searchLibrary').oninput = () => {
      offset = 0
      refreshLibrary()
    }
    $('older').onclick = () => {
      offset += 20
      refreshLibrary()
    }
    $('newer').onclick = () => {
      offset = Math.max(0, offset - 20)
      refreshLibrary()
    }
  })
}
