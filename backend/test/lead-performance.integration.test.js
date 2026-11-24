const test = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const mongoose = require('mongoose')
const Lead = require('../src/models/Lead.model')
const { readLeadPage, getLead, buildLeadFilter } = require('../src/modules/leads/lead.query')
const { readLeads } = require('../src/modules/leads/lead.store')
const { assistantPerformance } = require('../src/modules/users/user.performance')

test('lead filters reject invalid IDs, dates and timezones', () => {
  for (const query of [{ assistant: 'invalid' }, { project: 'invalid' }, { date: '2026-02-31' }, { date: '2026-01-01', timezone: 'invalid' }, { receivedFrom: 'invalid' }]) {
    assert.throws(() => buildLeadFilter(query), { status: 400 })
  }
  for (const query of [{ from: '2026-02-31' }, { from: '2026-09-28', to: '2026-09-27' }, { to: '2026-09-28', timezone: 'invalid' }]) assert.throws(() => buildLeadFilter(query), { status: 400 })
})

test('buildLeadFilter supports both name and flexible phone search across assistant and admin views', async () => {
  const { listAssignedLeadPage } = require('../src/modules/assistant/assistant-query.controller')
  const filter = buildLeadFilter({ view: 'all', query: '03001234567' })
  const searchClause = filter.$and.find((clause) => Array.isArray(clause.$or))
  assert.ok(searchClause, 'search $or clause should be created')
  assert.ok(searchClause.$or.some((item) => item.phone instanceof RegExp && item.phone.test('+92 (300) 123-4567')))
  assert.ok(searchClause.$or.some((item) => item.phone instanceof RegExp && item.phone.test('0300-1234567')))

  const intlFilter = buildLeadFilter({ view: 'new', query: '+92 321 9876543' })
  const intlClause = intlFilter.$and.find((clause) => Array.isArray(clause.$or))
  assert.ok(intlClause.$or.some((item) => item.phone instanceof RegExp && item.phone.test('0321-9876543')))

  assert.equal(typeof listAssignedLeadPage, 'function')
})

