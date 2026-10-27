import test from 'node:test'
import assert from 'node:assert/strict'
import { isScheduledLead, isPipelineLead, isLeadActivity, filterLeadActivity, canCloseSale, leadQueueLabel } from '../src/modules/leads/workflow.js'

test('legacy Lost, Closed and Sale Closed records never enter follow-ups or pipeline', () => {
  for (const status of ['Lost', 'Closed', 'Sale Closed']) {
    assert.equal(isScheduledLead({ status, followUpAt: '2025-01-01' }), false)
    assert.equal(isPipelineLead({ status }), false)
  }
})
test('call retries go to follow-ups, while contacted leads without dates go to pipeline', () => {
  for (const status of ['No Answer', 'Call Disconnected']) {
    const lead = { status, followUpAt: '2030-01-01' }
    assert.equal(isScheduledLead(lead), true)
    assert.equal(isPipelineLead(lead), false)
    assert.equal(isScheduledLead({ ...lead, archivedAt: '2026-01-01' }), false)
  }
  assert.equal(isPipelineLead({ status: 'Contacted' }), true)
  assert.equal(isPipelineLead({ status: 'New' }), false)
  assert.equal(isScheduledLead({ status: 'Contacted', followUpAt: 'invalid' }), false)
})

test('lead activity includes worked and finished leads while excluding untouched and archived inquiries', () => {
  assert.equal(isLeadActivity({ status: 'New', assignedTo: 'a', updatedAt: '2030-01-01' }), false)
  assert.equal(isLeadActivity({ status: 'New', interactionHistory: [{ note: 'Called' }] }), true)
  assert.equal(isLeadActivity({ status: 'New', followUpAt: '2030-01-01' }), true)
  for (const status of ['Contacted', 'No Answer', 'Call Disconnected', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost', 'Closed']) {
    assert.equal(isLeadActivity({ status }), true)
    assert.equal(isLeadActivity({ status, archivedAt: '2026-01-01' }), false)
  }
})

test('activity filters combine status, assistant and search and keep newest updates first', () => {
  const leads = [
    { id: 'new', status: 'New', name: 'Ali', assignedTo: 'a' },
    { id: 'retry', status: 'No Answer', name: 'Ali Khan', phone: '0300 123-4567', assignedTo: 'a', followUpAt: '2030-01-01', updatedAt: '2026-01-02' },
    { id: 'disconnected', status: 'Call Disconnected', name: 'Sara', assignedTo: 'b', updatedAt: '2026-01-03' },
    { id: 'lost', status: 'Lost', name: 'Ali', assignedTo: 'a', updatedAt: '2026-01-04' },
    { id: 'closed', status: 'Closed', name: 'Ali', assignedTo: null, updatedAt: '2026-01-01' },
    { id: 'archived', status: 'Lost', name: 'Ali', assignedTo: 'a', archivedAt: '2026-01-01' },
  ]
  const ids = (filters) => filterLeadActivity(leads, filters).map((lead) => lead.id)
  assert.deepEqual(ids(), ['lost', 'disconnected', 'retry', 'closed'])
  assert.deepEqual(ids({ status: 'No Answer', assistant: 'a', query: ' ALI ' }), ['retry'])
  assert.deepEqual(ids({ query: '03001234567' }), ['retry'])
  assert.deepEqual(ids({ query: '0300-123-4567' }), ['retry'])
  assert.deepEqual(ids({ status: 'Lost / Closed' }), ['lost', 'closed'])
  assert.deepEqual(ids({ status: 'Lost / Closed', assistant: 'unassigned' }), ['closed'])
  assert.deepEqual(ids({ status: 'Call Disconnected', assistant: 'a' }), [])
  assert.equal(leads[0].id, 'new', 'filtering must not reorder the source list')
})

test('Already in Contact stays in activity with optional follow-up and no Close Sale', () => {
  for (const followUpAt of [null, '2030-01-01']) {
    const lead = { status: 'Already in Contact', followUpAt }
    assert.equal(isScheduledLead(lead), Boolean(followUpAt))
    assert.equal(isPipelineLead(lead), !followUpAt)
    assert.equal(canCloseSale(lead), false)
    assert.equal(filterLeadActivity([lead], { status: 'Already in Contact' }).length, 1)
    assert.equal(filterLeadActivity([lead], { status: 'Lost / Closed' }).length, 0)
  }
})

test('positive lead stages offer Close Sale in either a scheduled or unscheduled view', () => {
  for (const status of ['Contacted', 'Follow-up', 'Qualified', 'Negotiation']) {
    assert.equal(canCloseSale({ status }), true)
    assert.equal(canCloseSale({ status, followUpAt: '2030-01-01' }), true)
    assert.equal(canCloseSale({ status, archivedAt: '2026-01-01' }), false)
  }
  for (const status of ['New', 'No Answer', 'Call Disconnected', 'Lost', 'Closed', 'Sale Closed']) assert.equal(canCloseSale({ status }), false)
  const sold = { status: 'Sale Closed', followUpAt: '2030-01-01' }
  assert.equal(isScheduledLead(sold), false)
  assert.equal(filterLeadActivity([sold], { status: 'Sale Closed' }).length, 1)
})

 test('task updates count as activity without claiming customer contact', () => {
  assert.equal(isLeadActivity({ status: 'New', taskUpdatedAt: '2026-10-26T10:00:00Z' }), true)
})

test('performance badges match assistant queues even for legacy New scheduled leads', () => {
  assert.equal(leadQueueLabel({ status: 'New', followUpAt: '2030-01-01' }), 'New')
  assert.equal(leadQueueLabel({ status: 'Contacted', followUpAt: '2030-01-01' }), 'Follow-ups')
  assert.equal(leadQueueLabel({ status: 'New' }), 'New')
  assert.equal(leadQueueLabel({ status: 'Contacted' }), 'Pipeline')
  assert.equal(leadQueueLabel({ status: 'Closed', followUpAt: '2030-01-01' }), 'Lost / Closed')
  assert.equal(leadQueueLabel({ status: 'Sale Closed' }), 'Sales closed')
})
