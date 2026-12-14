const Lead = require('../../models/Lead.model')
const MetaConnection = require('../../models/MetaConnection.model')

const HOUR = 60 * 60 * 1000
const RUNNING_HOURS = 12
const SLOW_HOURS = 48
const LOOKBACK_DAYS = 30

// Meta does not tell this CRM whether an ad is switched on, so we judge it from
// when the last Meta lead for the project came in.
function adState({ connected, lastLeadAt, now = new Date() }) {
  if (!connected && !lastLeadAt) return 'none'
  if (!lastLeadAt) return 'stopped'
  const hours = (now.getTime() - new Date(lastLeadAt).getTime()) / HOUR
  if (hours <= RUNNING_HOURS) return 'running'
  if (hours <= SLOW_HOURS) return 'slow'
  return 'stopped'
}

function latest(...dates) {
  const times = dates.filter(Boolean).map((value) => new Date(value).getTime()).filter(Number.isFinite)
  return times.length ? new Date(Math.max(...times)) : null
}

async function readAdStatus(now = new Date()) {
  const since = new Date(now.getTime() - LOOKBACK_DAYS * 24 * HOUR)
  const day = new Date(now.getTime() - 24 * HOUR)
  const week = new Date(now.getTime() - 7 * 24 * HOUR)
  const arrivedAt = { $ifNull: ['$metaCreatedAt', '$createdAt'] }
  const [leadRows, connections] = await Promise.all([
    Lead.aggregate([
      { $match: { metaLeadId: { $exists: true, $nin: [null, ''] }, createdAt: { $gte: since } } },
      { $group: {
        _id: '$projectId',
        lastLeadAt: { $max: arrivedAt },
        last24h: { $sum: { $cond: [{ $gte: [arrivedAt, day] }, 1, 0] } },
        last7d: { $sum: { $cond: [{ $gte: [arrivedAt, week] }, 1, 0] } },
      } },
    ]),
    MetaConnection.find({}, 'projectId status lastLeadAt formName pageName lastError').lean(),
  ])

  const byProject = new Map()
  const entry = (id) => {
    const key = String(id)
    if (!byProject.has(key)) byProject.set(key, { projectId: key, connections: 0, activeConnections: 0, forms: [], lastLeadAt: null, last24h: 0, last7d: 0, connectionError: '' })
    return byProject.get(key)
  }
  for (const connection of connections) {
    const item = entry(connection.projectId)
    item.connections += 1
    if (connection.status === 'active') item.activeConnections += 1
    else if (!item.connectionError) item.connectionError = connection.lastError || 'A Meta connection is not active'
    const label = connection.formName || connection.pageName
    if (label && !item.forms.includes(label)) item.forms.push(label)
    item.lastLeadAt = latest(item.lastLeadAt, connection.lastLeadAt)
  }
  for (const row of leadRows) {
    if (!row._id) continue
    const item = entry(row._id)
    item.lastLeadAt = latest(item.lastLeadAt, row.lastLeadAt)
    item.last24h = row.last24h
    item.last7d = row.last7d
  }
  return [...byProject.values()].map((item) => ({ ...item, state: adState({ connected: item.connections > 0, lastLeadAt: item.lastLeadAt, now }) }))
}

async function listAdStatus(_request, response, next) {
  try {
    response.json({ success: true, checkedAt: new Date(), thresholds: { runningHours: RUNNING_HOURS, slowHours: SLOW_HOURS }, projects: await readAdStatus() })
  } catch (error) {
    next(error)
  }
}

module.exports = { adState, readAdStatus, listAdStatus }
