const test = require('node:test')
const assert = require('node:assert/strict')
const { checkAssistantUpdate, isReschedule, isWeakReason, lockSettings, staleLeadFilter } = require('../src/modules/leads/lead.discipline')

const now = new Date('2026-12-11T10:00:00Z')

test('assistant notes must say something real', () => {
  assert.match(checkAssistantUpdate({ status: 'Contacted', contactNote: 'ok', now }), /proper note/)
  assert.match(checkAssistantUpdate({ status: 'Contacted', contactNote: '.... ....', now }), /proper note/)
  assert.equal(checkAssistantUpdate({ status: 'Contacted', contactNote: 'Client wants a ground floor shop', now }), '')
  assert.equal(checkAssistantUpdate({ status: 'Sale Closed', contactNote: '', now }), '')
})

test('lost and closed need a real reason', () => {
  assert.ok(isWeakReason('not interested'))
  assert.ok(isWeakReason('nahi'))
  assert.ok(isWeakReason('aaaaaaaaaaaaaaaaaaaaaaaa'))
  assert.ok(!isWeakReason('Bought a shop in another project in DHA'))
  assert.match(checkAssistantUpdate({ status: 'Lost', contactNote: 'Not interested at all', now }), /real reason/)
  assert.equal(checkAssistantUpdate({ status: 'Lost', contactNote: 'Bought a shop in another project in DHA', now }), '')
  assert.match(checkAssistantUpdate({ status: 'Closed', contactNote: 'Talked to the client today', closeReason: 'no', now }), /real reason/)
})

test('follow-ups cannot be pushed more than 30 days ahead', () => {
  const far = new Date(+now + 31 * 86400000)
  assert.match(checkAssistantUpdate({ status: 'Follow-up', contactNote: 'Client is travelling abroad', followUpAt: far, now }), /30 days/)
  assert.equal(checkAssistantUpdate({ status: 'Follow-up', contactNote: 'Client is travelling abroad', followUpAt: far, existingFollowUpAt: far, now }), '')
  assert.equal(checkAssistantUpdate({ status: 'Follow-up', contactNote: 'Client is travelling abroad', followUpAt: new Date(+now + 5 * 86400000), now }), '')
})

test('reschedules are only later dates on an existing follow-up', () => {
  assert.ok(isReschedule(new Date('2026-12-12'), new Date('2026-12-15')))
  assert.ok(!isReschedule(new Date('2026-12-12'), new Date('2026-12-10')))
  assert.ok(!isReschedule(null, new Date('2026-12-15')))
})

test('stale filter ignores finished leads and future follow-ups', () => {
  const filter = staleLeadFilter({ assistantId: 'a1', days: 7, now })
  assert.deepEqual(filter.status.$nin, ['Sale Closed', 'Lost', 'Closed'])
  assert.deepEqual(filter.$and[0].$or[1], { followUpAt: { $lt: now } })
  assert.equal(+filter.$and[1].$or[1].lastContactAt.$lt, +now - 7 * 86400000)
})

test('lock settings default to on, 7 days', () => {
  assert.deepEqual(lockSettings(null), { enabled: true, days: 7 })
  assert.deepEqual(lockSettings({ staleLockEnabled: false, staleLockDays: 200 }), { enabled: false, days: 60 })
})
