const test = require('node:test')
const assert = require('node:assert/strict')
const { reminderType, sendReminder } = require('../src/modules/notifications/followUp.email')
const Lead = require('../src/models/Lead.model')
const User = require('../src/models/User.model')
const Job = require('../src/models/ReminderEmail.model')
const email = require('../src/modules/auth/email.service')
const now = new Date('2026-10-01T10:00:00Z')
const lead = { _id: 'lead-1', assignedTo: 'agent-1', name: '<Client>', projectName: 'Villas', status: 'Follow-up', followUpAt: new Date(+now + 300000), followUpNote: '<script>test</script>' }

test('follow-up eligibility respects schedule, settings, completion and catch-up window', () => {
  assert.equal(reminderType(lead, {}, now), 'due')
  assert.equal(reminderType(lead, { notifyFollowUpDue: false }, now), null)
  for (const change of [{ status: 'Sale Closed' }, { status: 'Lost' }, { archivedAt: now }, { assignedTo: null }, { followUpAt: new Date(+now + 600000) }, { followUpAt: new Date(+now - 90000000) }]) assert.equal(reminderType({ ...lead, ...change }, {}, now), null)
  assert.equal(reminderType({ ...lead, followUpAt: new Date(+now - 7200000) }, {}, now), 'overdue')
  assert.equal(reminderType({ ...lead, followUpAt: new Date(+now - 7200000) }, { notifyOverdue: false }, now), null)
})

test('follow-up delivery uses persistent deduplication, retries, current assignment and escaped content', async () => {
  const originals = [User.findOne, Lead.findOne, Job.findOneAndUpdate, Job.updateOne, email.sendEmail]
  const jobs = new Map(), sent = []
  let current = lead, fail = false
  User.findOne = async () => ({ email: 'test@example.com', name: 'Agent' })
  Lead.findOne = async () => current
  Job.findOneAndUpdate = async (filter, update) => {
    const job = jobs.get(filter._id)
    if (job && (job.status === 'accepted' || job.attempts >= 3 || job.retryAt > filter.retryAt.$lte)) throw Object.assign(new Error('duplicate'), { code: 11000 })
    const next = { ...job, ...update.$set, attempts: (job?.attempts || 0) + 1 }
    jobs.set(filter._id, next)
    return next
  }
  Job.updateOne = async (filter, update) => Object.assign(jobs.get(filter._id), update.$set)
  email.sendEmail = async (message) => { sent.push(message); if (fail) throw new Error('Temporary failure'); return { id: 'provider-1' } }
  try {
    await sendReminder(lead, {}, now)
    await sendReminder(lead, {}, new Date(+now + 600000))
    assert.equal(sent.length, 1)
    assert.ok(sent[0].html.includes('&lt;script&gt;'))
    assert.ok(sent[0].text.includes('Scheduled:'))
    assert.equal([...jobs.values()][0].status, 'accepted')
    const nextLead = { ...lead, _id: 'lead-2' }
    current = nextLead; fail = true
    await sendReminder(nextLead, {}, now)
    await sendReminder(nextLead, {}, new Date(+now + 60000))
    assert.equal(sent.length, 2)
    fail = false
    await sendReminder(nextLead, {}, new Date(+now + 300001))
    assert.equal(sent.length, 3)
    assert.equal(sent[1].idempotencyKey, sent[2].idempotencyKey)
    current = null
    await sendReminder({ ...lead, _id: 'lead-3' }, {}, now)
    assert.equal(sent.length, 3)
  } finally { [User.findOne, Lead.findOne, Job.findOneAndUpdate, Job.updateOne, email.sendEmail] = originals }
})
