import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDailyLeadSummary, crmDateKey, matchesLeadSummary, recordDailyLeadVisit, collectLeadArrivals } from '../src/modules/dashboard/dailyLeadSummary.js'

test('first visit counts today in the CRM timezone, regardless of lead status or source', () => {
  const summary = buildDailyLeadSummary([
    { createdAt: '2026-09-06T18:59:59Z', status: 'New' },
    { createdAt: '2026-09-06T19:00:00Z', status: 'Contacted', source: 'Meta Lead Ads' },
    { createdAt: '2026-09-07T03:00:00Z', status: 'Sale Closed', source: 'CRM Form' },
    { createdAt: '2026-09-07T05:00:00Z' },
    { createdAt: 'invalid' },
  ], { now: '2026-09-07T04:00:00Z', timezone: 'Asia/Karachi' })
  assert.equal(summary.count, 2)
  assert.equal(summary.day, '2026-09-07')
  assert.match(summary.title, /2 new leads today/)
  const url = new URL(summary.url, 'https://crm.example')
  assert.equal(url.searchParams.get('date'), '2026-09-07')
  assert.equal(url.searchParams.get('timezone'), 'Asia/Karachi')
})

test('returning admin gets overnight and missed-day leads since the last visit', () => {
  const summary = buildDailyLeadSummary([
    { createdAt: '2026-09-04T10:00:00Z' },
    { createdAt: '2026-09-04T10:00:01Z' },
    { createdAt: '2026-09-06T20:00:00Z' },
    { createdAt: '2026-09-07T04:00:00Z' },
    { createdAt: '2026-09-07T04:00:01Z' },
  ], { previousVisit: '2026-09-04T10:00:00Z', now: '2026-09-07T04:00:00Z' })
  assert.equal(summary.count, 3)
  assert.match(summary.title, /since your last visit/)
  const url = new URL(summary.url, 'https://crm.example')
  assert.equal(url.searchParams.get('receivedFrom'), '2026-09-04T10:00:00.000Z')
  assert.equal(url.searchParams.get('receivedTo'), '2026-09-07T04:00:00.000Z')
})

test('zero leads and corrupt visit or timezone values have safe fallbacks', () => {
  const summary = buildDailyLeadSummary([], { previousVisit: 'bad', now: '2026-09-07T04:00:00Z', timezone: 'bad' })
  assert.equal(summary.count, 0)
  assert.equal(summary.title, '0 new leads today')
  assert.equal(crmDateKey('2026-09-06T19:00:00Z', 'bad'), '2026-09-07')
})

test('assistant summary includes older leads newly assigned while away', () => {
  const leads = [
    { id: 'known', createdAt: '2026-09-01T10:00:00Z' },
    { id: 'reassigned', createdAt: '2026-09-02T10:00:00Z' },
    { id: 'new', createdAt: '2026-09-07T03:00:00Z' },
  ]
  const summary = buildDailyLeadSummary(leads, { now: '2026-09-07T04:00:00Z', previousVisit: '2026-09-06T10:00:00Z', knownLeadIds: ['known'] })
  assert.equal(summary.count, 2)
  assert.deepEqual(leads.filter((lead) => matchesLeadSummary(lead, summary.range)).map((lead) => lead.id), ['reassigned', 'new'])
  assert.equal(matchesLeadSummary({ id: 'other', createdAt: '2026-09-07T03:30:00Z' }, summary.range), false)
})

test('summary destination matches its count and excludes later arrivals', () => {
  const leads = [{ id: 'a', createdAt: '2026-09-06T19:00:00Z' }, { id: 'b', createdAt: '2026-09-06T18:59:00Z' }]
  const summary = buildDailyLeadSummary(leads, { now: '2026-09-07T04:00:00Z', timezone: 'Asia/Karachi' })
  assert.equal(leads.filter((lead) => matchesLeadSummary(lead, summary.range)).length, summary.count)
  assert.equal(matchesLeadSummary({ createdAt: '2026-09-07T05:00:00Z' }, summary.range), false)
})

