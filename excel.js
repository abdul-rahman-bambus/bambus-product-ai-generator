import write from 'write-excel-file/browser'
import { readSheet } from 'read-excel-file/browser'

export const columns = ['Product', 'Features', 'Audience']
export async function save(rows, name) {
  const data = rows.map((row) =>
    row.map((cell) => ({ type: String, value: String(cell ?? '') })),
  )
  await write(data).toFile(name + '.xlsx')
}
export async function load(file) {
  if (file.size > 1000000) throw Error('Choose a workbook under 1 MB.')
  const [header, ...rows] = await readSheet(file)
  if (
    !columns.every((name, i) => header?.[i]?.trim?.() === name) ||
    rows.length < 1 ||
    rows.length > 25
  )
    throw Error('Use the Excel template with 1–25 product rows.')
  return rows.map((row, i) => {
    const [product, features, audience] = columns.map((_, j) =>
      String(row[j] ?? '').trim(),
    )
    if (
      !product ||
      product.length > 100 ||
      features.length > 1200 ||
      audience.length > 120
    )
      throw Error('Check product name and field lengths on row ' + (i + 2))
    return { product, features, audience }
  })
}
