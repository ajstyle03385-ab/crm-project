const test = require('node:test')
const assert = require('node:assert/strict')
const Lead = require('../src/models/Lead.model')
const MetaConnection = require('../src/models/MetaConnection.model')
const { adState, readAdStatus } = require('../src/modules/projects/project.adStatus')

const now = new Date('2026-12-13T12:00:00Z')
const hoursAgo = (hours) => new Date(now.getTime() - hours * 3600000)

test('ad state comes from when the last Meta lead arrived', () => {
  assert.equal(adState({ connected: false, lastLeadAt: null, now }), 'none')
  assert.equal(adState({ connected: true, lastLeadAt: null, now }), 'stopped')
  assert.equal(adState({ connected: true, lastLeadAt: hoursAgo(2), now }), 'running')
  assert.equal(adState({ connected: true, lastLeadAt: hoursAgo(20), now }), 'slow')
  assert.equal(adState({ connected: true, lastLeadAt: hoursAgo(72), now }), 'stopped')
  assert.equal(adState({ connected: false, lastLeadAt: hoursAgo(1), now }), 'running')
})

test('ad status merges Meta connections with recent Meta leads per project', async () => {
  const originalAggregate = Lead.aggregate
  const originalFind = MetaConnection.find
  Lead.aggregate = async () => [{ _id: 'p1', lastLeadAt: hoursAgo(3), last24h: 4, last7d: 20 }]
  MetaConnection.find = () => ({ lean: async () => [
    { projectId: 'p1', status: 'active', formName: 'Tower form', lastLeadAt: hoursAgo(5) },
    { projectId: 'p2', status: 'error', pageName: 'Villas page', lastError: 'Token expired', lastLeadAt: hoursAgo(100) },
  ] })
  try {
    const rows = await readAdStatus(now)
    const p1 = rows.find((row) => row.projectId === 'p1')
    const p2 = rows.find((row) => row.projectId === 'p2')
    assert.equal(p1.state, 'running')
    assert.equal(p1.last24h, 4)
    assert.deepEqual(p1.forms, ['Tower form'])
    assert.equal(p2.state, 'stopped')
    assert.equal(p2.connectionError, 'Token expired')
  } finally {
    Lead.aggregate = originalAggregate
    MetaConnection.find = originalFind
  }
})
