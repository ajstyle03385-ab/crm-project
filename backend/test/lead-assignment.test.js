const test = require('node:test')
const assert = require('node:assert/strict')
const Lead = require('../src/models/Lead.model')
const Setting = require('../src/models/Setting.model')
const User = require('../src/models/User.model')
const Project = require('../src/models/Project.model')
const { selectAssistantForLead, withLeadAssignment } = require('../src/modules/leads/lead.assignment')

function fixture(t, initial = { a: 0, b: 0, c: 0 }, { open = initial, cursor = 0, inactive = [], exclusive = [] } = {}) {
  const totals = new Map(Object.entries(initial))
  const openCounts = new Map(Object.entries(open))
  const state = { locked: false, globalCursor: cursor, projectCursor: cursor, selections: [], filters: [], aggregates: [] }
  t.mock.method(User, 'find', (filter) => {
    state.filters.push(filter)
    return { select() { return this }, async sort() {
      return [...totals.keys()].filter((id) => !inactive.includes(id)
        && (!filter._id?.$in || filter._id.$in.includes(id))
        && (!filter._id?.$nin || !filter._id.$nin.includes(id))).map((_id) => ({ _id }))
    } }
  })
  t.mock.method(Project, 'distinct', async () => exclusive)
  t.mock.method(Lead, 'aggregate', async (pipeline) => {
    state.aggregates.push(pipeline)
    return pipeline[0].$match.assignedTo.$in.map((_id) => ({ _id, count: totals.get(_id) || 0, openCount: openCounts.get(_id) || 0 }))
  })
  t.mock.method(Setting, 'findOneAndUpdate', (_filter, update) => ({ async select() {
    if (update.$inc) return { autoAssignmentCursor: state.globalCursor++ }
    if (state.locked) return null
    state.locked = true
    return { _id: 'settings' }
  } }))
  t.mock.method(Setting, 'updateOne', async (_filter, update) => { if (update.$unset) state.locked = false })
  t.mock.method(Project, 'findOneAndUpdate', () => ({ async select() { return { leadAssignmentCursor: state.projectCursor++ } } }))
  const create = async (id) => {
    assert.equal(state.locked, true, 'lock must remain held until the lead has been saved')
    // Yield before saving, to reproduce competing requests reading stale totals.
    await new Promise((resolve) => setTimeout(resolve, 1))
    if (id) {
      totals.set(id, totals.get(id) + 1)
      openCounts.set(id, (openCounts.get(id) || 0) + 1)
    }
    state.selections.push(id)
    return id
  }
  return { ...state, state, totals, create }
}

test('screenshot regression: next two leads go to Amad and Sameer, not agents already at 5', async (t) => {
  const f = fixture(t, { zargham: 5, zeeshan: 5, faisal: 4, sameer: 3, amad: 3 }, { cursor: 21 })
  const next = await Promise.all(Array.from({ length: 2 }, () => withLeadAssignment({ autoAssignment: true, maxOpenLeadsPerAssistant: 0 }, null, f.create)))
  assert.deepEqual(new Set(next), new Set(['amad', 'sameer']))
  assert.deepEqual(Object.fromEntries(f.totals), { zargham: 5, zeeshan: 5, faisal: 4, sameer: 4, amad: 4 })
  await Promise.all(Array.from({ length: 3 }, () => withLeadAssignment({ autoAssignment: true }, null, f.create)))
  assert.deepEqual([...f.totals.values()], [5, 5, 5, 5, 5])
})

test('300 simultaneous requests without an open limit leave equal final totals', async (t) => {
  const f = fixture(t)
  await Promise.all(Array.from({ length: 300 }, () => withLeadAssignment({ autoAssignment: true }, null, f.create)))
  assert.deepEqual(Object.fromEntries(f.totals), { a: 100, b: 100, c: 100 })
  assert.equal(f.state.locked, false)
})

test('historical and manual totals are balanced, regardless of the existing rotation cursor', async (t) => {
  const f = fixture(t, { a: 10, b: 2, c: 6 }, { cursor: 900 })
  for (let index = 0; index < 4; index++) assert.equal(await withLeadAssignment({}, null, f.create), 'b')
  assert.deepEqual(Object.fromEntries(f.totals), { a: 10, b: 6, c: 6 })
})

