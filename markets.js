import { views, card } from './catalog.js'
import write from 'write-excel-file/browser'
import { defaults } from './defaults.js'
const $ = (id) => document.getElementById(id)
const storage = 'bambus.markets.v1'
let master = [],
  revision,
  browserOnly = false
export function localLibrary() {
  return !browserOnly && Number.isInteger(revision)
}
async function database(options) {
  const response = await fetch('/api/markets', {
    cache: 'no-store',
    ...options,
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Cannot save the master.')
  return data
}
async function persist(records) {
  if (browserOnly) {
    localStorage.setItem(storage, JSON.stringify(records))
    return
  }
  const saved = await database({
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records, revision }),
  })
  revision = saved.revision
  $('databaseStatus').textContent = 'Saved in local SQLite database'
}
async function initialize() {
  const status = $('databaseStatus')
  let legacy
  try {
    legacy = JSON.parse(localStorage.getItem(storage))
  } catch {}
  try {
    const data = await database()
    browserOnly = data.browserOnly === true
    if (browserOnly) {
      master = legacy || defaults
      status.textContent = 'Cloud preview · Saved in this browser only'
      $('marketForm').querySelector('button').textContent = 'Save in browser'
    } else {
      revision = data.revision
      master = data.records
      status.textContent = 'Local SQLite database'
      if (legacy && revision === 0) {
        await persist(legacy)
        master = legacy
        status.textContent = 'Imported browser records into SQLite'
      }
      if (legacy && JSON.stringify(master) === JSON.stringify(legacy)) {
        try {
          localStorage.removeItem(storage)
        } catch {}
      } else if (legacy) {
        status.textContent =
          'SQLite already has edits. Older browser records were retained separately.'
      }
    }
    render()
  } catch (err) {
    status.textContent =
      'Master unavailable. Keep your browser data and reload. ' + err.message
    return false
  }
  return true
}
const selected = new Set()
export function targets() {
  const list = master.filter((m) => m.active && selected.has(m.id))
  return list.length ? list : [null]
}
function summary() {
  $('marketCount').textContent = selected.size
    ? selected.size +
      ' selected · ' +
      ($('provider').value === 'ollama' && $('speedMode').value === 'fast'
        ? 'One shared AI draft per product'
        : $('provider').value === 'template'
          ? 'Local template'
          : 'One request per product per marketplace')
    : 'No selection · General listing'
}
function render() {
  $('channels').replaceChildren()
  $('records').replaceChildren()
  for (const m of master) {
    $('records').add(new Option(m.name + (m.active ? '' : ' (inactive)'), m.id))
    if (!m.active) continue
    const label = document.createElement('label'),
      box = document.createElement('input'),
      icon = document.createElement('span')
    box.type = 'checkbox'
    box.checked = selected.has(m.id)
    box.onchange = () => {
      if (box.checked) selected.add(m.id)
      else selected.delete(m.id)
      summary()
    }
    icon.style.background = m.color
    if (m.logo || m.mark.length > 2) {
      const img = new Image()
      img.alt = ''
      img.src = m.logo || '/markets/' + m.mark + '.svg'
      icon.append(img)
    } else icon.textContent = m.mark
    label.append(box, icon, m.name)
    $('channels').append(label)
  }
  $('records').add(new Option('+ Add marketplace', 'new'))
  summary()
}
export const ready = initialize()
$('allMarkets').onclick = () => {
  for (const m of master) if (m.active) selected.add(m.id)
  render()
}
$('noneMarkets').onclick = () => {
  selected.clear()
  render()
}
const edit = $('marketForm'),
  fields = ['name', 'guide', 'columns', 'width', 'height', 'format']
