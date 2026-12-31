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
$('manageMarkets').onclick = () => {
  if (!master.length) return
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
