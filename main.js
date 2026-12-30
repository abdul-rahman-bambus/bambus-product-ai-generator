import './ads.js'
import { resetPhoto } from './studio.js'
import { listing } from './listing.js'
import { columns, save, load } from './excel.js'

const $ = (id) => document.getElementById(id)
const form = document.querySelector('form')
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
  document
    .querySelectorAll('input,select,textarea,button')
    .forEach((el) => (el.disabled = !!label))
  $('batch').disabled = !!label || !rows.length
  $('copy').disabled = !!label || $('results').hidden
  $('generate').textContent =
    label || (count ? '✦  Generate another listing' : '✦  Generate listing')
}
async function api(path, data) {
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
  ai = provider.value === 'openai'
  $('mode').textContent = name()
  $('notice').textContent = ai
    ? 'Generation sends inputs to OpenAI. Each request is billed separately.'
    : provider.value === 'ollama'
      ? 'Gemma 3 runs on the Bambus server. Photos stay on your computer when running locally. First load may take a few minutes.'
      : 'English text only. Choose Ollama to identify a product from a photo.'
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
        (ai ? ' · One billed request per row.' : ''),
    )
}
provider.onchange = displayProvider
displayProvider()
async function check() {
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
form.onsubmit = async (e) => {
  e.preventDefault()
  const data = { ...details(), photo }
  busy('Generating…')
  message(status, 'Preparing your listing…')
  try {
    if (!data.product && !data.features && !photo)
      throw Error('Enter a product idea, features or a photo.')
    await check()
    const result = await generate(data)
    fields.forEach((k) => ($(k).value = result[k]))
    reference = photo
    $('empty').hidden = true
    $('results').hidden = false
    $('download').hidden = true
    $('generatedAd').hidden = true
    draftProvider = provider.value
    displayProvider()
    message(
      status,
      'Draft ' + ++count + ' · ' + name() + ' · Edit any field below',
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
$('export').onclick = () =>
  save([headings, values()], 'listing').catch((e) =>
    message(status, e.message, true),
  )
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
    $('generatedAd').hidden = false
    message(el, 'OpenAI concept image · Check details before use.')
    $('download').scrollIntoView({ block: 'nearest' })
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
        (ai ? 'One billed OpenAI request per row.' : name()),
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
    if (provider.value === 'template' && language !== 'English')
      throw Error('Choose Ollama or OpenAI for translations.')
    const output = [[...columns, ...headings, 'Status']]
    let failed = 0
    for (const row of rows) {
      message(
        progress,
        'Generating ' + output.length + ' of ' + rows.length + '…',
      )
      try {
        const result = await generate({ ...row, tone, language })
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
    await save(output, 'bambus-listings')
    message(
      progress,
      rows.length -
        failed +
        ' generated · ' +
        failed +
        ' failed. See Status in the workbook.',
      !!failed,
    )
  } catch (err) {
    message(progress, err.message, true)
  } finally {
    busy()
  }
}
