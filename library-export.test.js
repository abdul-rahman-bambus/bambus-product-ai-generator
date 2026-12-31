import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSheets } from './library-export.js'

const draft = (name, columns = 'Title|Text|Features|Tags|Meta') => ({
  market: { name, columns },
  values: ['Lamp', 'Text', '', '', ''],
})
function item(id, drafts, images = []) {
  return {
    product: { id, inputs: { product: 'Lamp' }, drafts },
    photos: new Map(images.map((kind) => [kind, new Blob(['preview'])])),
  }
}
test('groups saved drafts and places each image on the matching product row', () => {
  const [one, two, general] = buildSheets([
    item(1, [draft('Amazon')]),
    item(2, [draft('Amazon'), draft('Etsy')], ['Studio', 'Reference']),
    item(3, [], ['Canva']),
  ])
  assert.equal(one.data.length, 3)
  assert.deepEqual(
    one.images.map((i) => i.anchor),
    [
      { row: 3, column: 7 },
      { row: 3, column: 8 },
    ],
  )
  assert.equal(two.data[1][0].value, '2')
  assert.equal(two.images[0].anchor.row, 2)
  assert.equal(general.sheet, 'General')
  assert.equal(general.data[1][1].value, 'Lamp')
  assert.equal(general.images.length, 1)
})
test('keeps different saved headers and sanitized sheet names distinct', () => {
  const sheets = buildSheets([
    item(1, [
      draft('A/B'),
      draft('A B'),
      draft('A B', 'Name|Body|Features|Tags|SEO'),
    ]),
  ])
  assert.deepEqual(
    sheets.map((s) => s.sheet),
    ['A B', 'A B 2', 'A B 3'],
  )
  assert.equal(sheets[2].data[0][1].value, 'Name')
})
