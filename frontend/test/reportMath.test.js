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

test('similar lost reasons are grouped together', async () => {
  const { groupLostReasons, lostReasonCategory } = await import('../src/modules/reports/reportMath.js')
  assert.equal(lostReasonCategory('Client said budget is too low for this shop'), 'Budget / price too high')
  assert.equal(lostReasonCategory('Unho ne kisi aur society mein plot le liya'), 'Bought somewhere else')
  assert.equal(lostReasonCategory('Phone is switched off for two weeks now'), 'Not responding')
  assert.equal(lostReasonCategory('Wants to buy after Eid, abhi nahi'), 'Buying later / not now')
  assert.equal(lostReasonCategory('Something unusual happened'), 'Other reasons')
  const groups = groupLostReasons(['Price is very high for him right now', 'Rate zyada hai unke liye', 'Bought a shop in another project', 'Something unusual happened'])
  assert.deepEqual(groups.map((group) => [group.label, group.count, group.share]), [['Budget / price too high', 2, 50], ['Bought somewhere else', 1, 25], ['Other reasons', 1, 25]])
  assert.equal(groups[0].examples.length, 2)
})

test('lost reasons about dead or fake numbers are grouped as wrong number', async () => {
  const { lostReasonCategory } = await import('../src/modules/reports/reportMath.js')
  assert.equal(lostReasonCategory('NOT VALID NUMBER , NOT FOUND ON WHATSAPP'), 'Wrong number / fake lead')
  assert.equal(lostReasonCategory('number powered off and its not registered on whats aap'), 'Wrong number / fake lead')
  assert.equal(lostReasonCategory('number powered off since 3 days'), 'Not responding')
  assert.equal(lostReasonCategory('called the client multiple times , not responding to call or messages'), 'Not responding')
  assert.equal(lostReasonCategory('spoke to the client he is not interested'), 'Not interested')
})
