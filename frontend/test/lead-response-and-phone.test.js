import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveLeadPhone } from '../src/modules/leads/workflow.js'
import {
  buildAssistantResponseAndWork,
  evaluateLeadResponse,
  formatResponseDuration,
} from '../src/modules/reports/leadResponseMetrics.js'

test('resolveLeadPhone recovers missing lead phone from customFields', () => {
  assert.equal(resolveLeadPhone({ phone: '+92 300 1234567' }), '+92 300 1234567')
  assert.equal(
    resolveLeadPhone({ phone: '', customFields: { whatsapp_number: 'p:+92 300 9876543' } }),
    '+92 300 9876543',
  )
  assert.equal(
    resolveLeadPhone({ phone: '', customFields: { 'No Label field_1': '0321-4455667' } }),
    '0321-4455667',
  )
})

test('evaluateLeadResponse classifies fast, on-time, late, and waiting leads accurately', () => {
  const now = new Date('2026-11-11T12:00:00Z')

  const fastLead = evaluateLeadResponse({
    createdAt: '2026-11-11T10:00:00Z',
    status: 'Contacted',
    interactionHistory: [{ contactedAt: '2026-11-11T10:15:00Z', note: 'Called client', status: 'Contacted' }],
  }, now)
  assert.equal(fastLead.category, 'fast')
  assert.equal(fastLead.speedLabel, 'Fast (Jaldi)')
  assert.equal(fastLead.responseMinutes, 15)

  const onTimeLead = evaluateLeadResponse({
    createdAt: '2026-11-11T09:00:00Z',
    status: 'Follow-up',
    followUpAt: '2026-11-12T09:00:00Z',
    interactionHistory: [{ contactedAt: '2026-11-11T10:00:00Z', note: 'Scheduled visit', status: 'Follow-up' }],
  }, now)
  assert.equal(onTimeLead.category, 'on_time')
  assert.equal(onTimeLead.speedLabel, 'On Time')
  assert.equal(onTimeLead.responseMinutes, 60)

  const lateLead = evaluateLeadResponse({
    createdAt: '2026-11-11T06:00:00Z',
    status: 'Contacted',
    interactionHistory: [{ contactedAt: '2026-11-11T10:00:00Z', note: 'Late call', status: 'Contacted' }],
  }, now)
  assert.equal(lateLead.category, 'late')
  assert.equal(lateLead.speedLabel, 'Late')
  assert.equal(lateLead.responseMinutes, 240)

  const untouchedLate = evaluateLeadResponse({
    createdAt: '2026-11-11T08:00:00Z',
    status: 'New',
    interactionHistory: [],
  }, now)
  assert.equal(untouchedLate.category, 'unresponded_late')
  assert.equal(untouchedLate.hasResponded, false)
  assert.equal(untouchedLate.speedLabel, 'No Response (Late)')
})

test('buildAssistantResponseAndWork aggregates user response speed and lead work summary', () => {
  const now = new Date('2026-11-11T12:00:00Z')
  const assistant = { id: 'u1', name: 'Ali Khan', username: 'alikhan' }
  const leads = [
    {
      id: 'l1',
      assignedTo: 'u1',
      createdAt: '2026-11-11T10:00:00Z',
      status: 'Contacted',
      interactionHistory: [{ contactedAt: '2026-11-11T10:10:00Z', updatedById: 'u1', note: 'Spoke to buyer' }],
    },
    {
      id: 'l2',
      assignedTo: 'u1',
      createdAt: '2026-11-11T10:00:00Z',
      status: 'Sale Closed',
      interactionHistory: [{ contactedAt: '2026-11-11T10:20:00Z', updatedById: 'u1', note: 'Booked villa' }],
    },
  ]
  const report = buildAssistantResponseAndWork(assistant, leads, ['New', 'Contacted', 'Sale Closed'], now)
  assert.equal(report.total, 2)
  assert.equal(report.responded, 2)
  assert.equal(report.fast, 2)
  assert.equal(report.avgResponseMinutes, 15)
  assert.equal(report.responseVerdict.label, 'Fast (Jaldi)')
  assert.equal(report.workVerdict.label, 'Excellent Work')
  assert.ok(formatResponseDuration(15).includes('15'))
})
