import test from 'node:test'
import assert from 'node:assert/strict'
import { formatPkr, priceBreakdown, readAdParams } from '../src/modules/funnel/adTracking.js'
import { findProjectFunnel } from '../src/modules/funnel/sbdCommercialAvenue.js'

test('ad click IDs and UTMs are captured; a new click replaces the old one', () => {
  assert.deepEqual(readAdParams('?utm_source=facebook&utm_campaign=sbd&x=1&fbclid=abc'), { utm_source: 'facebook', utm_campaign: 'sbd', fbclid: 'abc' })
  assert.deepEqual(readAdParams('', { utm_source: 'facebook' }), { utm_source: 'facebook' })
  assert.deepEqual(readAdParams('?gclid=g1', { utm_source: 'facebook' }), { gclid: 'g1' })
})

test('price calculator follows 30% down / 70% possession and +10% corner', () => {
  const plain = priceBreakdown({ rate: 20000, size: 1048 })
  assert.equal(plain.total, 20960000)
  assert.equal(plain.down, 6288000)
  assert.equal(plain.atPossession, 14672000)
  assert.equal(Math.round(priceBreakdown({ rate: 20000, size: 1000, corner: true }).total), 22000000)
  assert.equal(formatPkr(20960000), 'PKR 2.1 Crore')
  assert.equal(formatPkr(6288000), 'PKR 62.9 Lac')
  assert.equal(formatPkr(64000000), 'PKR 6.4 Crore')
})

test('funnel is matched to the SBD Commercial Avenue project by name or slug only', () => {
  assert.ok(findProjectFunnel({ name: 'SBD Commercial Avenue', slug: 'x' }))
  assert.ok(findProjectFunnel({ name: 'Avenue', slug: 'sbd-commercial-avenue' }))
  assert.ok(findProjectFunnel({ name: 'SBD Commerical Avenue', slug: 'sbd-commerical-avenue' }))
  assert.equal(findProjectFunnel({ name: 'SBD Villas', slug: 'sbd-villas' }), null)
})

test('qualifying answers turn into Hot / Warm / Cold priority', async () => {
  const { scoreLead, optionsFor } = await import('../src/modules/funnel/leadScore.js')
  assert.equal(scoreLead({ budgetIndex: 2, timelineIndex: 0 }), 'Hot')
  assert.equal(scoreLead({ budgetIndex: 1, timelineIndex: 1 }), 'Hot')
  assert.equal(scoreLead({ budgetIndex: 0, timelineIndex: 0 }), 'Warm')
  assert.equal(scoreLead({ budgetIndex: 3, timelineIndex: 2 }), 'Warm')
  assert.equal(scoreLead({ budgetIndex: 3, timelineIndex: 3 }), 'Cold')
  const { default: funnel } = await import('../src/modules/funnel/sbdCommercialAvenue.js')
  assert.equal(optionsFor(funnel.questions.budget, 'Commercial Shop')[0], 'Up to 6 Crore')
  assert.equal(optionsFor(funnel.questions.budget, 'Apartment')[0], 'Up to 2 Crore')
  assert.equal(optionsFor(funnel.questions.purpose, 'Furnished Apartment')[0], 'To live in')
})

test('phone numbers are cleaned so the team can call them; bad numbers are rejected', async () => {
  const { normalizePhone, whatsappSummary } = await import('../src/modules/funnel/leadScore.js')
  assert.equal(normalizePhone('0300 1234567'), '03001234567')
  assert.equal(normalizePhone('+92 300 1234567'), '03001234567')
  assert.equal(normalizePhone('0092-300-1234567'), '03001234567')
  assert.equal(normalizePhone('3001234567'), '03001234567')
  assert.equal(normalizePhone('+44 7700 900123'), '+447700900123')
  assert.equal(normalizePhone('00971 50 123 4567'), '+971501234567')
  assert.equal(normalizePhone('061 4512345'), '0614512345')
  assert.equal(normalizePhone('0300 12345'), null)
  assert.equal(normalizePhone('12345'), null)
  assert.equal(normalizePhone('03001234567890'), null)
  assert.match(whatsappSummary({ funnelName: 'SBD', answers: { interest: 'Apartment', budget: '2 – 3 Crore' }, contact: { name: 'Ali' } }), /Looking for: Apartment\nBudget: 2 – 3 Crore\nName: Ali/)
})
