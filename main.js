import { localLibrary } from './markets.js'
import {
  setupLibrary,
  selectionCount,
  refreshLibrary,
  storeProduct,
  source,
  attach,
  gallery,
} from './library.js'
import { fastRun } from './fast.js'
import { ready, targets, picture, workbook } from './markets.js'
import './ads.js'
import { resetPhoto } from './studio.js'
import { listing } from './listing.js'
import { columns, save, load } from './excel.js'

const $ = (id) => document.getElementById(id)
const form = document.querySelector('section > form')
const status = document.querySelector('footer')
const fields = ['title', 'description', 'bullets', 'keywords', 'meta']
const headings = [
  'Title',
  'Description',
  'Highlights',
  'Keywords',
  'Meta description',
]
const values = () => fields.map((k) => $(k).value)
const details = () =>
  Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]))
const sample = details()
let ai = false,
  photo = '',
  rows = [],
  count = 0,
  reference = ''
function message(el, text, error = false) {
  el.textContent = text
  el.classList.toggle('error', error)
}
function busy(label) {
  $('generate').setAttribute('aria-busy', String(!!label))
  document
    .querySelectorAll('input,select,textarea,button')
    .forEach((el) => (el.disabled = !!label))
  $('batch').disabled = !!label || !rows.length
  $('copy').disabled = !!label || $('results').hidden
  if (!label) selectionCount()
  $('generate').textContent =
    label || (count ? '✦  Generate another listing' : '✦  Generate listing')
}
async function api(path, data, retry = true) {
  const response = await fetch(
    '/api/' + path,
    data
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }
      : { cache: 'no-store' },
  )
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Restart the Bambus server with npm start.')
  const result = await response.json()
  // Retry only a local limiter rejection, never a billed provider response.
  if (
    retry &&
    response.status === 429 &&
    result.error === 'Wait a minute before generating more.'
  ) {
    const delay = Number(response.headers.get('retry-after')) || 60
    message(
      progress,
      'Pausing for the local request limit. Resuming in ' + delay + ' seconds.',
    )
    await new Promise((resolve) => setTimeout(resolve, (delay + 1) * 1000))
    return api(path, data, false)
  }
  if (!response.ok) throw Error(result.error || 'Request failed. Try again.')
  return result
}
const provider = $('provider')
const name = () =>
  ({ ollama: 'Ollama', template: 'Local template', openai: 'OpenAI' })[
    provider.value
  ]
let draftProvider
function displayProvider() {
  $('speed').hidden = provider.value !== 'ollama'
  ai = provider.value === 'openai'
  $('mode').textContent = name()
  $('notice').textContent = ai
    ? 'Generation sends inputs to OpenAI. Each request is billed separately.'
    : provider.value === 'ollama'
      ? 'Gemma 3 runs on the Bambus server. Photos stay on your computer when running locally. First load may take a few minutes.'
      : 'Basic English template. Choose Ollama for photos and custom marketplace instructions.'
  $('image').hidden = !ai || draftProvider !== 'openai'
  $('imageStatus').textContent = $('image').hidden
    ? ''
    : 'Image generation uses a separate billed request.'
  if (rows.length)
    message(
      progress,
      rows.length +
        ' products · ' +
        name() +
        (ai ? ' · One billed request per row per selected marketplace.' : ''),
    )
}
provider.onchange = displayProvider
displayProvider()
function fastMode() {
  return provider.value === 'ollama' && $('speedMode').value === 'fast'
}
function chooseRun() {
  return fastMode() ? fastRun(generate) : forMarket
}
async function check() {
  if (!(await ready))
    throw Error('Wait for the marketplace master to load or reload the page.')
  if (ai && !(await api('status')).configured)
    throw Error('OpenAI needs a server key. Choose Ollama to generate locally.')
}
function local(data) {
  if (data.language !== 'English' || data.photo || !data.product)
    throw Error(
      'Choose Ollama for photos or translations, or enter an English product name without a photo.',
    )
  const { product, audience, features } = data
  const [title, intro, bullets] = listing({
    ...data,
    audience: audience || 'everyday shoppers',
  }).split('\n\n')
  const description =
    count % 2
      ? [product, audience && 'for ' + audience, features.split('\n')[0]]
          .filter(Boolean)
          .join(' — ')
      : intro
  return {
    title,
    description,
    bullets,
    keywords: [product, ...features.split('\n'), audience]
      .filter(Boolean)
      .join(', '),
    meta: [description, features.replaceAll('\n', ', ')]
      .join(' ')
      .slice(0, 155),
  }
}
const generate = (data) =>
  provider.value === 'template'
    ? local(data)
    : api('listing', { ...data, provider: provider.value })