for (const role of ['admin', 'assistant']) {
  test(`${role}: the same six leads do not notify again after reload or login`, () => {
    const leads = Array.from({ length: 6 }, (_, i) => ({ id: `lead-${i}`, createdAt: '2026-09-07T03:00:00Z' }))
    const initial = recordDailyLeadVisit(leads, { now: '2026-09-07T04:00:00Z', role })
    assert.equal(initial.notification.count, 6)
    let saved = JSON.parse(JSON.stringify(initial.saved))
    for (const time of ['2026-09-07T04:00:10Z', '2026-09-07T05:00:00Z', '2026-09-07T10:00:00Z']) {
      const reloaded = recordDailyLeadVisit(leads, { saved, now: time, role })
      assert.equal(reloaded.notification, null)
      saved = JSON.parse(JSON.stringify(reloaded.saved))
    }
    const nextDay = recordDailyLeadVisit(leads, { saved, now: '2026-09-08T04:00:00Z', role })
    assert.equal(nextDay.notification, null, 'Old leads must not cause a new-day alert')
  })

  test(`${role}: next-day summary counts only new arrivals and is shown once`, () => {
    const original = [{ id: 'old', createdAt: '2026-09-07T03:00:00Z' }]
    const initial = recordDailyLeadVisit(original, { now: '2026-09-07T04:00:00Z', role })
    const leads = [...original, { id: 'overnight', createdAt: '2026-09-07T20:00:00Z' }]
    const nextDay = recordDailyLeadVisit(leads, { saved: initial.saved, now: '2026-09-08T04:00:00Z', role })
    assert.equal(nextDay.notification.count, 1)
    assert.equal(recordDailyLeadVisit(leads, { saved: nextDay.saved, now: '2026-09-08T04:00:10Z', role }).notification, null)
  })
}

test('existing saved summaries from before the fix are treated as already notified', () => {
  const summary = buildDailyLeadSummary([{ id: 'seen', createdAt: '2026-09-07T03:00:00Z' }], { now: '2026-09-07T04:00:00Z' })
  assert.equal(recordDailyLeadVisit([], { saved: { summary }, now: '2026-09-07T05:00:00Z', role: 'admin' }).notification, null)
})

test('reload alerts only for actual unseen leads, including same-day arrivals while away', () => {
  const leads = Array.from({ length: 6 }, (_, i) => ({ id: `lead-${i}`, createdAt: '2026-09-07T03:00:00Z' }))
  const baseline = collectLeadArrivals(leads)
  assert.equal(baseline.arrivals.length, 0, 'First fetch establishes a baseline')
  const reload = collectLeadArrivals(leads, { seenIds: JSON.parse(JSON.stringify(baseline.seenIds)) })
  assert.equal(reload.arrivals.length, 0)
  const actualNew = [...leads, { id: 'new-arrival', createdAt: '2026-09-07T10:00:00Z' }]
  const next = collectLeadArrivals(actualNew, { seenIds: reload.seenIds })
  assert.deepEqual(next.arrivals.map((lead) => lead.id), ['new-arrival'])
  const stale = collectLeadArrivals(leads, { seenIds: next.seenIds })
  assert.equal(collectLeadArrivals(actualNew, { seenIds: stale.seenIds }).arrivals.length, 0, 'An older poll must not make a seen lead new again')
})

test('existing last-visit data suppresses old leads when upgrading the tracker', () => {
  const result = collectLeadArrivals([{ id: 'old', createdAt: '2026-09-07T03:00:00Z' }, { id: 'new', createdAt: '2026-09-07T10:00:00Z' }], { previousVisit: '2026-09-07T04:00:00Z' })
  assert.deepEqual(result.arrivals.map((lead) => lead.id), ['new'])
})
