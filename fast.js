// A run owns its cache. Never reuse drafts across user edits or provider changes.
export function fastRun(generate) {
  const pending = new Map()
  return async (data, market, key = 0) => {
    if (!pending.has(key))
      pending.set(key, generate({ ...data, concise: true }))
    const result = { ...(await pending.get(key)) }
    const tags = result.keywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    switch (market?.id) {
      case 0:
        result.bullets = result.bullets.split('\n').slice(0, 5).join('\n')
        break
      case 2:
        result.description = result.meta || result.description
        break
      case 5:
        result.keywords = tags.slice(0, 13).join(', ')
        break
      case 6:
        result.keywords = tags
          .map((t) => t.replace(/[^\p{L}\p{M}\p{N}_]/gu, ''))
          .filter(Boolean)
          .map((t) => '#' + t)
          .join(' ')
        break
      case 7:
        result.description = [result.meta || result.description, result.bullets]
          .filter(Boolean)
          .join('\n')
        break
    }
    return result
  }
}