function removePhoto() {
  editingSaved = false
  resetPhoto()
  photo = ''
  $('photo').value = ''
  $('reference').hidden = true
  $('thumb').removeAttribute('src')
}
$('remove').onclick = removePhoto
$('clear').onclick = () => {
  for (const k of ['product', 'features', 'audience'])
    form.elements[k].value = ''
  removePhoto()
  form.elements.product.focus()
}
$('photo').onchange = async (e) => {
  editingSaved = false
  const file = e.target.files[0]
  if (!file) return removePhoto()
  resetPhoto()
  busy('Preparing photo…')
  try {
    if (
      file.size > 4000000 ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    )
      throw Error('Choose a JPEG, PNG or WebP under 4 MB.')
    const reader = new FileReader()
    photo = await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => reject(Error('Cannot read photo.'))
      reader.readAsDataURL(file)
    })
    $('thumb').src = photo
    await $('thumb').decode()
    $('reference').hidden = false
    for (const k of ['product', 'features', 'audience'])
      if (form.elements[k].value === sample[k]) form.elements[k].value = ''
    message(
      status,
      'Reference ready. Add details or generate from the photo alone.',
    )
  } catch (err) {
    removePhoto()
    message(status, err.message, true)
  } finally {
    busy()
  }
}

let drafts = [],
  active = 0
function syncDraft() {
  if (drafts.length) drafts[active].values = values()
}
function showDraft() {
  active = Number($('draft').value)
  const { market, values: row } = drafts[active]
  fields.forEach((k, i) => {
    $(k).value = row[i]
    $(k).parentElement.firstChild.textContent = market
      ? market.columns.split('|')[i]
      : headings[i]
  })
  $('marketPicture').hidden = !market || (!reference && $('download').hidden)
  if (market)
    $('marketPicture').textContent =
      'Download ' +
      market.name +
      ' · ' +
      market.width +
      ' × ' +
      market.height +
      ' ' +
      market.format.toUpperCase()
  $('export').textContent =
    drafts.length > 1 ? 'Export all · Excel' : 'Export Excel'
}
$('draft').onchange = () => {
  syncDraft()
  showDraft()
}
$('marketPicture').onclick = () =>
  picture(
    drafts[active].market,
    $('download').hidden ? reference : $('download').href,
  ).catch((err) => message(status, err.message, true))
$('studio').addEventListener('toggle', () => {
  const list = targets()
  $('studioMarketLabel').hidden = $('marketStudio').hidden = !list[0]
  $('studioMarket').replaceChildren(
    ...list
      .filter(Boolean)
      .map(
        (m, i) =>
          new Option(
            m.name + ' · ' + m.width + ' × ' + m.height + ' ' + m.format,
            i,
          ),
      ),
  )
})
$('marketStudio').onclick = () =>
  picture(targets()[Number($('studioMarket').value)], $('preview'))
async function forMarket(data, m) {
  if (!m) return generate(data)
  const result = await generate({
    ...data,
    marketplace: m.name,
    listingStyle: m.guide,
    fieldLabels: m.columns,
  })
  if (provider.value === 'template') {
    result.title = [data.product, data.features.split('\n')[0]]
      .filter(Boolean)
      .join(' – ')
    if (m.id === 6) {
      result.description += ' Discover more today.'
      result.keywords = result.keywords
        .split(', ')
        .map((v) => '#' + v.replace(/\s/g, ''))
        .join(' ')
    }
  }
  return result
}
let entry,
  dirty = false,
  editingSaved = false
function product(inputs, drafts) {
  return { inputs, drafts, images: [], provider: provider.value }
}
function displayGallery() {
  gallery(entry, async (src) => {
    await setPhoto(src)
    editingSaved = true
    $('editPhoto').click()
  })
}
async function setPhoto(src) {
  removePhoto()
  if (!src) return
  photo = src
  $('thumb').src = src
  await $('thumb').decode()
  $('reference').hidden = false
}
function present(next, ref, generated) {
  drafts = next
  $('draft').replaceChildren(
    ...drafts.map(({ market }, i) => new Option(market?.name || 'General', i)),
  )
  $('draftLabel').hidden = !drafts[0]?.market
  reference = ref
  $('empty').hidden = true
  $('results').hidden = !drafts.length
  $('download').hidden = $('generatedAd').hidden = !generated
  if (generated)
    $('download').href = $('download').querySelector('img').src = generated
  if (drafts.length) showDraft()
  dirty = false
}
function discardOK() {
  return !dirty || confirm('Discard unsaved listing edits?')
}
setupLibrary(async (read) => {
  if (!discardOK()) return
  busy('Opening…')
  try {
    const saved = await read()
    const load = async (kind) => {
      const img = saved.images.find((i) => i.kind === kind)
      return img ? source(img) : ''
    }
    const ref = await load('Reference'),
      generated = await load('Generated')
    await setPhoto(ref)
    for (const key of ['product', 'features', 'audience', 'tone', 'language'])
      form.elements[key].value = saved.inputs[key] ?? ''
    entry = saved
    present(saved.drafts, ref, generated)
    draftProvider = saved.provider
    displayProvider()
    displayGallery()
    $('saveNote').textContent = 'Saved locally'
    message(status, 'Opened from library · ' + saved.provider)
    $('library').open = false
    $('savedPanel').scrollIntoView({ block: 'center' })
  } catch (e) {
    $('libraryNote').textContent = e.message
  } finally {
    busy()
  }
})
for (const k of fields)
  $(k).addEventListener('input', () => {
    if (!entry) return
    dirty = true
    $('saveNote').textContent = 'Unsaved edits · Save changes before leaving'
  })
