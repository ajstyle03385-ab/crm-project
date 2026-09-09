const test = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const mongoose = require('mongoose')
const express = require('express')
const cookieParser = require('cookie-parser')
const jwt = require('jsonwebtoken')
const User = require('../src/models/User.model')
const Lead = require('../src/models/Lead.model')
const Project = require('../src/models/Project.model')

test('admin bulk unassignment preserves lead history and disable/activate preserves project teams', {
  skip: process.env.RUN_ASSISTANT_UNASSIGN_MONGO_TEST !== '1', timeout: 60000,
}, async () => {
  const databaseName = `crm_unassign_test_${randomUUID().replaceAll('-', '')}`
  const previousSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'local-only-unassign-integration-test-secret'
  let server
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${databaseName}`, { serverSelectionTimeoutMS: 8000 })
    await Promise.all([User.init(), Lead.init(), Project.init()])
    const [admin, assistant, other] = await User.create(['admin', 'assistant', 'other'].map((name) => ({ name, username: name, role: name === 'admin' ? 'admin' : 'agent', passwordHash: 'test-only', isActive: true })))
    const project = await Project.create({ name: 'Test project', slug: 'test', location: 'Local', type: 'Test', leadAssignmentMode: 'selected', leadAssigneeIds: [assistant._id], leadTeamReceivesOtherLeads: false })
    const seed = (assignedTo, extra = {}) => ({ name: 'Test client', projectId: project._id, projectName: project.name, projectSlug: project.slug, assignedTo, ...extra })
    const targets = await Lead.create([
      seed(assistant._id, { message: 'Keep notes', interactionHistory: [{ method: 'Call', note: 'Keep history', status: 'Contacted', updatedById: assistant._id, updatedByName: assistant.name }] }),
      seed(assistant._id, { status: 'Sale Closed', saleAmount: '500000', saleClosedBy: assistant._id, saleClosedByName: assistant.name }),
      seed(assistant._id, { archivedAt: new Date(), archiveReason: 'Keep archive' }),
    ])
    const otherLead = await Lead.create(seed(other._id))
    const before = targets.map((lead) => lead.toJSON())
    const token = (user) => jwt.sign({ role: user.role, tokenVersion: user.tokenVersion }, process.env.JWT_SECRET, { subject: user.id, expiresIn: '5m' })
    const adminCookie = `crm_admin_token=${token(admin)}`
    const assistantCookie = `crm_assistant_token=${token(assistant)}`
    const app = express()
    app.use(express.json(), cookieParser())
    app.use('/users', require('../src/modules/users/user.routes'))
    app.use('/assistant', require('../src/modules/assistant/assistant.routes'))
    server = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const api = async (path, { method = 'GET', body, cookie = adminCookie } = {}) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) })
      return { status: response.status, ...await response.json() }
    }
    const path = `/users/${assistant.id}/unassign-leads`
    assert.equal((await api(path, { method: 'POST', cookie: '' })).status, 401)
    assert.equal((await api(path, { method: 'POST', cookie: assistantCookie })).status, 401)
    assert.equal((await api('/users/bad-id/unassign-leads', { method: 'POST' })).status, 400)
    assert.equal((await api(`/users/${admin.id}/unassign-leads`, { method: 'POST' })).status, 404)
    assert.equal((await api('/assistant/me', { cookie: assistantCookie })).status, 200)
    await api(`/users/${assistant.id}`, { method: 'PATCH', body: { isActive: false } })
    assert.equal((await api('/assistant/me', { cookie: assistantCookie })).status, 401)
    assert.equal(await Lead.countDocuments({ assignedTo: assistant._id }), 3, 'disable does not unassign leads')
    assert.deepEqual((await Project.findById(project.id)).leadAssigneeIds.map(String), [assistant.id])
    const result = await api(path, { method: 'POST' })
    assert.equal(result.status, 200)
    assert.equal(result.unassignedCount, 3)
    assert.equal(await Lead.countDocuments(), 4)
    assert.equal(await Lead.countDocuments({ assignedTo: assistant._id }), 0)
    assert.equal(String((await Lead.findById(otherLead.id)).assignedTo), other.id)
    for (const prior of before) {
      const after = (await Lead.findById(prior.id)).toJSON()
      assert.equal(after.assignedTo, null)
      for (const key of ['assignedTo', 'updatedAt']) { delete prior[key]; delete after[key] }
      assert.deepEqual(after, prior)
    }
    assert.equal((await api(path, { method: 'POST' })).unassignedCount, 0)
    await api(`/users/${assistant.id}`, { method: 'PATCH', body: { isActive: true } })
    assert.deepEqual((await Project.findById(project.id)).leadAssigneeIds.map(String), [assistant.id])
    assert.equal((await api('/assistant/me', { cookie: assistantCookie })).status, 401, 'reactivating must not revive a revoked session')
    const active = await User.findById(assistant.id)
    assert.equal((await api('/assistant/me', { cookie: `crm_assistant_token=${token(active)}` })).status, 200)
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve))
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName && databaseName.startsWith('crm_unassign_test_')) await mongoose.connection.db.dropDatabase()
    await mongoose.disconnect()
    if (previousSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = previousSecret
  }
})
