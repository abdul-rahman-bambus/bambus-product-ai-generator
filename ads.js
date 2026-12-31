import { getCutout } from './studio.js'
const $ = (id) => document.getElementById(id)
const dialog = $('ad')
const canvas = $('adPreview')
const ctx = canvas.getContext('2d')
const palettes = {
  forest: ['#143e34', '#dcf7bb'],
  clay: ['#853e30', '#ffe2ba'],
  night: ['#162342', '#c8daff'],
}
let picture,
  pending = false
const report = (text) => ($('adMessage').textContent = text)
function render() {
  canvas.width = 1080
  const h = (canvas.height = Number($('adFormat').value))
  const [dark, accent] = palettes[$('adStyle').value]
  const story = h === 1920
  const header = story ? 350 : 190,
    foot = story ? 340 : 170
  const scale = Math.min(
    1080 / picture.width,
    (h - header - foot) / picture.height,
  )
  const w = picture.width * scale,
    height = picture.height * scale
  const photo = {
    x: (1080 - w) / 2,
    y: header + (h - header - foot - height) / 2,
    w,
    h: height,
  }
  ctx.fillStyle = dark
  ctx.fillRect(0, 0, 1080, h)
  ctx.drawImage(picture, photo.x, photo.y, w, height)
  const texts = []
  function line(value, y, size, color) {
    if (!value) return
    ctx.font = 'bold ' + size + 'px Arial'
    size = Math.min(size, (size * 970) / ctx.measureText(value).width)
    ctx.font = 'bold ' + size + 'px Arial'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.fillText(value, 540, y)
    texts.push({ value, y, size, color })
  }
  const title = $('adHeadline').value.trim()
  ctx.font = 'bold 58px Arial'
  const spaces = Array.from(title.matchAll(/ /g), (m) => m.index)
  const split = spaces.sort(
    (a, b) => Math.abs(a - title.length / 2) - Math.abs(b - title.length / 2),
  )[0]
  const center = header - 90
  if (split && ctx.measureText(title).width > 970) {
    line(title.slice(0, split), center - 34, 56, '#ffffff')
    line(title.slice(split + 1), center + 34, 56, '#ffffff')
  } else line(title, center, 60, '#ffffff')
  line($('adCta').value.trim(), h - foot + 75, 48, accent)
  return { photo, texts, dark, h }
}
async function presentation() {
  const { default: Pptx } = await import('pptxgenjs')
  const ppt = new Pptx()
  const { photo, texts, dark, h } = render()
  ppt.defineLayout({ name: 'SOCIAL', width: 1080 / 96, height: h / 96 })
  ppt.layout = 'SOCIAL'
  ppt.title = 'Bambus product ad'
  const slide = ppt.addSlide()
  slide.background = { color: dark.slice(1) }
  slide.addImage({
    data: picture.toDataURL('image/png'),
    x: photo.x / 96,
    y: photo.y / 96,
    w: photo.w / 96,
    h: photo.h / 96,
    objectName: 'Product photo',
  })
  for (const { value, y, size, color } of texts) {
    slide.addText(value, {
      x: 0,
      y: (y - 40) / 96,
      w: 1080 / 96,
      h: 80 / 96,
      margin: 0,
      align: 'center',
      valign: 'middle',
      fontFace: 'Arial',
      bold: true,
      fontSize: size * 0.75,
      wrap: false,
      color: color.slice(1),
    })
  }
  return ppt.write({ outputType: 'blob' })
}
async function status() {
  if (!dialog.open || pending) return
  try {
    const response = await fetch('/api/canva/status')
    if (!response.ok) throw Error()
    const { configured, connected, redirectUri } = await response.json()
    $('loginCanva').hidden = !configured || connected
    $('sendCanva').hidden = $('forgetCanva').hidden = !connected
    if (!configured)
      report(
        'Direct editing requires Canva credentials. See README → Canva setup.',
      )
    else if (connected && $('openAd').hidden)
      report(
        'Connected. Sending uploads the displayed photo and ad text to Canva.',
      )
    else if (!connected)
      report(
        'In Canva’s OAuth settings, register this redirect URI for the same client ID. Return navigation is separate. ' +
          redirectUri,
      )
  } catch {
    report(
      'Direct connection requires the local app at 127.0.0.1:5190. You can still download the PPTX.',
    )
  }
}
function open(source, title, studio = false) {
  $('adSourceLabel').hidden = !studio
  $('adSource').value = 'studio'
  setPicture(source)

  function setPicture(source) {
    picture = document.createElement('canvas')
    picture.width = source.naturalWidth || source.width
    picture.height = source.naturalHeight || source.height
    picture.getContext('2d').drawImage(source, 0, 0)
  }
  $('adSource').oninput = () =>
    setPicture($('adSource').value === 'cutout' ? getCutout() : source)
  $('adHeadline').value = title.trim().slice(0, 64)
  $('openAd').hidden = true
  $('loginCanva').hidden =
    $('sendCanva').hidden =
    $('forgetCanva').hidden =
      true
  report('')
  render()
  dialog.showModal()
  status()
}
$('studioAd').onclick = () =>
  open($('preview'), document.querySelector('[name=product]').value, true)
