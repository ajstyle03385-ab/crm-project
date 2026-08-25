const Lead = require('../../models/Lead.model')
const Setting = require('../../models/Setting.model')
const User = require('../../models/User.model')
const Project = require('../../models/Project.model')

const OPEN_LEAD_STATUSES = { $nin: ['Closed', 'Sale Closed', 'Lost'] }
const ASSIGNMENT_LOCK_MS = 30_000
const ASSIGNMENT_LOCK_WAIT_MS = 10_000

function normalizedCursor(value) {
  const cursor = Number(value)
  return Number.isSafeInteger(cursor) && cursor >= 0 ? cursor : 0
}

async function reserveAssignmentCursor() {
  const previousState = await Setting.findOneAndUpdate(
    { key: 'crm' },
    { $inc: { autoAssignmentCursor: 1 }, $setOnInsert: { key: 'crm' } },
    { returnDocument: 'before', upsert: true, setDefaultsOnInsert: true },
  ).select('+autoAssignmentCursor')

  return normalizedCursor(previousState?.autoAssignmentCursor)
}

async function reserveProjectAssignmentCursor(projectId) {
  const previousState = await Project.findOneAndUpdate(
    { _id: projectId },
    { $inc: { leadAssignmentCursor: 1 } },
    { returnDocument: 'before' },
  ).select('+leadAssignmentCursor')
  return normalizedCursor(previousState?.leadAssignmentCursor)
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

async function acquireCapacityLock() {
  const token = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`
  const deadline = Date.now() + ASSIGNMENT_LOCK_WAIT_MS

  while (Date.now() < deadline) {
    const now = new Date()
    try {
      const locked = await Setting.findOneAndUpdate(
        {
          key: 'crm',
          $or: [
            { autoAssignmentLockExpiresAt: { $exists: false } },
            { autoAssignmentLockExpiresAt: null },
            { autoAssignmentLockExpiresAt: { $lte: now } },
          ],
        },
        {
          $set: {
            autoAssignmentLockToken: token,
            autoAssignmentLockExpiresAt: new Date(now.getTime() + ASSIGNMENT_LOCK_MS),
          },
          $setOnInsert: { key: 'crm' },
        },
        { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
      ).select('_id')
      if (locked) {
        return {
          token,
          release: async () => {
            await Setting.updateOne(
              { key: 'crm', autoAssignmentLockToken: token },
              { $unset: { autoAssignmentLockToken: 1, autoAssignmentLockExpiresAt: 1 } },
            )
          },
        }
      }
    } catch (error) {
      // A concurrent first-time upsert can hit the unique key while the other
      // request owns the lock. It is equivalent to finding a busy lock.
      if (error?.code !== 11000) throw error
    }
    await wait(10)
  }

  const error = new Error('Lead assignment is busy; please retry')
  error.code = 'LEAD_ASSIGNMENT_BUSY'
  error.status = 503
  throw error
}

function startCapacityLockHeartbeat(token) {
  let renewalRunning = false
  const interval = setInterval(async () => {
    if (renewalRunning) return
    renewalRunning = true
    try {
      await Setting.updateOne(
        { key: 'crm', autoAssignmentLockToken: token },
        { $set: { autoAssignmentLockExpiresAt: new Date(Date.now() + ASSIGNMENT_LOCK_MS) } },
      )
    } catch (error) {
      console.error('Lead assignment capacity lock renewal failed:', error.message)
    } finally {
      renewalRunning = false
    }
  }, Math.floor(ASSIGNMENT_LOCK_MS / 3))
  interval.unref?.()
  return () => clearInterval(interval)
}

async function readOpenWorkloads(assistants) {
  const assistantIds = assistants.map((assistant) => assistant._id)
  const counts = await Lead.aggregate([
    {
      $match: {
        assignedTo: { $in: assistantIds },
        archivedAt: null,
        status: OPEN_LEAD_STATUSES,
      },
    },
    { $group: { _id: '$assignedTo', count: { $sum: 1 } } },
  ])
  return new Map(counts.map((item) => [String(item._id), item.count]))
}

async function selectAssistantForLead(settings, project = null) {
  if (settings?.autoAssignment === false) return null

  const usesDedicatedTeam = project?.leadAssignmentMode === 'selected'
  const dedicatedAssistantIds = usesDedicatedTeam && Array.isArray(project?.leadAssigneeIds)
    ? project.leadAssigneeIds.map((id) => String(id)).filter(Boolean)
    : []
  if (usesDedicatedTeam && dedicatedAssistantIds.length === 0) return null

  let assistantFilter = { role: 'agent', isActive: true }
  if (usesDedicatedTeam) {
    assistantFilter._id = { $in: dedicatedAssistantIds }
  } else {
    // Assistants in any exclusive project team must not receive leads from a
    // default/other project, even though they remain active CRM users.
    const exclusiveAssistantIds = await Project.distinct('leadAssigneeIds', {
      status: 'active',
      leadAssignmentMode: 'selected',
      leadTeamReceivesOtherLeads: false,
    })
    if (exclusiveAssistantIds.length) assistantFilter._id = { $nin: exclusiveAssistantIds }
  }
  const assistants = await User.find(assistantFilter)
    .select('_id createdAt')
    .sort({ createdAt: 1, _id: 1 })
  if (!assistants.length) return null

  const maximum = Number(settings?.maxOpenLeadsPerAssistant || 0)
  let eligibleAssistantIds = assistants.map((assistant) => assistant._id)
  if (maximum > 0) {
    const workloads = await readOpenWorkloads(assistants)
    eligibleAssistantIds = assistants
      .filter((assistant) => (workloads.get(String(assistant._id)) || 0) < maximum)
      .map((assistant) => assistant._id)
  }
  if (!eligibleAssistantIds.length) return null

  // The global or project cursor gives every concurrent request a unique turn,
  // including requests handled by different app instances.
  const cursor = usesDedicatedTeam && project?._id
    ? await reserveProjectAssignmentCursor(project._id)
    : await reserveAssignmentCursor()
  return eligibleAssistantIds[cursor % eligibleAssistantIds.length]
}

async function withLeadAssignment(settings, project, createLead) {
  const maximum = Number(settings?.maxOpenLeadsPerAssistant || 0)
  if (settings?.autoAssignment === false || maximum <= 0) {
    return createLead(await selectAssistantForLead(settings, project))
  }

  const { token, release } = await acquireCapacityLock()
  const stopHeartbeat = startCapacityLockHeartbeat(token)
  try {
    return await createLead(await selectAssistantForLead(settings, project))
  } finally {
    stopHeartbeat()
    await release().catch((error) => {
      console.error('Lead assignment capacity lock release failed:', error.message)
    })
  }
}

module.exports = { selectAssistantForLead, withLeadAssignment }