test('a newly added agent with no lead records receives catch-up leads', async (t) => {
  const f = fixture(t, { a: 3, b: 3, newAgent: 0 })
  for (let index = 0; index < 3; index++) assert.equal(await withLeadAssignment({}, null, f.create), 'newAgent')
  assert.deepEqual([...f.totals.values()], [3, 3, 3])
})

test('fairness uses all non-archived statuses; capacity uses open leads separately', async (t) => {
  const f = fixture(t, { a: 8, b: 3 }, { open: { a: 0, b: 2 } })
  assert.equal(await withLeadAssignment({ maxOpenLeadsPerAssistant: 3 }, null, f.create), 'b')
  assert.equal(await withLeadAssignment({ maxOpenLeadsPerAssistant: 3 }, null, f.create), 'a')
  const match = f.state.aggregates[0][0].$match
  assert.equal(match.archivedAt, null)
  assert.equal(Object.hasOwn(match, 'status'), false)
  assert.equal(Object.hasOwn(match, 'projectId'), false)
})

test('capacity-limited concurrent burst never exceeds the limit', async (t) => {
  const f = fixture(t)
  const results = await Promise.all(Array.from({ length: 30 }, () => withLeadAssignment({ maxOpenLeadsPerAssistant: 5 }, null, f.create)))
  assert.deepEqual(Object.fromEntries(f.totals), { a: 5, b: 5, c: 5 })
  assert.equal(results.filter((id) => id === null).length, 15)
})

test('inactive and exclusive agents are skipped, even when they have fewer leads', async (t) => {
  const f = fixture(t, { a: 0, b: 0, c: 4 }, { inactive: ['a'], exclusive: ['b'] })
  assert.equal(await withLeadAssignment({}, null, f.create), 'c')
  assert.deepEqual(f.state.filters[0], { role: 'agent', isActive: true, _id: { $nin: ['b'] } })
})

test('selected team balances its eligible agents using their overall totals', async (t) => {
  const f = fixture(t, { a: 0, b: 5, c: 2 })
  const project = { _id: 'project', leadAssignmentMode: 'selected', leadAssigneeIds: ['b', 'c'] }
  const results = await Promise.all(Array.from({ length: 3 }, () => withLeadAssignment({}, project, f.create)))
  assert.deepEqual(results, ['c', 'c', 'c'])
  assert.deepEqual(Object.fromEntries(f.totals), { a: 0, b: 5, c: 5 })
  assert.equal(f.state.globalCursor, 0)
  assert.equal(f.state.projectCursor, 3)
})

test('equal counts still use the persisted rotation cursor as a tiebreaker', async (t) => {
  fixture(t, { a: 2, b: 2, c: 2 }, { cursor: 1 })
  assert.equal(await selectAssistantForLead({}), 'b')
})

test('empty selected team and all-full team stay unassigned instead of routing elsewhere', async (t) => {
  const f = fixture(t, { a: 2, b: 2 })
  assert.equal(await withLeadAssignment({}, { leadAssignmentMode: 'selected', leadAssigneeIds: [] }, f.create), null)
  assert.equal(await withLeadAssignment({ maxOpenLeadsPerAssistant: 2 }, null, f.create), null)
})

test('disabled automatic assignment does not reserve a turn or query workloads', async (t) => {
  const f = fixture(t)
  assert.equal(await withLeadAssignment({ autoAssignment: false }, null, async (id) => id), null)
  assert.equal(f.state.aggregates.length, 0)
  assert.equal(f.state.globalCursor, 0)
})

test('failed creation releases the lock and does not increase the chosen agent total', async (t) => {
  const f = fixture(t, { a: 3, b: 1 })
  await assert.rejects(withLeadAssignment({}, null, async () => { throw new Error('save failed') }), /save failed/)
  assert.equal(f.state.locked, false)
  assert.equal(f.totals.get('b'), 1)
  assert.equal(await withLeadAssignment({}, null, f.create), 'b')
})
