const SecurityEvent = require('../../models/SecurityEvent.model')

async function listSecurityEvents(request, response, next) {
  try {
    const limit = Math.min(Math.max(Number(request.query.limit) || 100, 1), 500)
    const events = await SecurityEvent.find().sort({ createdAt: -1 }).limit(limit).lean()
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const [successful24h, failed24h] = await Promise.all([
      SecurityEvent.countDocuments({ event: 'login_success', createdAt: { $gte: since } }),
      SecurityEvent.countDocuments({ event: 'login_failed', createdAt: { $gte: since } }),
    ])
    return response.json({
      success: true,
      summary: { successful24h, failed24h, totalShown: events.length },
      events: events.map((event) => ({ ...event, id: event._id.toString(), _id: undefined })),
    })
  } catch (error) { return next(error) }
}

module.exports = { listSecurityEvents }
