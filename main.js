import { listing } from './listing.js'

const form = document.querySelector('form')
const output = document.querySelector('#output')
const status = document.querySelector('footer')
const mode = document.querySelector('#mode')
const button = document.querySelector('#generate')
const details = () => Object.fromEntries([...new FormData(form)].map(([k,v]) => [k,v.trim()]))
output.value = listing(details())
status.textContent = 'Sample listing · Edit the text directly'
let available = false
window.LanguageModel?.availability().then(state => {
  available = state === 'available'
  if (available) mode.textContent = 'On-device AI'
}).catch(() => {})

form.onsubmit = async event => {
  event.preventDefault()
  const data = details()
  if (Object.values(data).includes('')) {
    status.textContent = 'Fill in all product details first.'
    return
  }
  button.disabled = true
  button.textContent = 'Generating…'
  let session
  let draft
  try {
    if (available) {
      session = await LanguageModel.create()
      draft = await session.prompt('Write a short plain text product listing with title, description and bullets. Use only these facts and the specified tone. ' + JSON.stringify(data))
    }
  } catch {
    mode.textContent = 'Local templates'
  } finally {
    session?.destroy()
    button.disabled = false
    button.textContent = '✦  Generate listing'
  }
  output.value = draft || listing(data)
  status.textContent = draft ? 'Generated with on-device AI' : 'Generated from a local template'
  output.focus()
}

document.querySelector('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(output.value)
    status.textContent = 'Copied to clipboard'
  } catch {
    output.select()
    status.textContent = 'Text selected. Use your device’s copy command.'
  }
}