window.addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault()
    e.returnValue = true
  }
})
async function saveEntry() {
  syncDraft()
  try {
    await storeProduct(entry)
    dirty = false
    if (reference && !entry.images.some((i) => i.kind === 'Reference'))
      await attach(entry, 'Reference', reference)
    displayGallery()
    $('saveNote').textContent = 'Saved locally'
    await refreshLibrary()
  } catch (e) {
    dirty = true
    $('saveNote').textContent = 'Save incomplete. ' + e.message
  }
}
$('saveListing').onclick = async () => {
  busy('Saving…')
  try {
    await saveEntry()
  } finally {
    busy()
  }
}
async function archive(kind, src, standalone = false) {
  if (!localLibrary()) return
  let target = entry
  if (!target?.id || standalone) {
    target = product(
      { ...details(), product: form.elements.product.value || kind + ' image' },
      [],
    )
    await storeProduct(target)
  }
  await attach(target, kind, src)
  if (target === entry) displayGallery()
  await refreshLibrary()
}
$('archiveStudio').onclick = async () => {
  try {
    const standalone =
      !entry || (!editingSaved && (!reference || photo !== reference))
    await archive('Studio', $('preview').toDataURL(), standalone)
    $('studioStatus').textContent = 'Image saved to product library.'
  } catch (e) {
    $('studioStatus').textContent = e.message
  }
}
document.addEventListener('canva-import', async (e) => {
  try {
    await archive(
      'Canva',
      e.detail.blob,
      e.detail.studio && !editingSaved && (!reference || photo !== reference),
    )
  } catch (err) {
    $('syncMessage').textContent = 'Imported but not saved. ' + err.message
  }
})

form.onsubmit = async (e) => {
  e.preventDefault()
  if (!discardOK()) return
  const data = { ...details(), photo }
  busy('Generating…')
  message(status, 'Preparing your listing…')
  try {
    if (!data.product && !data.features && !photo)
      throw Error('Enter a product idea, features or a photo.')
    await check()
    const run = chooseRun()
    if (fastMode() && photo) {
      const image = $('thumb')
      const scale = 896 / Math.max(image.naturalWidth, image.naturalHeight)
      if (scale < 1) {
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
        data.photo = canvas.toDataURL('image/jpeg', 0.9)
      }
    }
    const next = [],
      errors = [],
      list = targets()
    for (const market of list) {
      message(
        status,
        'Generating ' +
          (market?.name || 'listing') +
          ' · ' +
          (next.length + errors.length + 1) +
          ' of ' +
          list.length,
      )
      $('generate').textContent = status.textContent
      try {
        const result = await run(data, market)
        next.push({ market, values: fields.map((k) => result[k]) })
      } catch (err) {
        errors.push((market ? market.name + ' · ' : '') + err.message)
      }
    }
    if (!next.length) throw Error(errors.join(' / '))
    present(next, photo, '')
    if (localLibrary()) {
      const { photo: ignored, ...inputs } = data
      entry = product(inputs, next)
      displayGallery()
      await saveEntry()
    }
    draftProvider = provider.value
    displayProvider()
    message(
      status,
      'Draft ' +
        ++count +
        ' · ' +
        name() +
        ' · ' +
        drafts.length +
        ' ready. ' +
        errors.join(' / '),
      !!errors.length,
    )
  } catch (err) {
    message(status, err.message, true)
  } finally {
    busy()
    document.querySelector('article').scrollIntoView({ block: 'nearest' })
    status.scrollIntoView({ block: 'nearest' })
  }
}
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(values().join('\n\n'))
    message(status, 'Listing copied')
  } catch {
    message(
      status,
      'Clipboard blocked. Select text in each field to copy.',
      true,
    )
  }
}
$('export').onclick = async () => {
  syncDraft()
  try {
    if (!drafts[0].market) await save([headings, values()], 'listing')
    else
      await workbook(
        drafts.map(({ market, values }) => ({
          market,
          rows: [market.columns.split('|'), values],
        })),
      )
  } catch (err) {
    message(status, err.message, true)
  }
}
$('image').onclick = async () => {
  busy('Creating image…')
  const el = $('imageStatus')
  message(el, 'Creating a studio image. This can take a couple of minutes…')
  try {
    const { src } = await api('image', {
      provider: provider.value,
      product: $('title').value,
      features: values().slice(1, 3).join('\n'),
      photo: reference,
    })
    $('download').href = src
    $('download').querySelector('img').src = src
    $('download').hidden = false
    syncDraft()
    showDraft()
    $('generatedAd').hidden = false
    message(el, 'OpenAI concept image · Check details before use.')
    $('download').scrollIntoView({ block: 'nearest' })
    await archive('Generated', src)
  } catch (err) {
    message(el, err.message, true)
  } finally {
    busy()
  }
}
const progress = $('progress')
$('template').onclick = () =>
  save(
    [columns, ['Forma Lamp', 'Brass finish', 'Design lovers']],
    'products',
  ).catch((e) => message(progress, e.message, true))
