import test from 'node:test'
import assert from 'node:assert/strict'
import { isScheduledLead, isPipelineLead } from '../src/modules/leads/workflow.js'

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
