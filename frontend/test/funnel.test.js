import test from 'node:test'
import assert from 'node:assert/strict'
import { formatPkr, priceBreakdown, readAdParams } from '../src/modules/funnel/adTracking.js'
import { findProjectFunnel } from '../src/modules/funnel/projectFunnels.js'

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
  assert.equal(findProjectFunnel({ name: 'SBD Villas', slug: 'sbd-villas' }).key, 'sbd-villas')
})

test('qualifying answers turn into Hot / Warm / Cold priority', async () => {
  const { scoreLead, optionsFor } = await import('../src/modules/funnel/leadScore.js')
  assert.equal(scoreLead({ budgetIndex: 2, timelineIndex: 0 }), 'Hot')
  assert.equal(scoreLead({ budgetIndex: 1, timelineIndex: 1 }), 'Hot')
  assert.equal(scoreLead({ budgetIndex: 0, timelineIndex: 0 }), 'Warm')
  assert.equal(scoreLead({ budgetIndex: 3, timelineIndex: 2 }), 'Warm')
  assert.equal(scoreLead({ budgetIndex: 3, timelineIndex: 3 }), 'Cold')
  assert.equal(scoreLead({ budgetIndex: 0, timelineIndex: 0, belowPrice: true }), 'Cold', 'a budget under the cheapest unit cannot buy')
  const { default: funnel } = await import('../src/modules/funnel/sbdCommercialAvenue.js')
  assert.equal(optionsFor(funnel.questions.budget, 'Commercial Shop')[0].value, 'Under 6.5 Crore')
  assert.equal(optionsFor(funnel.questions.budget, 'Apartment')[0].value, 'Under 2 Crore')
  assert.equal(optionsFor(funnel.questions.budget, 'Furnished Apartment')[0].value, 'Under 2.5 Crore')
  assert.equal(optionsFor(funnel.questions.purpose, 'Furnished Apartment')[0], 'To live in')
})

test('phone numbers are cleaned so the team can call them; bad numbers are rejected', async () => {
  const { normalizePhone } = await import('../src/modules/funnel/leadScore.js')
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
  for (const fake of ['+00000000', '+0000000000', '00000000000', '03000000000', '0300 0000000', '03111111111', '+1 111 1111111', '0312 3456789', '+92 300 0000000']) {
    assert.equal(normalizePhone(fake), null, fake)
  }
})

test('booking amount follows the chosen budget band', async () => {
  const { bookingRange, parseBudgetBand } = await import('../src/modules/funnel/leadScore.js')
  assert.deepEqual(parseBudgetBand('2 – 3 Crore'), [20000000, 30000000])
  assert.deepEqual(parseBudgetBand('Up to 2 Crore'), [0, 20000000])
  assert.deepEqual(parseBudgetBand('11 Crore +'), [110000000, null])
  assert.equal(bookingRange('2 – 3 Crore'), '60 Lac – 90 Lac')
  assert.equal(bookingRange('Up to 6 Crore'), 'up to 1.8 Crore')
  assert.equal(bookingRange('4 Crore +'), '1.2 Crore+')
})

test('written-in answers are recognised and never score as Hot', async () => {
  const { isCustomAnswer, scoreLead } = await import('../src/modules/funnel/leadScore.js')
  const budget = { byInterest: { default: ['Up to 2 Crore', '2 – 3 Crore'] } }
  assert.equal(isCustomAnswer(budget, 'Apartment', '2 – 3 Crore'), false)
  assert.equal(isCustomAnswer(budget, 'Apartment', '1.5 Crore on instalments'), true)
  assert.equal(isCustomAnswer(budget, 'Apartment', ''), false)
  assert.equal(scoreLead({ budgetIndex: 3, timelineIndex: -1 }), 'Warm')
  assert.equal(scoreLead({ budgetIndex: -1, timelineIndex: 0 }), 'Warm')
})