let current
function load() {
  current = master.find((m) => String(m.id) === $('records').value) || {
    ...defaults[9],
    id: Date.now(),
    name: '',
    guide: '',
  }
  for (const k of fields) edit.elements[k].value = current[k]
  edit.elements.active.checked = current.active
  edit.elements.logo.value = ''
  $('marketError').textContent = ''
}
function editMarket(id) {
  $('records').value = String(id)
  load()
  $('master').showModal()
}
$('records').onchange = load
$('exitMaster').onclick = () => $('master').close()
edit.onsubmit = async (e) => {
  e.preventDefault()
  try {
    const m = { ...current, active: edit.elements.active.checked }
    for (const k of fields) m[k] = edit.elements[k].value.trim()
    m.width = Number(m.width)
    m.height = Number(m.height)
    if (
      !m.name ||
      !m.guide ||
      master.some(
        (x) => x.id !== m.id && x.name.toLowerCase() === m.name.toLowerCase(),
      )
    )
      throw Error('Enter a unique name and instructions.')
    const cols = m.columns.split('|')
    if (cols.length !== 5 || cols.some((c) => !c.trim()))
      throw Error('Provide five column names separated by |.')
    const file = edit.elements.logo.files[0]
    if (file) {
      const bitmap = await createImageBitmap(file)
      const c = document.createElement('canvas')
      c.width = c.height = 80
      fit(c, bitmap)
      bitmap.close()
      m.logo = c.toDataURL()
    }
    const next = master.filter((x) => x.id !== m.id)
    next.splice(
      master.includes(current) ? master.indexOf(current) : next.length,
      0,
      m,
    )
    await persist(next)
    master = next
    renderMaster()
    if (!m.active) selected.delete(m.id)
    render()
    $('records').value = m.id
    $('master').close()
  } catch (err) {
    $('marketError').textContent = err.message
  }
}
function fit(c, img) {
  const scale = Math.min(c.width / img.width, c.height / img.height)
  const w = img.width * scale,
    h = img.height * scale
  c.getContext('2d').drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h)
}
export async function picture(m, src) {
  const c = document.createElement('canvas')
  c.width = m.width
  c.height = m.height
  const ctx = c.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, c.width, c.height)
  if (typeof src === 'string') {
    const img = new Image()
    img.src = src
    await img.decode()
    src = img
  }
  fit(c, src)
  const link = document.createElement('a')
  link.href = c.toDataURL('image/' + m.format, 0.94)
  link.download = m.name + '-' + m.width + 'x' + m.height + '.' + m.format
  link.click()
}
export function workbook(sheets) {
  return write(
    sheets.map(({ market, rows }, i) => ({
      sheet: i + 1 + ' ' + market.name.replace(/[\\/?*:\[\]']/g, ' ').trim(),
      columns: rows[0].map((_, j) => ({ width: j === 1 ? 55 : 32 })),
      data: rows.map((row, r) =>
        row.map((v) => ({
          type: String,
          value: String(v ?? ''),
          wrap: true,
          ...(!r ? { fontWeight: 'bold', backgroundColor: '#DDEFE7' } : {}),
        })),
      ),
    })),
  ).toFile('bambus-marketplaces.xlsx')
}

$('speedMode').addEventListener('change', summary)
$('provider').addEventListener('change', summary)

export function logoFor(record) {
  const m =
    master.find((x) => x.id === record.id) ||
    master.find((x) => x.name === record.name) ||
    defaults.find((x) => x.name === record.name) ||
    record
  const tile = document.createElement('span')
  tile.className = 'badgeLogo'
  tile.title = record.name
  tile.setAttribute('aria-label', record.name)
  tile.setAttribute('role', 'img')
  tile.style.backgroundColor = m.logo ? '#fff' : m.color || '#456858'
  if (m.logo || m.mark?.length > 2) {
    const icon = new Image()
    icon.src = m.logo || '/markets/' + m.mark + '.svg'
    icon.alt = ''
    tile.append(icon)
  } else tile.textContent = m.mark || m.name.slice(0, 2)
  return tile
}
const chosen = new Set()
const filtered = () =>
  master.filter((m) =>
    m.name.toLowerCase().includes($('findMarket').value.trim().toLowerCase()),
  )
function masterCount() {
  $('downloadMarkets').textContent = 'Export Excel (' + chosen.size + ')'
  $('downloadMarkets').disabled = $('removeMarkets').disabled = !chosen.size
}
function renderMaster() {
  const rows = filtered()
  $('marketRows').replaceChildren(
    ...rows.map((m) =>
      card({
        id: m.id,
        name: m.name,
        media: logoFor(m),
        subtitle:
          (m.active ? 'Active' : 'Inactive') +
          ' · ' +
          m.width +
          ' × ' +
          m.height +
          ' · ' +
          m.format.toUpperCase(),
        checked: chosen.has(m.id),
        choose: (on) => {
          if (on) chosen.add(m.id)
          else chosen.delete(m.id)
          masterCount()
        },
        edit: () => editMarket(m.id),
        remove: () => removeMarkets([m.id]),
      }),
    ),
  )
  $('masterNote').textContent = rows.length ? '' : 'No matching marketplaces.'
  masterCount()
}
async function removeMarkets(ids) {
  const names = master.filter((m) => ids.includes(m.id)).map((m) => m.name)
  if (
    !names.length ||
    !confirm(
      'Delete ' +
        names.join(', ') +
        ' from the master? Saved products will keep their existing drafts.',
    )
  )
    return
  try {
    const next = master.filter((m) => !ids.includes(m.id))
    await persist(next)
    master = next
    for (const id of ids) {
      chosen.delete(id)
      selected.delete(id)
    }
    render()
    renderMaster()
  } catch (err) {
    $('masterNote').textContent = err.message
  }
}
views($('marketViews'), $('marketRows'))
$('markAll').onclick = () => {
  for (const m of filtered()) chosen.add(m.id)
  renderMaster()
}
$('markNone').onclick = () => {
  chosen.clear()
  renderMaster()
}
$('removeMarkets').onclick = () => removeMarkets([...chosen])
$('findMarket').oninput = renderMaster
$('addMarket').onclick = () => editMarket('new')
$('downloadMarkets').onclick = async () => {
  const records = master.filter((m) => chosen.has(m.id))
  if (!records.length) return
  const rows = [
    [
      'Logo',
      'Marketplace',
      'Active',
      'Width',
      'Height',
      'Format',
      'Listing instructions',
      'Excel headers',
    ],
  ]
  const images = []
  $('masterNote').textContent = 'Preparing Excel workbook…'
  $('downloadMarkets').disabled = true
  try {
    for (const m of records) {
      rows.push([
        '',
        m.name,
        m.active ? 'Yes' : 'No',
        m.width,
        m.height,
        m.format,
        m.guide,
        m.columns,
      ])
      const c = document.createElement('canvas')
      c.width = c.height = 100
      const ctx = c.getContext('2d')
      ctx.fillStyle = m.logo ? 'white' : m.color
      ctx.fillRect(0, 0, 100, 100)
      const icon = logoFor(m).querySelector('img')
      if (icon) {
        await icon.decode()
        ctx.drawImage(icon, 10, 10, 80, 80)
      } else {
        ctx.fillStyle = 'white'
        ctx.font = 'bold 52px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(m.mark, 50, 68)
      }
      images.push({
        content: await new Promise((resolve) => c.toBlob(resolve)),
        contentType: 'image/png',
        width: 46,
        height: 46,
        dpi: 96,
        anchor: { row: rows.length, column: 1 },
        offsetX: 6,
        offsetY: 6,
      })
    }
    await write(
      rows.map((row, r) =>
        row.map((v) => ({
          value: String(v),
          type: String,
          height: r ? 64 : 26,
          wrap: true,
          ...(!r ? { fontWeight: 'bold', backgroundColor: '#DDEFE7' } : {}),
        })),
      ),
      {
        images,
        columns: [11, 26, 12, 12, 12, 12, 60, 48].map((width) => ({ width })),
      },
    ).toFile('bambus-marketplaces.xlsx')
    $('masterNote').textContent =
      'Exported ' + records.length + ' marketplace records.'
  } catch (e) {
    $('masterNote').textContent = e.message
  } finally {
    masterCount()
  }
}
function navigate(page, title) {
  $('marketPage').hidden = page !== 'marketPage'
  $('settingsPage').hidden = page !== 'settingsPage'
  if (page) $('library').open = false
  $('locationName').textContent = title
  window.scrollTo(0, 0)
}
$('manageMarkets').onclick = async () => {
  if (await ready) {
    navigate('marketPage', 'Marketplace Master')
    renderMaster()
  }
}
$('homeMenu').addEventListener('click', () => navigate(null, 'Product Studio'))
$('libraryMenu').addEventListener('click', () =>
  navigate(null, 'Product Library'),
)

let savedLogo = '',
  pending = ''
function preview(src) {
  const el = $('brandPreview')
  el.replaceChildren()
  if (src) {
    const img = new Image()
    img.src = src
    img.alt = 'Logo preview'
    el.append(img)
  } else {
    const original = document.querySelector('.brand').cloneNode(true)
    original.hidden = false
    el.append(original)
  }
}
function applyLogo(src) {
  savedLogo = src
  const custom = $('brandLogo')
  document.querySelector('nav .brand').hidden = !!src
  custom.hidden = !src
  if (src) custom.src = src
  preview(src)
}
async function brand(options) {
  if (!localLibrary()) {
    const key = 'bambus.brand'
    if (options) localStorage.setItem(key, options.logo)
    return localStorage.getItem(key) || ''
  }
  const res = await fetch(
    '/api/markets/branding',
    options
      ? {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(options),
        }
      : {},
  )
  if (!res.ok) throw Error('Could not access logo settings.')
  return (await res.json()).logo
}
const branding = ready
  .then(async (ok) => {
    if (ok) applyLogo(await brand())
  })
  .catch((e) => {
    $('brandNote').textContent = e.message
  })
$('settingsMenu').onclick = async () => {
  await branding
  navigate('settingsPage', 'Settings')
  pending = ''
  $('logoFile').value = ''
  preview(savedLogo)
  $('brandNote').textContent = ''
}
$('logoFile').onchange = async () => {
  pending = ''
  const file = $('logoFile').files[0]
  if (!file) return
  try {
    if (
      file.size > 4000000 ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
    )
      throw Error('Choose a PNG, JPEG or WebP under 4 MB.')
    const img = await createImageBitmap(file)
    const ratio = Math.min(1, 640 / img.width, 200 / img.height)
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.width * ratio))
    c.height = Math.max(1, Math.round(img.height * ratio))
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    img.close()
    if (file !== $('logoFile').files[0]) return
    pending = c.toDataURL()
    preview(pending)
    $('brandNote').textContent = 'Preview ready. Choose Save logo to apply.'
  } catch (e) {
    $('brandNote').textContent = e.message
  }
}
async function changeLogo(logo) {
  try {
    applyLogo(await brand({ logo }))
    pending = ''
    $('logoFile').value = ''
    $('brandNote').textContent = localLibrary()
      ? 'Saved on this computer.'
      : 'Saved in this browser.'
  } catch (e) {
    $('brandNote').textContent = e.message
  }
}
$('saveLogo').onclick = () =>
  pending
    ? changeLogo(pending)
    : ($('brandNote').textContent = 'Choose a logo first.')
$('restoreLogo').onclick = () => changeLogo('')
