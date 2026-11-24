import test from 'node:test'
import assert from 'node:assert/strict'
import { buildLeadCsv, exportLeadLists, filterExportLeads, formatLeadExportDate, leadDatePreset, matchesLeadSearch } from '../src/modules/leads/leadExport.js'

test('date range includes the full CRM calendar day and combines with project', () => {
  const leads = [
    { id: 'before', createdAt: '2026-09-20T18:59:59Z', projectId: 'p' },
    { id: 'start', createdAt: '2026-09-20T19:00:00Z', projectId: 'p' },
    { id: 'end', createdAt: '2026-09-21T18:59:59Z', projectId: 'p' },
    { id: 'after', createdAt: '2026-09-21T19:00:00Z', projectId: 'p' },
    { id: 'other', createdAt: '2026-09-21T10:00:00Z', projectId: 'q' },
    { id: 'invalid', createdAt: 'invalid', projectId: 'p' },
  ]
  assert.deepEqual(filterExportLeads(leads, { from: '2026-09-21', to: '2026-09-21', project: 'p' }, 'Asia/Karachi').map((lead) => lead.id), ['start', 'end'])
  assert.deepEqual(filterExportLeads(leads, { from: '2026-09-22', to: '2026-09-21' }), [])
  assert.equal(filterExportLeads(leads, {}).length, leads.length)
  assert.equal(filterExportLeads(leads, { from: '2026-09-22' }, 'Asia/Karachi').length, 1)
})

test('quick ranges handle local midnight, month and year boundaries', () => {
  const now = new Date('2025-12-31T20:00:00Z')
  assert.deepEqual(leadDatePreset('today', 'Asia/Karachi', now), { from: '2026-01-01', to: '2026-01-01' })
  assert.deepEqual(leadDatePreset('yesterday', 'Asia/Karachi', now), { from: '2025-12-31', to: '2025-12-31' })
  assert.deepEqual(leadDatePreset('week', 'Asia/Karachi', now), { from: '2025-12-26', to: '2026-01-01' })
  assert.deepEqual(leadDatePreset('month', 'Asia/Karachi', now), { from: '2026-01-01', to: '2026-01-01' })
  assert.equal(formatLeadExportDate(now, 'Asia/Karachi'), '2026-01-01 01:00:00')
  assert.equal(formatLeadExportDate(null), '')
})

test('every tab exports only its visible leads after date filtering', () => {
  const leads = [
    { id: 'new', status: 'New' },
    { id: 'follow', status: 'Follow-up', followUpAt: '2026-09-25T10:00:00Z' },
    { id: 'pipeline', status: 'Contacted' },
    { id: 'sale', status: 'Sale Closed' },
    { id: 'lost', status: 'Lost' },
    { id: 'closed', status: 'Closed' },
  ].map((lead) => ({ ...lead, createdAt: '2026-09-21T10:00:00Z' }))
  const filtered = filterExportLeads([...leads, { id: 'old', status: 'New', createdAt: '2026-09-01T00:00:00Z' }], { from: '2026-09-21', to: '2026-09-21' }, 'Asia/Karachi')
  const lists = exportLeadLists(filtered)
  for (const [tab, expected] of Object.entries({ all: ['new', 'follow', 'pipeline', 'sale', 'lost', 'closed'], new: ['new'], followUps: ['follow'], pipeline: ['pipeline'], sales: ['sale'], lost: ['lost', 'closed'] })) {
    assert.deepEqual(lists[tab].map((lead) => lead.id), expected)
    const csv = buildLeadCsv(lists[tab], 'Asia/Karachi')
    assert.equal(csv.split('\r\n').length, expected.length + 2)
    assert.ok(!csv.includes('"old"'))
  }
})

test('CSV preserves Unicode, quotes and multiline notes and neutralizes formulas', () => {
  const csv = buildLeadCsv([{ name: 'Ali, "خان"', phone: '+923001234567', email: '=1+1', message: 'Line one\nLine two', lastContactNote: '  @SUM(A1)', rating: 0 }], 'Asia/Karachi')
  assert.ok(csv.startsWith('\uFEFF"Lead ID"'))
  assert.ok(csv.includes('"Ali, ""خان"""'))
  assert.ok(csv.includes('"\'+923001234567"'))
  assert.ok(csv.includes('"\'=1+1"'))
  assert.ok(csv.includes('"\'  @SUM(A1)"'))
  assert.ok(csv.includes('"Line one\nLine two"'))
  assert.ok(csv.includes('"0"'))
  assert.ok(!csv.includes('undefined'))
})

test('matchesLeadSearch finds leads by client name and flexible phone formats (03xx, +92, partial digits)', () => {
  const metaLead = { id: 'm1', name: 'Muhammad Ali Khan', phone: '+92 (300) 123-4567', projectName: 'SBD Villas', createdAt: '2026-09-21T10:00:00Z' }
  const localLead = { id: 'l1', name: 'Sara Ahmed', phone: '0321-9876543', email: 'sara@example.com', projectName: 'Grand Heights', createdAt: '2026-09-21T10:00:00Z' }

  assert.equal(matchesLeadSearch(metaLead, 'ali khan'), true)
  assert.equal(matchesLeadSearch(metaLead, '03001234567'), true)
  assert.equal(matchesLeadSearch(metaLead, '0300 123 4567'), true)
  assert.equal(matchesLeadSearch(metaLead, '+923001234567'), true)
  assert.equal(matchesLeadSearch(metaLead, '1234567'), true)
  assert.equal(matchesLeadSearch(metaLead, '03219876543'), false)

  assert.equal(matchesLeadSearch(localLead, '+92 321 9876543'), true)
  assert.equal(matchesLeadSearch(localLead, '03219876543'), true)
  assert.equal(matchesLeadSearch(localLead, '۰۳۲۱۹۸۷۶۵۴۳'), true)
  assert.equal(matchesLeadSearch(localLead, 'Sara'), true)

  const filtered = filterExportLeads([metaLead, localLead], { query: '03001234567' }, 'Asia/Karachi')
  assert.deepEqual(filtered.map((lead) => lead.id), ['m1'])
})