test('Meta receives the lead grade as Lead value and a HotLead/WarmLead/ColdLead event', async () => {
  const { trackQualifiedLead } = await import('../src/modules/funnel/adTracking.js')
  const calls = []
  globalThis.window = { fbq: (...args) => calls.push(args) }
  trackQualifiedLead({ funnelName: 'SBD', unitType: 'Apartment', quality: 'Hot' })
  delete globalThis.window
  assert.deepEqual(calls.map((call) => call.slice(0, 2)), [['track', 'Lead'], ['trackCustom', 'HotLead']])
  assert.equal(calls[0][2].value, 100)
  assert.equal(calls[0][2].lead_quality, 'Hot')
  calls.length = 0
  globalThis.window = { fbq: (...args) => calls.push(args) }
  trackQualifiedLead({ funnelName: 'SBD', unitType: 'Apartment', quality: 'Cold' })
  delete globalThis.window
  assert.deepEqual(calls.map((call) => call.slice(0, 2)), [['trackCustom', 'ColdLead']], 'Cold leads are not reported as a Lead')
})

test('funnel names drop emoji and refuse junk; mobiles need a real network prefix', async () => {
  const { cleanName, normalizePhone, displayPhone } = await import('../src/modules/funnel/leadScore.js')
  assert.equal(cleanName('Ali Raza 😎🔥'), 'Ali Raza')
  assert.equal(cleanName('یوسف ❤️'), 'یوسف')
  for (const junk of ['😀😀', 'test', 'abc', 'a', 'aaaa', '12345']) assert.equal(cleanName(junk), null, junk)
  assert.equal(normalizePhone('0389 1234567'), null)
  assert.equal(normalizePhone('+92 389 1234567'), null)
  assert.equal(normalizePhone('0355 1234567'), '03551234567')
  assert.equal(normalizePhone('+90 336 3964565'), null, 'Pakistani number with the Turkish code')
  assert.equal(normalizePhone('+91 300 1234567'), null)
  assert.equal(normalizePhone('+39 338 1234567'), '+393381234567', 'Italian mobiles start with 3 and stay valid')
  assert.equal(displayPhone('03001234567'), '0300 1234567')
})

test('unit totals follow the payment plan rates and floor-plan areas', async () => {
  const { unitTotals, bookingRange } = await import('../src/modules/funnel/leadScore.js')
  const { default: funnel } = await import('../src/modules/funnel/sbdCommercialAvenue.js')
  const shop = unitTotals(funnel.units['Commercial Shop'])
  assert.deepEqual(shop.map((size) => size.total), [67040000, 101760000]) // 838 / 1,272 sq ft × 80,000 (mezzanine included)
  assert.deepEqual(unitTotals(funnel.units.Apartment).map((size) => size.total), [20980000, 36000000])
  assert.deepEqual(unitTotals(funnel.units['Furnished Apartment']).map((size) => size.total), [26225000, 45000000])
  // Each unit falls into the budget band whose hint describes it.
  const inBand = (label, amount) => { const [, high] = label.match(/(\d+(?:\.\d+)?) – (\d+(?:\.\d+)?)/).slice(1).map((n) => Number(n) * 1e7); const low = Number(label.match(/\d+(?:\.\d+)?/)[0]) * 1e7; return amount >= low && amount <= high }
  assert.ok(inBand('6.5 – 9 Crore', shop[0].total))
  assert.ok(inBand('9 – 11 Crore', shop[1].total))
  assert.equal(bookingRange('Under 6.5 Crore'), 'up to 1.95 Crore')
})

test('"Ready to move" is a timeline choice and never the Cold one', async () => {
  const { scoreLead } = await import('../src/modules/funnel/leadScore.js')
  const { default: funnel } = await import('../src/modules/funnel/sbdCommercialAvenue.js')
  const options = funnel.questions.timeline.options
  assert.ok(options.includes('Ready to move unit'))
  assert.equal(options.at(-1), 'Just exploring')
  assert.equal(scoreLead({ budgetIndex: 2, timelineIndex: options.indexOf('Ready to move unit'), timelineCount: options.length }), 'Warm')
  assert.equal(scoreLead({ budgetIndex: 2, timelineIndex: options.indexOf('Just exploring'), timelineCount: options.length }), 'Cold')
})

