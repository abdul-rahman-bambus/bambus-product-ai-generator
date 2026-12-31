import write from 'write-excel-file/browser'
const defaults = [
  [
    'Amazon India',
    'a',
    '#243345',
    2000,
    2000,
    'Lead with searchable product type and verified attributes. Write up to five distinct benefit bullets and non-repeating search terms.',
    'Product title|Product description|Key features|Search terms|Summary',
  ],
  [
    'Flipkart',
    'F',
    '#2364df',
    1500,
    1500,
    'Use a concise catalog title. Put verified specifications in attribute – value lines in bullets.',
    'Catalog title|Overview|Specifications|Search keywords|Short description',
  ],
  [
    'Meesho',
    'm',
    '#990961',
    1080,
    1350,
    'Use simple everyday language. Prioritize supplied size, material, color and pack details in bullets.',
    'Product name|Description|Product details|Tags|Short summary',
  ],
  [
    'Shopify',
    'shopify',
    '#57832a',
    2048,
    2048,
    'Write brand-led storefront copy with a gentle call to action and product tags.',
    'Title|Body|Benefits|Tags|SEO description',
  ],
  [
    'WooCommerce',
    'woocommerce',
    '#8046ba',
    1200,
    1200,
    'Give a detailed store description, product attributes and a compact short description in meta.',
    'Name|Description|Attributes|Tags|Short description',
  ],
  [
    'Etsy',
    'etsy',
    '#d84d00',
    2400,
    1800,
    'Use natural buyer search phrases, styling ideas and up to 13 short tags. Never assume handmade origin.',
    'Listing title|Item story|Details|Etsy tags|Search snippet',
  ],
  [
    'Instagram',
    'instagram',
    '#cc2876',
    1080,
    1350,
    'Use a short hook, a conversational caption with call to action, and relevant hashtags in keywords.',
    'Hook|Caption|Talking points|Hashtags|Short caption',
  ],
  [
    'Facebook Marketplace',
    'facebook',
    '#1672ec',
    1200,
    1200,
    'Write a short local classified ad. Include condition, price and pickup only when provided.',
    'Listing title|Classified ad|Item details|Search tags|Preview',
  ],
  [
    'IndiaMART',
    'IM',
    '#26458c',
    1000,
    1000,
    'Write a B2B supplier listing. Include technical specifications, MOQ and unit price only if supplied.',
    'Product name|Supplier description|Technical specifications|Trade terms|Summary',
  ],
  [
    'Own Website',
    '◎',
    '#165946',
    1600,
    900,
    'Write an SEO landing page with a brand story based on supplied facts and a clear call to action.',
    'Page heading|Page copy|Benefits|SEO keywords|Meta description',
  ],
].map(([name, mark, color, width, height, guide, columns], id) => ({
  id,
  name,
  mark,
  color,
  width,
  height,
  guide,
  columns,
  format: id === 9 ? 'webp' : 'jpeg',
  active: true,
}))
const $ = (id) => document.getElementById(id)
const storage = 'bambus.markets.v1'
let master = defaults
try {
  master = JSON.parse(localStorage.getItem(storage)) || defaults
} catch {}
const selected = new Set()
export function targets() {
  const list = master.filter((m) => m.active && selected.has(m.id))
  return list.length ? list : [null]
}
function summary() {
  $('marketCount').textContent = selected.size
    ? selected.size +
      ' selected · One request per product per marketplace with AI'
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
render()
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
    localStorage.setItem(storage, JSON.stringify(next))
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
