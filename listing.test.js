import test from 'node:test'
import assert from 'node:assert/strict'
import { listing } from './listing.js'

const product = {product:'Cup', audience:'campers', features:' Steel\n\n 300 ml ', tone:'Minimal'}
test('formats details and omits blank features', () => {
  assert.equal(listing(product), 'Cup\n\nDesigned for campers.\n\n• Steel\n• 300 ml')
})
test('each tone produces distinct copy', () => {
  const drafts = ['Minimal','Friendly','Bold'].map(tone => listing({...product,tone}))
  assert.equal(new Set(drafts).size, 3)
})
