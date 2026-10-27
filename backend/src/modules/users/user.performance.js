const { Types, isValidObjectId } = require('mongoose')
const Lead = require('../../models/Lead.model')

async function assistantPerformance(request, response, next) {
  try {
    if (!isValidObjectId(request.params.id)) return response.status(400).json({ success: false, message: 'Invalid assistant ID' })
    const assignedTo = new Types.ObjectId(request.params.id)
    const active = { $not: [{ $in: ['$status', ['Closed', 'Sale Closed', 'Lost']] }] }
    const scheduled = { $and: [active, { $ne: ['$status', 'New'] }, { $eq: [{ $type: '$followUpAt' }, 'date'] }] }
    const countIf = (condition) => ({ $sum: { $cond: [condition, 1, 0] } })
    const [groups, recentLeads, updates] = await Promise.all([
      Lead.aggregate([
        { $match: { assignedTo, archivedAt: null } },
        { $group: {
          _id: '$status', count: { $sum: 1 },
          newLeads: countIf({ $eq: ['$status', 'New'] }),
          followUps: countIf(scheduled), overdue: countIf({ $and: [scheduled, { $lt: ['$followUpAt', new Date()] }] }),
          pipeline: countIf({ $and: [active, { $ne: ['$status', 'New'] }, { $eq: [{ $ifNull: ['$followUpAt', null] }, null] }] }),
          ratingSum: { $sum: '$rating' }, ratingCount: countIf({ $gt: ['$rating', 0] }),
        } },
      ]),
      Lead.find({ assignedTo, archivedAt: null }).select('name projectName phone email status followUpAt').sort({ createdAt: -1, _id: -1 }).limit(8).lean(),
      Lead.aggregate([
        { $match: { archivedAt: null, 'interactionHistory.updatedById': assignedTo } },
        { $project: { count: { $size: { $filter: { input: '$interactionHistory', as: 'activity', cond: { $eq: ['$$activity.updatedById', assignedTo] } } } } } },
        { $group: { _id: null, count: { $sum: '$count' } } },
      ]),
    ])
    const sum = (key) => groups.reduce((total, group) => total + group[key], 0)
    const assigned = sum('count')
    const sales = groups.find((group) => group._id === 'Sale Closed')?.count || 0
    return response.json({ success: true, performance: {
      assigned, sales, followUps: sum('followUps'), overdue: sum('overdue'), pipeline: sum('pipeline'), updates: updates[0]?.count || 0,
      conversion: assigned ? Math.round(sales / assigned * 100) : 0,
      ratingAverage: sum('ratingCount') ? (sum('ratingSum') / sum('ratingCount')).toFixed(1) : '0',
      statuses: Object.fromEntries(groups.map((group) => [group._id, group.count])),
      queues: {
        new: sum('newLeads'), followUps: sum('followUps'), pipeline: sum('pipeline'), sales,
        lost: groups.filter((group) => ['Lost', 'Closed'].includes(group._id)).reduce((total, group) => total + group.count, 0),
      },
      recentLeads: recentLeads.map(({ _id, ...lead }) => ({ ...lead, id: String(_id) })),
    } })
  } catch (error) { return next(error) }
}
module.exports = { assistantPerformance }
