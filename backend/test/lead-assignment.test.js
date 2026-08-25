const test = require('node:test')
const assert = require('node:assert/strict')
const Lead = require('../src/models/Lead.model')
const Setting = require('../src/models/Setting.model')
const User = require('../src/models/User.model')
const Project = require('../src/models/Project.model')
const { selectAssistantForLead, withLeadAssignment } = require('../src/modules/leads/lead.assignment')

function assistantQuery(assistants) {
  return {
    select() { return this },
    async sort() { return assistants },
  }
}

test('atomically distributes simultaneous leads equally across active assistants', async () => {
  const originals = { projectDistinct: Project.distinct, settingFindOneAndUpdate: Setting.findOneAndUpdate, userFind: User.find }
  const assistants = ['agent-1', 'agent-2', 'agent-3'].map((_id) => ({ _id }))
  let cursor = 0

  User.find = () => assistantQuery(assistants)
  Project.distinct = async () => []
  Setting.findOneAndUpdate = () => ({
    async select() {
      const reservedCursor = cursor
      cursor += 1
      await Promise.resolve()
      return { autoAssignmentCursor: reservedCursor }
    },
  })

  try {
    const assignments = await Promise.all(
      Array.from({ length: 300 }, () => selectAssistantForLead({ autoAssignment: true, maxOpenLeadsPerAssistant: 0 })),
    )
    const counts = assignments.reduce((result, assistantId) => {
      result[assistantId] = (result[assistantId] || 0) + 1
      return result
    }, {})
    assert.deepEqual(counts, { 'agent-1': 100, 'agent-2': 100, 'agent-3': 100 })
    assert.equal(cursor, 300)
  } finally {
    Project.distinct = originals.projectDistinct
    Setting.findOneAndUpdate = originals.settingFindOneAndUpdate
    User.find = originals.userFind
  }
})

test('skips inactive, full and unavailable assistants', async () => {
  const originals = {
    leadAggregate: Lead.aggregate,
    projectDistinct: Project.distinct,
    settingFindOneAndUpdate: Setting.findOneAndUpdate,
    userFind: User.find,
  }
  const assistants = ['agent-1', 'agent-2', 'agent-3'].map((_id) => ({ _id }))
  let userFilter
  let workloadRuns = 0

  User.find = (filter) => {
    userFilter = filter
    return assistantQuery(assistants)
  }
  Project.distinct = async () => []
  Lead.aggregate = async () => {
    workloadRuns += 1
    return [{ _id: 'agent-1', count: 5 }, { _id: 'agent-2', count: 4 }, { _id: 'agent-3', count: 5 }]
  }
  Setting.findOneAndUpdate = () => ({ async select() { return { autoAssignmentCursor: 7 } } })

  try {
    const selected = await selectAssistantForLead({ autoAssignment: true, maxOpenLeadsPerAssistant: 5 })
    assert.equal(selected, 'agent-2')
    assert.deepEqual(userFilter, { role: 'agent', isActive: true })
    assert.equal(workloadRuns, 1)

    assert.equal(await selectAssistantForLead({ autoAssignment: false }), null)
    assert.equal(workloadRuns, 1)
  } finally {
    Lead.aggregate = originals.leadAggregate
    Project.distinct = originals.projectDistinct
    Setting.findOneAndUpdate = originals.settingFindOneAndUpdate
    User.find = originals.userFind
  }
})

test('serializes capacity-limited bursts without exceeding the open lead limit', async () => {
  const originals = {
    leadAggregate: Lead.aggregate,
    projectDistinct: Project.distinct,
    settingFindOneAndUpdate: Setting.findOneAndUpdate,
    settingUpdateOne: Setting.updateOne,
    userFind: User.find,
  }
  const assistants = ['agent-1', 'agent-2', 'agent-3'].map((_id) => ({ _id }))
  const openCounts = new Map(assistants.map((assistant) => [assistant._id, 0]))
  let cursor = 0
  let capacityLocked = false

  User.find = () => assistantQuery(assistants)
  Project.distinct = async () => []
  Lead.aggregate = async () => [...openCounts].filter(([, count]) => count > 0).map(([_id, count]) => ({ _id, count }))
  Setting.findOneAndUpdate = (_filter, update) => ({
    async select() {
      if (update.$inc) return { autoAssignmentCursor: cursor++ }
      if (capacityLocked) return null
      capacityLocked = true
      return { _id: 'crm-settings' }
    },
  })
  Setting.updateOne = async () => { capacityLocked = false }

  try {
    const assignments = await Promise.all(Array.from({ length: 30 }, () => withLeadAssignment(
      { autoAssignment: true, maxOpenLeadsPerAssistant: 5 },
      null,
      async (assistantId) => {
        await Promise.resolve()
        if (assistantId) openCounts.set(String(assistantId), openCounts.get(String(assistantId)) + 1)
        return assistantId
      },
    )))
    assert.deepEqual(Object.fromEntries(openCounts), { 'agent-1': 5, 'agent-2': 5, 'agent-3': 5 })
    assert.equal(assignments.filter(Boolean).length, 15)
    assert.equal(assignments.filter((assistantId) => !assistantId).length, 15)
  } finally {
    Lead.aggregate = originals.leadAggregate
    Project.distinct = originals.projectDistinct
    Setting.findOneAndUpdate = originals.settingFindOneAndUpdate
    Setting.updateOne = originals.settingUpdateOne
    User.find = originals.userFind
  }
})

