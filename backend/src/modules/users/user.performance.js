const { Types, isValidObjectId } = require('mongoose')
const Lead = require('../../models/Lead.model')
const { resolveLeadPhone } = require('../leads/lead.phone')

async function assistantPerformance(request, response, next) {
  try {
    if (!isValidObjectId(request.params.id)) return response.status(400).json({ success: false, message: 'Invalid assistant ID' })
    const assignedTo = new Types.ObjectId(request.params.id)
    const now = new Date()
    const active = { $not: [{ $in: ['$status', ['Closed', 'Sale Closed', 'Lost']] }] }
    const scheduled = { $and: [active, { $ne: ['$status', 'New'] }, { $eq: [{ $type: '$followUpAt' }, 'date'] }] }
    const countIf = (condition) => ({ $sum: { $cond: [condition, 1, 0] } })
    const [groups, recentLeads, updates] = await Promise.all([
      Lead.aggregate([
        { $match: { assignedTo, archivedAt: null } },
        { $addFields: {
          firstResponseAt: {
            $ifNull: [
              { $min: '$interactionHistory.contactedAt' },
              '$lastContactAt',
              { $cond: [{ $and: [{ $eq: [{ $type: '$taskUpdatedAt' }, 'date'] }, { $ne: [{ $ifNull: ['$task', 'Contact Lead'] }, 'Contact Lead'] }] }, '$taskUpdatedAt', null] },
              { $cond: [{ $ne: ['$status', 'New'] }, '$updatedAt', null] },
            ],
          },
          hasResponse: {
            $or: [
              { $gt: [{ $size: { $ifNull: ['$interactionHistory', []] } }, 0] },
              { $eq: [{ $type: '$lastContactAt' }, 'date'] },
              { $ne: ['$status', 'New'] },
              { $and: [{ $eq: [{ $type: '$taskUpdatedAt' }, 'date'] }, { $ne: [{ $ifNull: ['$task', 'Contact Lead'] }, 'Contact Lead'] }] },
            ],
          },
        } },
        { $addFields: {
          responseMinutes: {
            $cond: [
              { $and: [{ $eq: [{ $type: '$createdAt' }, 'date'] }, { $eq: [{ $type: '$firstResponseAt' }, 'date'] }] },
              { $max: [0, { $divide: [{ $subtract: ['$firstResponseAt', '$createdAt'] }, 60000] }] },
              null,
            ],
          },
          waitingMinutes: {
            $cond: [
              { $eq: [{ $type: '$createdAt' }, 'date'] },
              { $max: [0, { $divide: [{ $subtract: [now, '$createdAt'] }, 60000] }] },
              0,
            ],
          },
        } },
        { $group: {
          _id: '$status', count: { $sum: 1 },
          newLeads: countIf({ $eq: ['$status', 'New'] }),
          followUps: countIf(scheduled), overdue: countIf({ $and: [scheduled, { $lt: ['$followUpAt', now] }] }),
          pipeline: countIf({ $and: [active, { $ne: ['$status', 'New'] }, { $eq: [{ $ifNull: ['$followUpAt', null] }, null] }] }),
          ratingSum: { $sum: '$rating' }, ratingCount: countIf({ $gt: ['$rating', 0] }),
          respondedCount: countIf('$hasResponse'),
          fastCount: countIf({ $and: ['$hasResponse', { $ne: ['$responseMinutes', null] }, { $lte: ['$responseMinutes', 30] }] }),
          onTimeCount: countIf({ $and: ['$hasResponse', { $ne: ['$responseMinutes', null] }, { $gt: ['$responseMinutes', 30] }, { $lte: ['$responseMinutes', 120] }] }),
          lateCount: countIf({ $or: [{ $and: ['$hasResponse', { $ne: ['$responseMinutes', null] }, { $gt: ['$responseMinutes', 120] }] }, { $and: [{ $not: ['$hasResponse'] }, { $gt: ['$waitingMinutes', 120] }] }] }),
          responseMinutesSum: { $sum: { $ifNull: ['$responseMinutes', 0] } },
          responseMinutesCount: countIf({ $ne: ['$responseMinutes', null] }),
        } },
      ]),
      Lead.find({ assignedTo, archivedAt: null })
        .select('name projectName phone email status followUpAt createdAt updatedAt lastContactAt lastContactNote task taskUpdatedAt customFields interactionHistory')
        .sort({ createdAt: -1, _id: -1 })
        .limit(8)
        .lean(),
      Lead.aggregate([
        { $match: { archivedAt: null, 'interactionHistory.updatedById': assignedTo } },
        { $project: { count: { $size: { $filter: { input: '$interactionHistory', as: 'activity', cond: { $eq: ['$$activity.updatedById', assignedTo] } } } } } },
        { $group: { _id: null, count: { $sum: '$count' } } },
      ]),
    ])
    const sum = (key) => groups.reduce((total, group) => total + (group[key] || 0), 0)
    const assigned = sum('count')
    const sales = groups.find((group) => group._id === 'Sale Closed')?.count || 0
    const responded = sum('respondedCount')
    const untouched = Math.max(0, assigned - responded)
    const responseRate = assigned ? Math.round((responded / assigned) * 100) : 0
    const fast = sum('fastCount')
    const onTime = sum('onTimeCount')
    const late = sum('lateCount')
    const waiting = Math.max(0, assigned - fast - onTime - late)
    const avgResponseMinutes = sum('responseMinutesCount') ? Math.round(sum('responseMinutesSum') / sum('responseMinutesCount')) : null
    const scoredTotal = fast + onTime + late
    const responseScore = scoredTotal > 0 ? Math.round(((fast * 100) + (onTime * 75)) / scoredTotal) : 0

    return response.json({ success: true, performance: {
      assigned, sales, followUps: sum('followUps'), overdue: sum('overdue'), pipeline: sum('pipeline'), updates: updates[0]?.count || 0,
      conversion: assigned ? Math.round(sales / assigned * 100) : 0,
      ratingAverage: sum('ratingCount') ? (sum('ratingSum') / sum('ratingCount')).toFixed(1) : '0',
      responseSummary: {
        responded,
        untouched,
        responseRate,
        responseScore,
        fast,
        onTime,
        late,
        waiting,
        avgResponseMinutes,
      },
      statuses: Object.fromEntries(groups.map((group) => [group._id, group.count])),
      queues: {
        new: sum('newLeads'), followUps: sum('followUps'), pipeline: sum('pipeline'), sales,
        lost: groups.filter((group) => ['Lost', 'Closed'].includes(group._id)).reduce((total, group) => total + group.count, 0),
      },
      recentLeads: recentLeads.map(({ _id, customFields, interactionHistory, ...lead }) => {
        const history = Array.isArray(interactionHistory) ? interactionHistory : []
        const compactHistory = history.length > 2 ? [history[0], history.at(-1)] : history
        return {
          ...lead,
          phone: resolveLeadPhone({ ...lead, customFields }),
          updatesCount: history.length,
          interactionHistory: compactHistory,
          id: String(_id),
        }
      }),
    } })
  } catch (error) { return next(error) }
}
module.exports = { assistantPerformance }
