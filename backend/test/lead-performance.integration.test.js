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
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName && databaseName.startsWith('crm_performance_test_')) await mongoose.connection.db.dropDatabase()
    await mongoose.disconnect()
  }
})