$('excel').onchange = async (e) => {
  rows = []
  busy('Reading workbook…')
  try {
    rows = await load(e.target.files[0])
    message(
      progress,
      rows.length +
        ' products ready. ' +
        (ai
          ? 'One billed OpenAI request per row per selected marketplace.'
          : name()),
    )
  } catch (err) {
    message(progress, err.message, true)
  } finally {
    busy()
  }
}
$('batch').onclick = async () => {
  const { tone, language } = details()
  busy('Processing workbook…')
  try {
    await check()
    const run = chooseRun()
    if (provider.value === 'template' && language !== 'English')
      throw Error('Choose Ollama or OpenAI for translations.')
    const libraryRows = new Map()
    const sheets = [],
      list = targets(),
      total = list.length * rows.length
    let failed = 0,
      done = 0
    for (const market of list) {
      const output = [
        [
          ...columns,
          ...(market ? market.columns.split('|') : headings),
          'Status',
        ],
      ]
      sheets.push({ market, rows: output })
      for (const row of rows) {
        message(
          progress,
          (market?.name || 'Generating') +
            ' · ' +
            ++done +
            ' of ' +
            total +
            '…',
        )
        try {
          const result = await run({ ...row, tone, language }, market, row)
          if (!libraryRows.has(row))
            libraryRows.set(row, product({ ...row, tone, language }, []))
          libraryRows
            .get(row)
            .drafts.push({ market, values: fields.map((k) => result[k]) })
          output.push([
            ...Object.values(row),
            ...fields.map((k) => result[k]),
            name(),
          ])
        } catch (err) {
          failed++
          output.push([
            ...Object.values(row),
            ...fields.map(() => ''),
            err.message,
          ])
        }
      }
    }
    let unsaved = 0
    if (localLibrary()) {
      for (const record of libraryRows.values()) {
        try {
          await storeProduct(record)
        } catch {
          unsaved++
        }
      }
      await refreshLibrary()
    }
    if (list[0]) await workbook(sheets)
    else await save(sheets[0].rows, 'bambus-listings')
    message(
      progress,
      total -
        failed +
        ' generated · ' +
        failed +
        ' failed. See Status in the workbook.' +
        (unsaved
          ? ' ' + unsaved + ' products could not be saved locally.'
          : ''),
      !!failed || !!unsaved,
    )
  } catch (err) {
    message(progress, err.message, true)
  } finally {
    busy()
  }
}

$('bulkToggle').onclick = () => {
  $('bulk').open = !$('bulk').open
  if ($('bulk').open) $('bulk').scrollIntoView({ block: 'nearest' })
}
$('bulk').ontoggle = () =>
  $('bulkToggle').setAttribute('aria-expanded', String($('bulk').open))
$('homeMenu').onclick = () => {
  $('library').open = false
  $('bulk').open = false
}
const drop = $('drop')
drop.ondragover = (e) => {
  e.preventDefault()
  drop.classList.add('drag')
}
drop.ondragleave = () => drop.classList.remove('drag')
drop.ondrop = (e) => {
  e.preventDefault()
  drop.classList.remove('drag')
  if ($('photo').disabled || !e.dataTransfer.files.length) return
  $('photo').files = e.dataTransfer.files
  $('photo').dispatchEvent(new Event('change'))
}

document.addEventListener('products-deleted', ({ detail }) => {
  if (!entry || !detail.includes(entry.id)) return
  dirty = false
  entry = null
  drafts = []
  reference = ''
  removePhoto()
  $('results').hidden = $('savedPanel').hidden = true
  $('empty').hidden = false
  $('copy').disabled = true
  message(status, 'Product deleted')
})
