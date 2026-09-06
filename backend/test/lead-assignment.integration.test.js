const test = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const mongoose = require('mongoose')
const Lead = require('../src/models/Lead.model')
const User = require('../src/models/User.model')
const Project = require('../src/models/Project.model')
const Setting = require('../src/models/Setting.model')
const { withLeadAssignment } = require('../src/modules/leads/lead.assignment')

// Explicitly local, isolated test database; never loads the application's .env.
test('real MongoDB: unequal dashboard totals catch up under simultaneous incoming leads', {
  skip: process.env.RUN_ASSIGNMENT_MONGO_TEST !== '1',
  timeout: 60000,
}, async () => {
  const databaseName = `crm_assignment_test_${randomUUID().replaceAll('-', '')}`
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${databaseName}`, { serverSelectionTimeoutMS: 8000 })
    await Promise.all([Lead.init(), User.init(), Project.init(), Setting.init()])
    const names = ['zargham', 'zeeshan', 'faisal', 'sameer', 'amad']
    const users = await User.create(names.map((name) => ({ name, username: name, passwordHash: 'test-only', role: 'agent', isActive: true })))
    const project = await Project.create({ name: 'Assignment test', slug: 'assignment-test', location: 'Local fixture', type: 'Test' })
    const otherProject = await Project.create({ name: 'Other test', slug: 'other-test', location: 'Local fixture', type: 'Test' })
    const settings = await Setting.create({ key: 'crm', autoAssignment: true, maxOpenLeadsPerAssistant: 0 })
    const leadData = (assignedTo, extra = {}) => ({ name: 'Local test lead', projectId: project._id, projectName: project.name, projectSlug: project.slug, assignedTo, ...extra })
    const initial = [5, 5, 4, 3, 3]
    const fixtures = users.flatMap((user, index) => Array.from({ length: initial[index] }, (_, i) => leadData(user._id, {
      status: ['New', 'Contacted', 'Closed', 'Sale Closed', 'Lost'][i],
      ...(i === 0 ? { projectId: otherProject._id, projectName: otherProject.name, projectSlug: otherProject.slug } : {}),
    })))
    // Archived leads must not unfairly disqualify the two lowest-count agents.
    fixtures.push(...[3, 4].flatMap((index) => Array.from({ length: 10 }, () => leadData(users[index]._id, { archivedAt: new Date() }))))
    await Lead.insertMany(fixtures)
    const create = (id) => Lead.create(leadData(id))
    const firstTwo = await Promise.all(Array.from({ length: 2 }, () => withLeadAssignment(settings, project, create)))
    assert.deepEqual(new Set(firstTwo.map((lead) => String(lead.assignedTo))), new Set([String(users[3]._id), String(users[4]._id)]))
    await Promise.all(Array.from({ length: 3 }, () => withLeadAssignment(settings, project, create)))
    const counts = () => Promise.all(users.map((user) => Lead.countDocuments({ assignedTo: user._id, archivedAt: null })))
    assert.deepEqual(await counts(), [5, 5, 5, 5, 5])
    await Promise.all(Array.from({ length: 30 }, () => withLeadAssignment(settings, project, create)))
    assert.deepEqual(await counts(), [11, 11, 11, 11, 11])
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName && databaseName.startsWith('crm_assignment_test_')) {
      await mongoose.connection.db.dropDatabase()
    }
    await mongoose.disconnect()
  }
})