test('SBD funnel offers no instalment payment option', async () => {
  const { default: funnel } = await import('../src/modules/funnel/sbdCommercialAvenue.js')
  assert.equal(funnel.instalmentsAvailable, false)
  assert.deepEqual(funnel.questions.payment.options.map((option) => option.value), ['30% now, 70% at possession', 'Full payment at once'])
})

test('SBD Villas funnel is matched by name or link, never to other villa projects', () => {
  assert.equal(findProjectFunnel({ slug: 'sbd-villas' }).key, 'sbd-villas')
  assert.equal(findProjectFunnel({ name: 'SBD Villas', slug: 'sbd-villas-2' }).key, 'sbd-villas')
  assert.equal(findProjectFunnel({ name: 'SBD Villa', slug: 'x' }).key, 'sbd-villas')
  for (const [name, slug] of [['Serene Villas', 'serene-villas'], ['ATC Villas', 'atc-villas'], ['Rumanza View Villas', 'rumanza-view-villas']]) {
    assert.equal(findProjectFunnel({ name, slug }), null, name)
  }
  assert.equal(findProjectFunnel({ name: 'SBD Commercial Avenue', slug: 'sbd-commercial-avenue' }).key, 'sbd-commercial-avenue')
})

test('SBD Villas prices match the official payment plan: 25% down, 36 months, +10% corner', async () => {
  const { villas, villaPlan, crore, lacOrCrore, pkrExact } = await import('../src/modules/funnel/sbdVillas.js')
  const plan = Object.fromEntries(villas.map((villa) => [villa.short, villa.plan]))
  assert.deepEqual([plan['6 Marla'].down, Math.round(plan['6 Marla'].monthly)], [6000000, 500000])
  assert.deepEqual([plan['9 Marla'].down, Math.round(plan['9 Marla'].monthly)], [10000000, 833333])
  assert.deepEqual([plan['12 Marla'].down, Math.round(plan['12 Marla'].monthly)], [11250000, 937500])
  assert.equal(Math.round(villaPlan(40000000, { corner: true }).total), 44000000)
  assert.deepEqual(villas.map((villa) => crore(villa.price)), ['2.40 Crore', '4.00 Crore', '4.50 Crore'])
  assert.deepEqual(villas.map((villa) => lacOrCrore(villa.plan.down)), ['60 Lac', '1 Crore', '1.125 Crore'])
  assert.equal(pkrExact(833333.33), 'PKR 833,333')
  assert.deepEqual(villas.map((villa) => villa.coveredSqft), [2448, 3399, 4029])
  assert.equal(villas.reduce((sum, villa) => sum + villa.count, 0), 305)
})

test('SBD Villas quiz: lowest "can arrange" answer is never Hot, "Just exploring" is Cold', async () => {
  const { scoreLead, optionsFor, optionValue } = await import('../src/modules/funnel/leadScore.js')
  const { default: funnel } = await import('../src/modules/funnel/sbdVillas.js')
  assert.deepEqual(funnel.steps, ['interest', 'purpose', 'payment', 'budget', 'timeline', 'contact'])
  const budget = optionsFor(funnel.questions.budget, '9 Marla Villa').map(optionValue)
  assert.equal(budget[0], 'Less than 1 Crore')
  assert.equal(budget[1], '1 Crore (down payment ready)')
  const timeline = funnel.questions.timeline.options
  assert.equal(timeline.at(-1), 'Just exploring')
  const count = timeline.length
  assert.equal(scoreLead({ budgetIndex: 0, timelineIndex: 0, timelineCount: count }), 'Warm')
  assert.equal(scoreLead({ budgetIndex: 1, timelineIndex: 0, timelineCount: count }), 'Hot')
  assert.equal(scoreLead({ budgetIndex: 3, timelineIndex: count - 1, timelineCount: count }), 'Cold')
  // The plan on the last step shows the villa's own figures.
  const rows = Object.fromEntries(funnel.planRows({ interest: '6 Marla Villa', payment: '25% down + 36 monthly instalments', budget: budget[1] }).filter(Boolean))
  assert.equal(rows['Down payment (25%)'], 'PKR 60 Lac')
  assert.equal(rows['Monthly instalment'], 'PKR 500,000 × 36')
  assert.equal(rows['Corner / park facing'], 'PKR 2.64 Crore (+10%)')
})

