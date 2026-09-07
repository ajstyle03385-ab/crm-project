import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDailyLeadSummary, crmDateKey, matchesLeadSummary } from '../src/modules/dashboard/dailyLeadSummary.js'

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
