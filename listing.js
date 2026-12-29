export function listing({product, audience, features, tone}) {
  const points = features.split('\n').map(line => line.trim()).filter(Boolean)
  const intro = {
    Friendly: `Meet ${product}, made with ${audience} in mind.`,
    Minimal: `Designed for ${audience}.`,
    Bold: `${audience.toUpperCase()}, meet your next favorite.`
  }
  return [product, intro[tone], points.map(point => '• ' + point).join('\n')].join('\n\n')
}
