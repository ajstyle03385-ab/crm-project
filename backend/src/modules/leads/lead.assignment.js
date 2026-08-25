const Lead = require('../../models/Lead.model')
const Setting = require('../../models/Setting.model')
const User = require('../../models/User.model')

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
        return async () => {
          await Setting.updateOne(
            { key: 'crm', autoAssignmentLockToken: token },
            { $unset: { autoAssignmentLockToken: 1, autoAssignmentLockExpiresAt: 1 } },
          )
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
  error.statusCode = 503
  throw error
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

async function selectAssistantForLead(settings) {
  if (settings?.autoAssignment === false) return null

  const assistants = await User.find({ role: 'agent', isActive: true })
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

  // findOneAndUpdate on the singleton settings document gives every concurrent
  // request a unique turn, including requests handled by different app instances.
  const cursor = await reserveAssignmentCursor()
  return eligibleAssistantIds[cursor % eligibleAssistantIds.length]
}

async function withLeadAssignment(settings, createLead) {
  const maximum = Number(settings?.maxOpenLeadsPerAssistant || 0)
  if (settings?.autoAssignment === false || maximum <= 0) {
    return createLead(await selectAssistantForLead(settings))
  }

  const releaseLock = await acquireCapacityLock()
  try {
    return await createLead(await selectAssistantForLead(settings))
  } finally {
    await releaseLock().catch((error) => {
      console.error('Lead assignment capacity lock release failed:', error.message)
    })
  }
}

module.exports = { selectAssistantForLead, withLeadAssignment }
