const test = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const mongoose = require('mongoose')
const Lead = require('../src/models/Lead.model')
const Project = require('../src/models/Project.model')
const Setting = require('../src/models/Setting.model')
const { updateLeadActivity, updateLeadStatus, updateLeadFollowUp } = require('../src/modules/leads/lead.controller')

test('call retries require scheduling, keep distinct statuses, and Lost clears follow-ups', {
  skip: process.env.RUN_LEAD_WORKFLOW_MONGO_TEST !== '1', timeout: 60000,
}, async () => {
  const databaseName = `crm_workflow_test_${randomUUID().replaceAll('-', '')}`
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${databaseName}`, { serverSelectionTimeoutMS: 8000 })
    await Promise.all([Lead.init(), Project.init(), Setting.init()])
    const project = await Project.create({ name: 'Test', slug: 'test', type: 'Test', location: 'Local' })
    await Setting.create({ key: 'crm' })
    const lead = await Lead.create({ name: 'Local test lead', projectId: project._id, projectName: project.name, projectSlug: project.slug })
    const actor = { id: new mongoose.Types.ObjectId().toString(), name: 'Test assistant' }
    const run = async (handler, body) => {
      const response = { code: 200, status(code) { this.code = code; return this }, json(data) { this.data = data; return this } }
      await handler({ params: { id: lead.id }, body, assistant: actor }, response, (error) => { throw error })
      return response
    }
    const future = new Date(Date.now() + 86400000).toISOString()
    for (const status of ['No Answer', 'Call Disconnected']) {
      for (const followUpAt of [undefined, 'invalid', '2000-01-01']) {
        const result = await run(updateLeadActivity, { status, contactNote: 'Call attempt', followUpAt })
        assert.equal(result.code, 400)
      }
      const result = await run(updateLeadActivity, { status, contactNote: `${status} attempt`, followUpAt: future, scheduleFollowUp: false })
      assert.equal(result.code, 200)
      assert.equal(result.data.lead.status, status)
      assert.equal(result.data.lead.task, 'Call Back')
      assert.equal(result.data.lead.followUpAt.toISOString(), future)
      assert.equal(result.data.lead.interactionHistory.at(-1).status, status)
      assert.equal(String(result.data.lead.interactionHistory.at(-1).updatedById), actor.id)
      assert.equal((await run(updateLeadFollowUp, {})).code, 400, 'retry cannot lose its date')
      assert.equal((await run(updateLeadFollowUp, { followUpAt: future })).data.lead.status, status)
    }
    const lost = await run(updateLeadActivity, { status: 'Lost', contactNote: 'Not interested', scheduleFollowUp: true, followUpAt: 'invalid', followUpNote: 'Old callback' })
    assert.equal(lost.code, 200)
    assert.equal(lost.data.lead.followUpAt, null)
    assert.equal(lost.data.lead.followUpNote, '')
    assert.equal(lost.data.lead.task, 'No Task')
    assert.equal(lost.data.lead.closeReason, 'Not interested')
    assert.equal(lost.data.lead.interactionHistory.length, 3)
    assert.equal((await run(updateLeadFollowUp, { followUpAt: future })).code, 409, 'scheduling must not silently reopen Lost')
    const reopened = await run(updateLeadActivity, { status: 'Contacted', contactNote: 'Client asked to resume', scheduleFollowUp: false })
    assert.equal(reopened.data.lead.status, 'Contacted')
    assert.equal(reopened.data.lead.task, 'Contact Lead')
    assert.equal(reopened.data.lead.interactionHistory[2].status, 'Lost', 'reopening preserves the earlier Lost outcome')
    assert.equal(reopened.data.lead.interactionHistory.at(-1).note, 'Client asked to resume')
    await run(updateLeadActivity, { status: 'Lost', contactNote: 'Paused again' })
    const resumed = await run(updateLeadActivity, { status: 'Follow-up', contactNote: 'Client is interested again', scheduleFollowUp: true, followUpAt: future })
    assert.equal(resumed.data.lead.followUpAt.toISOString(), future)
    assert.equal(resumed.data.lead.status, 'Follow-up')
    assert.equal(resumed.data.lead.closeReason, '')
    assert.equal(resumed.data.lead.interactionHistory.at(-2).status, 'Lost')
    for (const status of ['No Answer', 'Call Disconnected']) {
      assert.equal((await run(updateLeadStatus, { status })).code, 400)
      assert.equal((await run(updateLeadStatus, { status, followUpAt: future })).data.lead.status, status)
    }
    const statusLost = await run(updateLeadStatus, { status: 'Lost' })
    assert.equal(statusLost.data.lead.followUpAt, null)
    assert.equal(statusLost.data.lead.task, 'No Task')
    const closed = await run(updateLeadActivity, { status: 'Closed', contactNote: 'Closed', closeReason: 'Duplicate', scheduleFollowUp: true, followUpAt: future })
    assert.equal(closed.data.lead.followUpAt, null)
    assert.equal((await run(updateLeadFollowUp, { followUpAt: future })).code, 409)
    const alreadyContact = await run(updateLeadActivity, { status: 'Already in Contact', contactNote: 'Speaking with another agency' })
    assert.equal(alreadyContact.code, 200)
    assert.equal(alreadyContact.data.lead.status, 'Already in Contact')
    assert.equal(alreadyContact.data.lead.followUpAt, null)
    assert.equal(alreadyContact.data.lead.closeReason, '')
    assert.equal(alreadyContact.data.lead.interactionHistory.at(-1).status, 'Already in Contact')
    const scheduledContact = await run(updateLeadFollowUp, { followUpAt: future })
    assert.equal(scheduledContact.data.lead.status, 'Already in Contact', 'scheduling must not turn this into a positive status')
    assert.equal(scheduledContact.data.lead.followUpAt.toISOString(), future)
    const unscheduledContact = await run(updateLeadFollowUp, {})
    assert.equal(unscheduledContact.data.lead.status, 'Already in Contact')
    assert.equal(unscheduledContact.data.lead.followUpAt, null)
    const contactActivity = await run(updateLeadActivity, { status: 'Already in Contact', contactNote: 'Asked for a later call', scheduleFollowUp: true, followUpAt: future })
    assert.equal(contactActivity.data.lead.status, 'Already in Contact')
    assert.equal(contactActivity.data.lead.followUpAt.toISOString(), future)
    assert.equal((await run(updateLeadStatus, { status: 'Already in Contact' })).code, 200)
    const saleData = { status: 'Sale Closed', saleProperty: 'Plot', saleAmount: '100', saleDate: '2026-09-10', salePaymentStatus: 'Paid', scheduleFollowUp: true, followUpAt: future }
    assert.equal((await run(updateLeadActivity, saleData)).code, 409, 'Already in Contact must first move to a positive status')
    assert.equal((await Lead.findById(lead.id)).status, 'Already in Contact')
    assert.equal((await run(updateLeadActivity, { status: 'Qualified', contactNote: 'Client now wants to buy with us' })).code, 200)
    const sale = await run(updateLeadActivity, saleData)
    assert.equal(sale.code, 200)
    assert.equal(sale.data.lead.followUpAt, null)
    assert.equal((await run(updateLeadFollowUp, { followUpAt: future })).code, 409)
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName && databaseName.startsWith('crm_workflow_test_')) await mongoose.connection.db.dropDatabase()
    await mongoose.disconnect()
  }
})
