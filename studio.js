const $ = (id) => document.getElementById(id)
const studio = $('studio'),
  preview = $('preview'),
  tools = $('tools')
let worker, mask, subject, frame
function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
function note(text) {
  $('studioStatus').textContent = text
}
function enable(ready) {
  for (const control of tools.elements) control.disabled = !ready
}
export function resetPhoto() {
  worker?.terminate()
  worker = null
  mask = subject = null
  tools.reset()
  preview.width = 1
}
$('closeStudio').onclick = () => studio.close()
studio.onclose = () => {
  worker?.terminate()
  worker = null
  cancelAnimationFrame(frame)
}
function fail() {
  worker?.terminate()
  worker = null
  enable(false)
  note(
    'Could not isolate the product. Try a clear, contrasting photo in a current browser.',
  )
}
$('editPhoto').onclick = () => {
  studio.showModal()
  if (subject) return draw()
  enable(false)
  note('Removing background locally…')
  try {
    const img = $('thumb')
    const sample = canvas(320, 320).getContext('2d')
    sample.fillStyle = 'white'
    sample.fillRect(0, 0, 320, 320)
    sample.drawImage(img, 0, 0, 320, 320)
    const pixels = sample.getImageData(0, 0, 320, 320).data
    worker = new Worker(new URL('./cutout.worker.js', import.meta.url), {
      type: 'module',
    })
    worker.onerror = fail
    worker.onmessage = ({ data }) => {
      worker.terminate()
      worker = null
      if (!data) return fail()
      mask = data
      enable(true)
      isolate()
      draw()
    }
    worker.postMessage(pixels, [pixels.buffer])
  } catch {
    fail()
  }
}
// Normalize the 320px probability map, then apply it to the original RGB pixels.
function isolate() {
  const img = $('thumb')
  const ratio = Math.min(
    1,
    2400 / Math.max(img.naturalWidth, img.naturalHeight),
  )
  const w = Math.max(1, Math.round(img.naturalWidth * ratio)),
    h = Math.max(1, Math.round(img.naturalHeight * ratio))
  const ctx = canvas(w, h).getContext('2d')
  const alpha = canvas(320, 320).getContext('2d')
  const buffer = alpha.createImageData(320, 320)
  let low = 1,
    high = 0,
    left = 320,
    top = 320,
    right = -1,
    bottom = -1
  for (const p of mask) {
    low = Math.min(low, p)
    high = Math.max(high, p)
  }
  const edge = Number($('edge').value) / 100
  for (let i = 0; i < mask.length; i++) {
    const v = ((mask[i] - low) / (high - low) - edge) / (1 - 2 * edge)
    buffer.data[i * 4 + 3] = v * 255
    if (v > 0.12) {
      const x = i % 320,
        y = Math.floor(i / 320)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  }
  if (right < 0 || high - low < 0.01) {
    subject = null
    return
  }
  alpha.putImageData(buffer, 0, 0)
  ctx.drawImage(img, 0, 0, w, h)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(alpha.canvas, 0, 0, w, h)
  const x = Math.max(0, Math.floor(((left - 2) * w) / 320)),
    y = Math.max(0, Math.floor(((top - 2) * h) / 320))
  subject = canvas(
    Math.min(w, Math.ceil(((right + 3) * w) / 320)) - x,
    Math.min(h, Math.ceil(((bottom + 3) * h) / 320)) - y,
  )
  subject.getContext('2d').drawImage(ctx.canvas, -x, -y)
}
const palettes = {
  sand: ['#e6d2ba', '#fff6e9', '#eadac9'],
  sage: ['#b9cec1', '#f0f6ec', '#d0ded3'],
  mist: ['#c6cdd8', '#f8fafc', '#dbe0e8'],
  ink: ['#14202d', '#46586a', '#192637'],
}
function draw() {
  const [w, h] = $('size').value.split('x').map(Number)
  preview.width = w
  preview.height = h
  $('studioAd').disabled =
    $('savePhoto').disabled =
    $('cutout').disabled =
      !subject
  if (!subject)
    return note(
      'No clear subject detected. Reduce edge cleanup or try another photo.',
    )
  const ctx = preview.getContext('2d')
  const bg = $('backdrop').value,
    colors = palettes[bg]
  $('tint').hidden = bg !== 'custom'
  if (bg !== 'clear') {
    if (colors) {
      const gradient = ctx.createLinearGradient(0, 0, 0, h)
      colors.forEach((color, i) =>
        gradient.addColorStop([0, 0.74, 1][i], color),
      )
      ctx.fillStyle = gradient
    } else ctx.fillStyle = bg === 'white' ? 'white' : $('colour').value
    ctx.fillRect(0, 0, w, h)
  }
  const scale =
    (Math.min(w / subject.width, h / subject.height) * $('scale').value) / 100
  const sw = subject.width * scale,
    sh = subject.height * scale,
    x = (w - sw) / 2,
    y = (h - sh) / 2
  const strength = $('strength').value / 100
  const shadow = $('shadow').value
  $('strength').disabled = shadow === 'none'
  if (shadow === 'ground') {
    ctx.save()
    ctx.translate(w / 2, y + sh * 0.99)
    ctx.scale(sw * 0.57, Math.min(sh * 0.08, sw * 0.12))
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    shade.addColorStop(0, 'rgba(0,0,0,' + strength + ')')
    shade.addColorStop(1, 'transparent')
    ctx.fillStyle = shade
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  } else if (shadow === 'drop') {
    ctx.shadowColor = 'rgba(0,0,0,' + strength + ')'
    ctx.shadowBlur = w * 0.025
    ctx.shadowOffsetX = w * 0.015
    ctx.shadowOffsetY = h * 0.022
  }
  ctx.filter = 'brightness(' + $('light').value + '%)'
  ctx.drawImage(subject, x, y, sw, sh)
  note(
    w + ' × ' + h + ' px · Preview updates locally. Check edges before saving.',
  )
}
tools.oninput = (e) => {
  if (e.target.id === 'edge') isolate()
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(draw)
}
tools.onreset = () =>
  queueMicrotask(() => {
    if (mask && studio.open) {
      isolate()
      draw()
    }
  })
function download(source, name) {
  source.toBlob((blob) => {
    if (!blob) return note('Export failed. Try a smaller format.')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = name + '.png'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  })
}
$('savePhoto').onclick = () =>
  download(preview, 'bambus-' + $('backdrop').value + '-' + $('size').value)
$('cutout').onclick = () => download(subject, 'bambus-cutout')
export function getCutout() {
  return subject
}