test('both SBD funnels report to the SBD Meta Pixel', async () => {
  const { default: villas } = await import('../src/modules/funnel/sbdVillas.js')
  const { default: avenue } = await import('../src/modules/funnel/sbdCommercialAvenue.js')
  assert.equal(villas.metaPixelId, '1316393257338082')
  assert.equal(avenue.metaPixelId, '1316393257338082')
})

test('SBD Villas: full payment at once gets 10% discount; Commercial Avenue has none', async () => {
  const { villas, villaPlan, crore } = await import('../src/modules/funnel/sbdVillas.js')
  const { default: funnel } = await import('../src/modules/funnel/sbdVillas.js')
  const { default: avenue } = await import('../src/modules/funnel/sbdCommercialAvenue.js')
  assert.deepEqual(villas.map((villa) => crore(villa.plan.fullPayment)), ['2.16 Crore', '3.60 Crore', '4.05 Crore'])
  assert.equal(Math.round(villaPlan(40000000, { corner: true }).fullPayment), 39600000)
  const rows = Object.fromEntries(funnel.planRows({ interest: '9 Marla Villa', payment: 'Full payment at once', budget: 'x' }).filter(Boolean))
  assert.equal(rows['Full payment (10% discount)'], 'PKR 3.60 Crore')
  assert.equal(rows['You save'], 'PKR 40 Lac')
  assert.equal(avenue.fullPaymentDiscountPercent, undefined)
})

test('SBD Commercial shops are full payment only; apartments keep 30% / 70%', async () => {
  const { default: avenue } = await import('../src/modules/funnel/sbdCommercialAvenue.js')
  assert.equal(avenue.units['Commercial Shop'].fullPaymentOnly, true)
  assert.equal(avenue.rates.find((rate) => rate.key === 'commercial').fullPaymentOnly, true)
  assert.ok(!avenue.units.Apartment.fullPaymentOnly)
  assert.ok(!avenue.units['Furnished Apartment'].fullPaymentOnly)
  assert.equal(avenue.downPaymentPercent, 30)
  assert.ok(!/30%/.test(avenue.questions.budget.subtitleByInterest['Commercial Shop']))
  assert.ok(!/30%/.test(avenue.purposeInsights['Run my own business']))
})

test('visitors who cannot buy are stopped before giving their number', async () => {
  const { notQualifiedReason } = await import('../src/modules/funnel/leadScore.js')
  const { default: commercial } = await import('../src/modules/funnel/sbdCommercialAvenue.js')
  assert.equal(notQualifiedReason(commercial, { interest: 'Commercial Shop', budget: 'Under 6.5 Crore' }), 'budget')
  assert.equal(notQualifiedReason(commercial, { interest: 'Commercial Shop', budget: '9 – 11 Crore', timeline: 'Just exploring' }), 'exploring')
  assert.equal(notQualifiedReason(commercial, { interest: 'Commercial Shop', budget: '9 – 11 Crore', timeline: 'This month' }), null)
  assert.equal(commercial.cheaperOption.interest, 'Apartment')
})

test('typed profession and city need real words, so taps by mistake or children cannot pass', async () => {
  const { cleanAnswer } = await import('../src/modules/funnel/leadScore.js')
  assert.equal(cleanAnswer('Business owner 💼'), 'Business owner')
  assert.equal(cleanAnswer('Multan'), 'Multan')
  assert.equal(cleanAnswer('ملتان'), 'ملتان')
  for (const junk of ['', 'ab', '😀', 'aaaa', 'abc', 'kuch nahi', 'no', '1234', 'city']) assert.equal(cleanAnswer(junk), null, junk)
})
