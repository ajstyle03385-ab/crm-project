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
const Setting = require('../src/models/Setting.model')

// Isolated local database only. Never load application credentials or send email.
test('assistant manual leads: authentication, team access, validation, ownership and rotation', {
  skip: process.env.RUN_ASSISTANT_LEAD_MONGO_TEST !== '1', timeout: 60000,
}, async (t) => {
  const databaseName = `crm_assistant_lead_test_${randomUUID().replaceAll('-', '')}`
  const oldSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'local-only-assistant-lead-test-secret'
  let server
  const notifications = []
  t.mock.method(require('../src/modules/leads/lead.notification'), 'notifyNewLead', async (notification) => { notifications.push(notification) })
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${databaseName}`, { serverSelectionTimeoutMS: 8000 })
    await Promise.all([User.init(), Lead.init(), Project.init(), Setting.init()])
    const [assistant, other] = await User.create(['assistant', 'other'].map((username) => ({ username, name: username, passwordHash: 'unused-test-only', role: 'agent' })))
    await Setting.create({ key: 'crm', autoAssignment: false, autoAssignmentCursor: 7, defaultTask: 'Call Back', notifyNewLead: false, notifyAdminNewLead: false })
    const projectData = (slug, extra = {}) => ({ slug, name: slug, location: 'Local', type: 'Test', ...extra })
    await Project.create([
      projectData('general'),
      projectData('my-team', { leadAssignmentMode: 'selected', leadAssigneeIds: [assistant._id] }),
      projectData('other-team', { leadAssignmentMode: 'selected', leadAssigneeIds: [other._id] }),
      projectData('inactive', { status: 'inactive' }),
    ])
    const app = express()
    app.use(express.json(), cookieParser())
    app.use('/assistant', require('../src/modules/assistant/assistant.routes'))
    server = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const token = jwt.sign({ role: 'agent', tokenVersion: assistant.tokenVersion }, process.env.JWT_SECRET, { subject: assistant.id, expiresIn: '5m' })
    const api = async (path, { body, authenticated = true } = {}) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/assistant${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json', ...(authenticated ? { Cookie: `crm_assistant_token=${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return { status: response.status, ...await response.json() }
    }
    assert.equal((await api('/projects', { authenticated: false })).status, 401)
    assert.equal((await api('/leads', { body: {}, authenticated: false })).status, 401)
    const projects = (await api('/projects')).projects
    assert.deepEqual(projects.map((project) => project.slug), ['general', 'my-team'])
    assert.deepEqual(Object.keys(projects[0]).sort(), ['id', 'name', 'slug'])
    const body = { name: ' Local Client ', phone: '03001234567', projectSlug: 'general', message: 'Test note', budget: '500000', propertyType: 'Plot' }
    for (const invalid of [{ ...body, name: '' }, { ...body, phone: 'invalid' }, { ...body, email: 'invalid' }, { ...body, projectSlug: '' }]) {
      assert.equal((await api('/leads', { body: invalid })).status, 400)
    }
    for (const projectSlug of ['other-team', 'inactive', 'missing']) assert.equal((await api('/leads', { body: { ...body, projectSlug } })).status, 403)
    assert.equal(await Lead.countDocuments(), 0)
    const created = await api('/leads', { body: { ...body, assignedTo: other.id, status: 'Sale Closed', source: 'Meta Lead Ads', metaLeadId: 'spoofed' } })
    assert.equal(created.status, 201)
    assert.equal(created.lead.name, 'Local Client')
    assert.equal(created.lead.email, '')
    assert.equal(created.lead.assignedTo, assistant.id)
    assert.equal(created.lead.status, 'New')
    assert.equal(created.lead.task, 'Call Back')
    assert.equal(created.lead.source, 'Assistant Manual')
    assert.equal(created.lead.metaLeadId, undefined)
    assert.equal(created.lead.message, 'Test note')
    assert.equal((await api('/leads')).leads[0].id, created.lead.id)
    assert.equal(await Lead.countDocuments({ assignedTo: other._id }), 0)
    assert.equal((await Setting.findOne({ key: 'crm' }).select('+autoAssignmentCursor')).autoAssignmentCursor, 7)
    assert.equal(notifications.length, 1)
    await Project.updateOne({ slug: 'my-team' }, { $set: { leadTeamReceivesOtherLeads: false } })
    assert.deepEqual((await api('/projects')).projects.map((project) => project.slug), ['my-team'])
    assert.equal((await api('/leads', { body })).status, 403)
    assert.equal((await api('/leads', { body: { ...body, projectSlug: 'my-team', email: 'CLIENT@EXAMPLE.COM' } })).lead.email, 'client@example.com')
    await User.updateOne({ _id: assistant._id }, { $set: { isActive: false } })
    assert.equal((await api('/leads', { body })).status, 401)
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve))
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName && databaseName.startsWith('crm_assistant_lead_test_')) await mongoose.connection.db.dropDatabase()
    await mongoose.disconnect()
    if (oldSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = oldSecret
  }
})
