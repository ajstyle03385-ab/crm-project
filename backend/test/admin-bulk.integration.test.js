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

test('admin bulk status updates assigned and unassigned leads with admin audit and protected access', {
  skip: process.env.RUN_ADMIN_BULK_MONGO_TEST !== '1', timeout: 60000,
}, async () => {
  const databaseName = `crm_admin_bulk_test_${randomUUID().replaceAll('-', '')}`
  const oldSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'isolated-admin-bulk-test-secret'
  let server
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${databaseName}`, { serverSelectionTimeoutMS: 8000 })
    await Promise.all([Lead.init(), User.init(), Setting.init()])
    const admin = await User.create({ name: 'Test admin', username: 'admin', passwordHash: 'unused', role: 'admin' })
    const assistant = await User.create({ name: 'Test assistant', username: 'assistant', passwordHash: 'unused', role: 'agent' })
    await Setting.create({ key: 'crm' })
    const projectId = new mongoose.Types.ObjectId()
    const future = new Date(Date.now() + 86400000)
    const leads = await Lead.create(Array.from({ length: 11 }, (_, i) => ({
      name: `Lead ${i}`, projectId, projectName: 'Test', projectSlug: 'test',
      assignedTo: i % 2 ? assistant._id : null, status: 'Contacted', rating: 4,
      followUpAt: future, followUpNote: 'Existing reminder',
    })))
    const archived = await Lead.create({ name: 'Archived', projectId, projectName: 'Test', projectSlug: 'test', archivedAt: new Date() })
    const app = express()
    app.use(express.json(), cookieParser())
    app.use('/leads', require('../src/modules/leads/lead.routes'))
    app.use((error, _request, response, _next) => response.status(error.status || 500).json({ message: error.message }))
    server = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const token = (user) => jwt.sign({ role: user.role, tokenVersion: user.tokenVersion }, process.env.JWT_SECRET, { subject: user.id })
    const adminCookie = `crm_admin_token=${token(admin)}`
    const api = async (body, cookie = adminCookie) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/leads/bulk-status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) })
      return { code: response.status, ...await response.json() }
    }
    const payload = (items, extra = {}) => ({ leads: items.map((lead) => ({ id: lead.id, updatedAt: lead.updatedAt })), status: 'Qualified', contactNote: 'Admin reviewed the selected leads', ...extra })
    assert.equal((await api(payload(leads.slice(0, 2)), '')).code, 401)
    assert.equal((await api(payload(leads.slice(0, 2)), `crm_assistant_token=${token(assistant)}`)).code, 401)
    assert.equal((await api(payload(leads.slice(0, 2)), `crm_admin_token=${token(assistant)}`)).code, 401)
    for (const items of [[], leads, [leads[0], leads[0]]]) assert.equal((await api(payload(items))).code, 400)
    assert.equal((await api(payload([leads[0], archived]))).code, 403)
    assert.equal((await api(payload([leads[0]], { status: 'No Answer', followUpMode: 'clear' }))).code, 400)
    assert.equal(await Lead.countDocuments({ 'interactionHistory.0': { $exists: true } }), 0)
    const result = await api(payload(leads.slice(0, 10), { admin: { id: assistant.id }, assistantMode: true }))
    assert.equal(result.code, 200)
    assert.equal(result.leads.length, 10)
    assert.equal(result.failed.length, 0)
    for (const lead of result.leads) {
      assert.equal(lead.status, 'Qualified')
      assert.equal(lead.rating, 4)
      assert.equal(lead.followUpAt, future.toISOString())
      assert.equal(lead.followUpNote, 'Existing reminder')
      assert.equal(lead.interactionHistory.length, 1)
      assert.equal(lead.interactionHistory[0].updatedById, admin.id)
      assert.equal(lead.interactionHistory[0].updatedByName, admin.name)
      assert.equal(lead.assignedTo, leads.find((item) => item.id === lead.id).assignedTo?.toString() || null)
    }
    assert.equal((await api(payload(leads.slice(0, 10)))).code, 409)
    assert.equal((await Lead.findById(leads[10].id)).status, 'Contacted')
    const lost = await api(payload(result.leads.slice(0, 2), { status: 'Lost' }))
    assert.ok(lost.leads.every((lead) => lead.followUpAt === null && lead.task === 'No Task' && lead.interactionHistory.length === 2))
    const saleDetails = Object.fromEntries(result.leads.slice(2, 4).map((lead) => [lead.id, { saleProperty: 'Plot', saleAmount: '500', saleDate: '2026-09-28', salePaymentStatus: 'Paid' }]))
    const sold = await api(payload(result.leads.slice(2, 4), { status: 'Sale Closed', saleDetails }))
    assert.equal(sold.leads.length, 2)
    assert.ok(sold.leads.every((lead) => lead.saleClosedBy === admin.id && lead.saleClosedByName === admin.name))
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve))
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName && databaseName.startsWith('crm_admin_bulk_test_')) await mongoose.connection.db.dropDatabase()
    await mongoose.disconnect()
    if (oldSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = oldSecret
  }
})
