const test = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const mongoose = require('mongoose')
const express = require('express')
const cookieParser = require('cookie-parser')
const jwt = require('jsonwebtoken')
const Lead = require('../src/models/Lead.model')
const User = require('../src/models/User.model')
const Setting = require('../src/models/Setting.model')

test('assistant bulk status: ownership, ten-lead limit, validation, history and concurrent changes', {
  skip: process.env.RUN_ASSISTANT_BULK_MONGO_TEST !== '1', timeout: 60000,
}, async (t) => {
  const databaseName = `crm_bulk_test_${randomUUID().replaceAll('-', '')}`
  const oldSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'isolated-bulk-test-secret'
  let server
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${databaseName}`, { serverSelectionTimeoutMS: 8000 })
    await Promise.all([Lead.init(), User.init(), Setting.init()])
    const [assistant, other] = await User.create(['one', 'two'].map((username) => ({ name: username, username, passwordHash: 'unused', role: 'agent' })))
    await Setting.create({ key: 'crm' })
    const projectId = new mongoose.Types.ObjectId()
    const leadData = (i, extra = {}) => ({ name: `Lead ${i}`, projectId, projectName: 'Test', projectSlug: 'test', assignedTo: assistant._id, status: 'Contacted', rating: 4, ...extra })
    const leads = await Lead.create(Array.from({ length: 12 }, (_, i) => leadData(i)))
    const foreign = await Lead.create(leadData('foreign', { assignedTo: other._id }))
    const archived = await Lead.create(leadData('archived', { archivedAt: new Date() }))
    const app = express()
    app.use(express.json(), cookieParser())
    app.use('/assistant', require('../src/modules/assistant/assistant.routes'))
    app.use((error, _request, response, _next) => response.status(500).json({ message: error.message }))
    server = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const token = jwt.sign({ role: 'agent', tokenVersion: assistant.tokenVersion }, process.env.JWT_SECRET, { subject: assistant.id })
    const api = async (body, authenticated = true) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/assistant/leads/bulk-status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...(authenticated ? { Cookie: `crm_assistant_token=${token}` } : {}) }, body: JSON.stringify(body) })
      return { code: response.status, ...await response.json() }
    }
    const selected = (items) => items.map((lead) => ({ id: String(lead._id || lead.id), updatedAt: lead.updatedAt }))
    const payload = (items, extra = {}) => ({ leads: selected(items), status: 'Qualified', contactNote: 'Interested clients asked for the price list', ...extra })
    const query = async (path, body, authenticated = true) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/assistant${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(authenticated ? { Cookie: `crm_assistant_token=${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
      return { code: response.status, ...await response.json() }
    }
    assert.equal((await query('/leads/page', {}, false)).code, 401)
    assert.equal((await query('/leads/index', null, false)).code, 401)
    const firstPage = await query('/leads/page', { view: 'all', pageSize: 1000, assistant: other.id })
    const secondPage = await query('/leads/page', { view: 'all', page: 2 })
    assert.equal(firstPage.pagination.total, 12)
    assert.equal(firstPage.leads.length, 10, 'page size cannot be expanded by the client')
    assert.equal(secondPage.leads.length, 2)
    assert.equal(new Set([...firstPage.leads, ...secondPage.leads].map((lead) => lead.id)).size, 12)
    assert.ok(firstPage.leads.every((lead) => lead.assignedTo === assistant.id))
    assert.equal((await query('/leads/page', { view: 'all', summaryIds: [foreign.id, leads[0].id] })).pagination.total, 1)
    assert.equal((await query('/leads/page', { view: 'new' })).pagination.total, 0)
    assert.equal((await query('/leads/page', { view: 'pipeline' })).pagination.total, 12)
    assert.equal((await query('/leads/page', { view: 'all', query: 'Lead 11' })).pagination.total, 1)
    const index = await query('/leads/index')
    assert.equal(index.leads.length, 12)
    assert.ok(index.leads.every((lead) => !('interactionHistory' in lead) && !('customFields' in lead) && lead.detailsLoaded === false))
    assert.equal((await query(`/leads/${foreign.id}/details`)).code, 404)
    assert.equal((await query(`/leads/${archived.id}/details`)).code, 404)
    assert.equal((await query(`/leads/${leads[0].id}/details`)).lead.id, leads[0].id)
    assert.equal((await api(payload(leads.slice(0, 10)), false)).code, 401)
    for (const items of [[], leads.slice(0, 11), [leads[0], leads[0]]]) assert.equal((await api(payload(items))).code, 400)
    for (const lead of [foreign, archived]) assert.equal((await api(payload([leads[0], lead]))).code, 403)
    assert.equal((await api(payload([leads[0]], { status: 'No Answer' }))).code, 400)
    assert.equal((await api(payload([leads[0]], { contactNote: '' }))).code, 400)
    assert.equal(await Lead.countDocuments({ 'interactionHistory.0': { $exists: true } }), 0)
    const future = new Date(Date.now() + 86400000).toISOString()
    const result = await api(payload(leads.slice(0, 10), { status: 'No Answer', followUpMode: 'schedule', followUpAt: future, followUpNote: 'Try tomorrow' }))
    assert.equal(result.code, 200)
    assert.equal(result.leads.length, 10)
    assert.equal(result.failed.length, 0)
    assert.equal((await query('/leads/page', { view: 'followUps' })).pagination.total, 10)
    assert.equal((await query(`/leads/${leads[0].id}/details`)).lead.interactionHistory.length, 1)
    for (const lead of result.leads) {
      assert.equal(lead.status, 'No Answer')
      assert.equal(lead.task, 'Call Back')
      assert.equal(lead.rating, 4)
      assert.equal(lead.followUpAt, future)
      assert.equal(lead.interactionHistory.length, 1)
      assert.equal(lead.interactionHistory[0].updatedById, assistant.id)
    }
    assert.equal((await api(payload(leads.slice(0, 10)))).code, 409, 'replaying old selection cannot duplicate history')
    assert.equal((await Lead.findById(leads[10]._id)).status, 'Contacted', 'unselected lead stays unchanged')
    const kept = await api(payload(result.leads.slice(0, 2)))
    assert.equal(kept.leads[0].followUpAt, future, 'status-only update keeps existing follow-up')
    const lost = await api(payload(kept.leads, { status: 'Lost' }))
    assert.ok(lost.leads.every((lead) => lead.followUpAt === null && lead.task === 'No Task' && lead.closeReason === 'Interested clients asked for the price list'))
    const saleDetails = Object.fromEntries(lost.leads.map((lead) => [lead.id, { saleProperty: 'Plot', saleAmount: '100', saleDate: '2026-09-28', salePaymentStatus: 'Paid' }]))
    saleDetails[lost.leads[1].id].saleAmount = ''
    assert.equal((await api(payload(lost.leads, { status: 'Sale Closed', saleDetails }))).code, 400)
    assert.equal((await Lead.findById(lost.leads[0].id)).status, 'Lost', 'all validation runs before any mutation')
    const originalUpdate = Lead.findOneAndUpdate.bind(Lead)
    let race = true
    t.mock.method(Lead, 'findOneAndUpdate', async (...args) => {
      if (race) { race = false; await Lead.updateOne({ _id: args[0]._id }, { $set: { assignedTo: other._id } }) }
      return originalUpdate(...args)
    })
    const partial = await api(payload(leads.slice(10)))
    assert.equal(partial.leads.length, 1)
    assert.equal(partial.failed.length, 1)
    const racedLead = await Lead.findById(partial.failed[0].id)
    assert.equal(racedLead.status, 'Contacted')
    assert.equal(racedLead.interactionHistory.length, 0)
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve))
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName && databaseName.startsWith('crm_bulk_test_')) await mongoose.connection.db.dropDatabase()
    await mongoose.disconnect()
    if (oldSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = oldSecret
  }
})