$('generatedAd').onclick = async () => {
  const img = $('download').querySelector('img')
  await img.decode()
  open(img, $('title').value)
}
dialog.oninput = () => {
  showVersion(false)
  $('openAd').hidden = true
  render()
}
dialog.oncancel = (e) => {
  if (pending) e.preventDefault()
}
$('closeAd').onclick = () => dialog.close()
dialog.onclose = () => {
  unlinkDesign()
  picture = null
  $('adSource').oninput = null
}
window.addEventListener('focus', status)
$('forgetCanva').onclick = async () => {
  unlinkDesign()
  await fetch('/api/canva/disconnect', { method: 'POST' })
  $('openAd').hidden = true
  status()
}
async function output(send) {
  if (pending) return
  pending = true
  const controls = dialog.querySelectorAll('input,select,button')
  controls.forEach((el) => (el.disabled = true))
  report(send ? 'Importing into Canva…' : 'Preparing editable file…')
  try {
    const file = await presentation()
    if (!send) {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(file)
      a.download = 'bambus-social-ad.pptx'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      report('Upload this PPTX from the Canva homepage to edit it.')
      return
    }
    $('openAd').hidden = true
    const response = await fetch('/api/canva/import', {
      method: 'POST',
      body: file,
      headers: { 'Content-Type': 'application/octet-stream' },
    })
    const result = await response.json()
    if (!response.ok) {
      if (
        response.status === 401 ||
        result.error?.includes('Session expired')
      ) {
        $('loginCanva').hidden = false
        $('sendCanva').hidden = true
      }
      throw Error(result.error)
    }
    linkDesign(result.draft)
    $('openAd').href = result.url
    $('openAd').textContent = result.projects
      ? 'Find your ad in Canva Projects ↗'
      : 'Edit design in Canva ↗'
    $('openAd').hidden = false
    report('Design imported. Check the layout in Canva before publishing.')
  } catch (err) {
    report(err.message || 'Export failed. Try another photo.')
  } finally {
    controls.forEach((el) => (el.disabled = false))
    pending = false
  }
}
$('pptx').onclick = () => output(false)
$('sendCanva').onclick = () => output(true)

let linked
function unlinkDesign() {
  linked?.channel?.close()
  linked?.controller?.abort()
  if (linked?.url) URL.revokeObjectURL(linked.url)
  linked = null
  $('canvaVersion').hidden = true
  $('adPreview').hidden = false
  $('canvaSync').hidden = true
  $('downloadEdit').hidden = $('compareEdit').hidden = true
  $('syncMessage').textContent = ''
  $('refreshEdit').disabled = false
}
function linkDesign(key) {
  unlinkDesign()
  if (!key) return
  $('canvaSync').hidden = false
  $('syncMessage').textContent =
    'Keep this tab open. Return from Canva to load page 1 here.'
  linked = { key }
  if (!window.BroadcastChannel) return
  const channel = new BroadcastChannel('bambus-canva-' + key)
  linked.channel = channel
  channel.onmessage = (event) => {
    if (event.data !== 'return' || linked?.key !== key) return
    channel.postMessage('received')
    window.focus()
    refreshDesign()
  }
}
function showVersion(edited) {
  $('canvaVersion').hidden = !edited
  $('adPreview').hidden = edited
  $('compareEdit').textContent = edited
    ? 'View Bambus layout'
    : 'View Canva edit'
}
async function refreshDesign() {
  if (!linked || linked.controller) return
  const current = linked
  current.controller = new AbortController()
  $('refreshEdit').disabled = true
  $('syncMessage').textContent = 'Importing your Canva edit…'
  try {
    const res = await fetch('/api/canva/export/' + current.key, {
      method: 'POST',
      signal: current.controller.signal,
    })
    if (!res.ok)
      throw Error(
        (await res.json().catch(() => null))?.error ||
          'Canva export unavailable. Try again later.',
      )
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const image = new Image()
    image.src = url
    try {
      await image.decode()
    } catch {
      URL.revokeObjectURL(url)
      throw Error('Canva returned an unreadable image.')
    }
    if (linked !== current) {
      URL.revokeObjectURL(url)
      return
    }
    if (current.url) URL.revokeObjectURL(current.url)
    current.url = url
    $('canvaVersion').src = $('downloadEdit').href = url
    $('downloadEdit').hidden = $('compareEdit').hidden = false
    showVersion(true)
    document.dispatchEvent(
      new CustomEvent('canva-import', {
        detail: { blob, studio: !$('adSourceLabel').hidden },
      }),
    )
    $('syncMessage').textContent =
      'Canva edit · Page 1 imported as PNG. Layout controls and PPTX apply to the original.'
  } catch (err) {
    if (linked === current) $('syncMessage').textContent = err.message
  } finally {
    if (linked === current) {
      current.controller = null
      $('refreshEdit').disabled = false
    }
  }
}
$('refreshEdit').onclick = refreshDesign
$('compareEdit').onclick = () => showVersion($('canvaVersion').hidden)
