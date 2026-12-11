import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSaleAmount, percentChange, previousPeriod, reportPreset, topReasons } from '../src/modules/reports/reportMath.js'

test('sale amounts in crore, lac and plain numbers', () => {
  assert.equal(parseSaleAmount('2 Cr'), 20000000)
  assert.equal(parseSaleAmount('1.5cr'), 15000000)
  assert.equal(parseSaleAmount('80 Lac'), 8000000)
  assert.equal(parseSaleAmount('PKR 5,000,000'), 5000000)
  assert.equal(parseSaleAmount(''), 0)
})

test('presets and the previous period of the same length', () => {
  const today = new Date(2026, 11, 10)
  assert.deepEqual(reportPreset('thisMonth', today), { from: '2026-12-01', to: '2026-12-10' })
  assert.deepEqual(reportPreset('lastMonth', today), { from: '2026-11-01', to: '2026-11-30' })
  assert.deepEqual(reportPreset('last7', today), { from: '2026-12-04', to: '2026-12-10' })
  assert.deepEqual(previousPeriod('2026-12-01', '2026-12-10'), { from: '2026-11-21', to: '2026-11-30', days: 10 })
  assert.equal(previousPeriod('', '2026-12-10'), null)
})

test('percent change handles an empty previous period', () => {
  assert.equal(percentChange(15, 10), 50)
  assert.equal(percentChange(5, 10), -50)
  assert.equal(percentChange(4, 0), null)
  assert.equal(percentChange(0, 0), 0)
})

test('top reasons group the same text', () => {
  assert.deepEqual(topReasons(['Budget does not match', 'budget does not match.', ' Bought elsewhere ', '', null]), [
    { label: 'Budget does not match', count: 2 },
    { label: 'Bought elsewhere', count: 1 },
  ])
})