test('paged leads preserve filters, history details, complete exports and performance totals', {
  skip: process.env.RUN_PERFORMANCE_MONGO_TEST !== '1', timeout: 60000,
}, async () => {
  const databaseName = `crm_performance_test_${randomUUID().replaceAll('-', '')}`
  const invoke = async (handler, request) => {
    const response = { status(code) { this.code = code; return this }, json(data) { this.data = data; return this } }
    await handler(request, response, (error) => { throw error })
    return response.data
  }
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${databaseName}`, { serverSelectionTimeoutMS: 8000 })
    await Lead.init()
    const assignedTo = new mongoose.Types.ObjectId()
    const projectId = new mongoose.Types.ObjectId()
    const history = Array.from({ length: 30 }, (_, i) => ({ method: 'Call', note: `Call ${i} ${'details '.repeat(25)}`, status: 'Contacted', updatedById: assignedTo, contactedAt: new Date() }))
    await Lead.insertMany(Array.from({ length: 123 }, (_, i) => ({
      name: `Lead ${i}`, phone: '+92 (300) 123-4567', projectId, projectName: 'Test', projectSlug: 'test', assignedTo,
      status: i === 0 ? 'New' : i === 1 ? 'Sale Closed' : 'Contacted', rating: 4,
      followUpAt: i > 1 ? new Date('2025-01-01') : null,
      createdAt: new Date('2026-09-27T20:00:00Z'), updatedAt: new Date('2026-09-27T20:00:00Z'),
      interactionHistory: i ? history : [], customFields: { important: 'preserved' },
    })))
    await Lead.create({ name: 'Archived', projectId, projectName: 'Test', projectSlug: 'test', archivedAt: new Date(), assignedTo, interactionHistory: history })
    const first = await readLeadPage({})
    const second = await readLeadPage({ page: 2 })
    assert.equal(first.leads.length, 50)
    assert.equal(first.pagination.total, 123)
    assert.equal(first.pagination.pages, 3)
    assert.equal(new Set([...first.leads, ...second.leads].map((lead) => lead.id)).size, 100)
    assert.equal(first.leads[0].interactionHistory.length, 1)
    const detail = await invoke(getLead, { params: { id: first.leads[0].id } })
    assert.equal(detail.lead.interactionHistory.length, 30)
    assert.equal(detail.lead.customFields.important, 'preserved')
    assert.equal((await readLeadPage({ view: 'activity', query: '923001234567' })).pagination.total, 122)
    assert.equal((await readLeadPage({ assistant: 'unassigned' })).pagination.total, 0)
    assert.equal((await readLeadPage({ date: '2026-09-28', timezone: 'Asia/Karachi' })).pagination.total, 123)
    assert.equal((await readLeadPage({ date: '2026-09-28', timezone: 'UTC' })).pagination.total, 0)
    assert.equal((await readLeadPage({ query: '.*' })).pagination.total, 0)
    assert.equal((await readLeadPage({ view: 'activity', from: '2026-09-28', to: '2026-09-28', timezone: 'Asia/Karachi' })).pagination.total, 122)
    assert.equal((await readLeadPage({ view: 'activity', from: '2026-09-28', to: '2026-09-28', timezone: 'UTC' })).pagination.total, 0)
    assert.equal((await readLeadPage({ view: 'followUps', from: '2025-01-01', to: '2025-01-01', timezone: 'Asia/Karachi' })).pagination.total, 121)
    assert.equal((await readLeadPage({ view: 'followUps', from: '2026-09-28' })).pagination.total, 0, 'follow-up filtering uses scheduled date, not received date')
    const exportPages = await Promise.all([1, 2].map((page) => readLeadPage({ page, pageSize: 100, project: String(projectId) })))
    assert.equal(exportPages.flatMap((result) => result.leads).length, 123)
    const { performance } = await invoke(assistantPerformance, { params: { id: String(assignedTo) } })
    assert.equal(performance.assigned, 123)
    assert.equal(performance.sales, 1)
    assert.equal(performance.followUps, 121)
    assert.equal(performance.overdue, 121)
    assert.equal(performance.updates, 122 * 30)
    assert.equal(performance.recentLeads.length, 8)
    assert.equal(performance.ratingAverage, '4.0')
    const fullBytes = Buffer.byteLength(JSON.stringify(await readLeads()))
    const pageBytes = Buffer.byteLength(JSON.stringify(first))
    assert.ok(pageBytes < fullBytes / 5)
    console.log(`Synthetic fixture payload: full list ${fullBytes} bytes; first page ${pageBytes} bytes (${Math.round((1 - pageBytes / fullBytes) * 100)}% smaller).`)
    // Reproduce the reported 107 assigned / 103 scheduled / 19 saved-New case.
    const reportedAssistant = new mongoose.Types.ObjectId()
    await Lead.insertMany(Array.from({ length: 107 }, (_, i) => ({
      name: `Reported ${i}`, projectId, projectName: 'Test', projectSlug: 'test', assignedTo: reportedAssistant,
      status: i < 19 ? 'New' : i < 73 ? 'Contacted' : i < 103 ? 'Follow-up' : 'Lost',
      followUpAt: i < 103 ? new Date('2030-01-01') : null,
    })))
    const reported = (await invoke(assistantPerformance, { params: { id: String(reportedAssistant) } })).performance
    assert.equal(reported.statuses.New, 19, 'preserve recorded outcomes separately')
    assert.deepEqual(reported.queues, { new: 19, followUps: 84, pipeline: 0, sales: 0, lost: 4 })
    assert.equal(Object.values(reported.queues).reduce((a, b) => a + b, 0), reported.assigned)
    for (const view of ['new', 'followUps', 'pipeline', 'sales', 'lost']) {
      const page = await readLeadPage({ view }, { assignedTo: reportedAssistant })
      assert.equal(reported.queues[view], page.pagination.total, `${view} matches the assistant tab`)
    }
    assert.ok(reported.recentLeads.some((lead) => lead.followUpAt), 'recent badges receive schedule data')
    assert.deepEqual(performance.queues, { new: 1, followUps: 121, pipeline: 0, sales: 1, lost: 0 })
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName && databaseName.startsWith('crm_performance_test_')) await mongoose.connection.db.dropDatabase()
    await mongoose.disconnect()
  }
})