test('uses a project-specific team and cursor without changing the global rotation', async () => {
  const originals = {
    projectFindOneAndUpdate: Project.findOneAndUpdate,
    settingFindOneAndUpdate: Setting.findOneAndUpdate,
    userFind: User.find,
  }
  const assistants = ['agent-2', 'agent-4'].map((_id) => ({ _id }))
  let projectCursor = 0
  let globalCursorUsed = false
  let userFilter

  User.find = (filter) => {
    userFilter = filter
    return assistantQuery(assistants)
  }
  Project.findOneAndUpdate = () => ({
    async select() { return { leadAssignmentCursor: projectCursor++ } },
  })
  Setting.findOneAndUpdate = () => {
    globalCursorUsed = true
    return { async select() { return { autoAssignmentCursor: 0 } } }
  }

  try {
    const project = { _id: 'project-1', leadAssignmentMode: 'selected', leadAssigneeIds: ['agent-2', 'agent-4'] }
    const assignments = await Promise.all(Array.from({ length: 20 }, () => selectAssistantForLead(
      { autoAssignment: true, maxOpenLeadsPerAssistant: 0 },
      project,
    )))
    assert.deepEqual(userFilter, { role: 'agent', isActive: true, _id: { $in: ['agent-2', 'agent-4'] } })
    assert.deepEqual(assignments.reduce((counts, id) => ({ ...counts, [id]: (counts[id] || 0) + 1 }), {}), { 'agent-2': 10, 'agent-4': 10 })
    assert.equal(globalCursorUsed, false)
  } finally {
    Project.findOneAndUpdate = originals.projectFindOneAndUpdate
    Setting.findOneAndUpdate = originals.settingFindOneAndUpdate
    User.find = originals.userFind
  }
})

test('does not fall back to the global team when a selected project team becomes empty', async () => {
  const originalUserFind = User.find
  let queriedUsers = false
  User.find = () => {
    queriedUsers = true
    return assistantQuery([])
  }

  try {
    const selected = await selectAssistantForLead(
      { autoAssignment: true, maxOpenLeadsPerAssistant: 0 },
      { _id: 'project-1', leadAssignmentMode: 'selected', leadAssigneeIds: [] },
    )
    assert.equal(selected, null)
    assert.equal(queriedUsers, false)
  } finally {
    User.find = originalUserFind
  }
})

test('excludes an exclusive project team from other default project leads', async () => {
  const originals = { projectDistinct: Project.distinct, userFind: User.find, settingFindOneAndUpdate: Setting.findOneAndUpdate }
  let userFilter
  Project.distinct = async (_field, filter) => {
    assert.deepEqual(filter, { status: 'active', leadAssignmentMode: 'selected', leadTeamReceivesOtherLeads: false })
    return ['exclusive-agent-1', 'exclusive-agent-2']
  }
  User.find = (filter) => {
    userFilter = filter
    return assistantQuery([{ _id: 'default-agent' }])
  }
  Setting.findOneAndUpdate = () => ({ async select() { return { autoAssignmentCursor: 0 } } })

  try {
    const selected = await selectAssistantForLead(
      { autoAssignment: true, maxOpenLeadsPerAssistant: 0 },
      { _id: 'default-project', leadAssignmentMode: 'all' },
    )
    assert.equal(selected, 'default-agent')
    assert.deepEqual(userFilter, {
      role: 'agent',
      isActive: true,
      _id: { $nin: ['exclusive-agent-1', 'exclusive-agent-2'] },
    })
  } finally {
    Project.distinct = originals.projectDistinct
    User.find = originals.userFind
    Setting.findOneAndUpdate = originals.settingFindOneAndUpdate
  }
})
