import test from 'node:test'
import assert from 'node:assert/strict'
import { clampPage, pageNumbers } from '../src/modules/leads/pageNumbers.js'

test('page buttons show first, last and a window around the current page', () => {
  assert.deepEqual(pageNumbers(11, 20), [1, '…', 9, 10, 11, 12, 13, '…', 20])
  assert.deepEqual(pageNumbers(1, 1), [1])
  assert.deepEqual(pageNumbers(1, 5), [1, 2, 3, 4, 5])
  assert.deepEqual(pageNumbers(4, 7), [1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(pageNumbers(1, 20), [1, 2, 3, '…', 20])
  assert.deepEqual(pageNumbers(20, 20), [1, '…', 18, 19, 20])
})

test('jump input is clamped to valid pages', () => {
  assert.equal(clampPage('7', 11), 7)
  assert.equal(clampPage('99', 11), 11)
  assert.equal(clampPage('0', 11), 1)
  assert.equal(clampPage('', 11), null)
})
