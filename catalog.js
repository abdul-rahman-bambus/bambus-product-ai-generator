export function views(container, rows) {
  const modes = ['Grid', 'List']
  for (const mode of modes) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = mode
    btn.onclick = () => {
      rows.classList.toggle('list', mode === 'List')
      for (const sibling of container.children)
        sibling.setAttribute('aria-pressed', String(sibling === btn))
    }
    container.append(btn)
  }
  container.firstChild.click()
}

export function card({
  name,
  subtitle,
  media,
  badges,
  checked,
  id,
  choose,
  edit,
  remove,
}) {
  const item = document.createElement('div')
  item.className = 'record'
  const box = document.createElement('input')
  box.type = 'checkbox'
  box.checked = checked
  box.value = id
  box.setAttribute('aria-label', 'Select ' + name + ' (#' + id + ')')
  box.onchange = () => choose(box.checked)
  const title = document.createElement('button')
  title.className = 'recordName'
  title.textContent = name
  title.onclick = edit
  const info = document.createElement('div')
  info.className = 'recordInfo'
  const note = document.createElement('div')
  note.textContent = subtitle
  info.append(title, note)
  if (badges) info.append(badges)
  const visual = document.createElement('button')
  visual.className = 'visual'
  visual.setAttribute('aria-label', 'Open ' + name)
  visual.onclick = edit
  visual.append(media)
  const actions = document.createElement('div')
  actions.className = 'recordActions'
  for (const [text, action] of [
    ['Edit', edit],
    ['Delete', remove],
  ]) {
    const button = document.createElement('button')
    button.textContent = text
    button.setAttribute('aria-label', text + ' ' + name)
    button.onclick = action
    if (text === 'Delete') button.className = 'danger'
    actions.append(button)
  }
  item.append(box, visual, info, actions)
  return item
}
