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

test('unequal historical totals do not override the next rotation turns', async (t) => {
  const f = fixture(t, { zargham: 5, zeeshan: 5, faisal: 4, sameer: 3, amad: 3 }, { cursor: 21 })
  const next = await Promise.all(Array.from({ length: 2 }, () => withLeadAssignment({ autoAssignment: true, maxOpenLeadsPerAssistant: 0 }, null, f.create)))
  assert.deepEqual(next, ['zeeshan', 'faisal'])
  assert.deepEqual(Object.fromEntries(f.totals), { zargham: 5, zeeshan: 6, faisal: 5, sameer: 3, amad: 3 })
  await Promise.all(Array.from({ length: 3 }, () => withLeadAssignment({ autoAssignment: true }, null, f.create)))
  assert.deepEqual([...f.totals.values()], [6, 6, 5, 4, 4])
})

test('300 simultaneous requests without an open limit leave equal final totals', async (t) => {
  const f = fixture(t)
  await Promise.all(Array.from({ length: 300 }, () => withLeadAssignment({ autoAssignment: true }, null, f.create)))
  assert.deepEqual(Object.fromEntries(f.totals), { a: 100, b: 100, c: 100 })
  assert.deepEqual(f.state.selections, Array.from({ length: 300 }, (_, i) => ['a', 'b', 'c'][i % 3]))
  assert.equal(f.state.locked, false)
})

test('historical and manual totals do not trigger catch-up assignment', async (t) => {
  const f = fixture(t, { a: 10, b: 2, c: 6 }, { cursor: 900 })
  for (const expected of ['a', 'b', 'c', 'a']) assert.equal(await withLeadAssignment({}, null, f.create), expected)
  assert.deepEqual(Object.fromEntries(f.totals), { a: 12, b: 3, c: 7 })
  assert.equal(f.state.aggregates.length, 0)
})

test('a newly added agent gets one turn per round without catch-up leads', async (t) => {
  const f = fixture(t, { a: 3, b: 3, newAgent: 0 })
  for (const expected of ['a', 'b', 'newAgent', 'a', 'b', 'newAgent']) assert.equal(await withLeadAssignment({}, null, f.create), expected)
  assert.deepEqual([...f.totals.values()], [5, 5, 2])
})

test('rotation ignores totals while open capacity excludes completed and archived leads', async (t) => {
  const f = fixture(t, { a: 8, b: 3 }, { open: { a: 0, b: 2 } })
  assert.equal(await withLeadAssignment({ maxOpenLeadsPerAssistant: 3 }, null, f.create), 'a')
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

test('selected team uses its own rotation regardless of overall totals', async (t) => {
  const f = fixture(t, { a: 0, b: 5, c: 2 })
  const project = { _id: 'project', leadAssignmentMode: 'selected', leadAssigneeIds: ['b', 'c'] }
  const results = await Promise.all(Array.from({ length: 3 }, () => withLeadAssignment({}, project, f.create)))
  assert.deepEqual(results, ['b', 'c', 'b'])
  assert.deepEqual(Object.fromEntries(f.totals), { a: 0, b: 7, c: 3 })
  assert.equal(f.state.globalCursor, 0)
  assert.equal(f.state.projectCursor, 3)
})

test('rotation resumes from the persisted cursor', async (t) => {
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
