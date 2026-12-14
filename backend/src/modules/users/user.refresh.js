const User = require('../../models/User.model')
const { currentAppVersion } = require('../../config/appVersion')
const { sendPushToUser } = require('../notifications/webPush.service')

// Old app builds cannot reload themselves. Their service worker opens the CRM
// again when a notification is tapped, and receiving a push also makes the
// browser fetch the new service worker, which reloads tabs on the old build.
async function refreshOldVersions(request, response, next) {
  try {
    const latest = currentAppVersion()
    const assistants = await User.find({ role: 'agent', isActive: true, ...(latest ? { appVersion: { $ne: latest } } : {}) }).select('name').lean()
    const results = await Promise.all(assistants.map(async (assistant) => {
      const sent = await sendPushToUser(assistant._id, {
        title: '🔄 NGC CRM updated',
        body: 'Tap here to load the new version of the CRM.',
        url: '/assistant',
        tag: 'crm-refresh',
      })
      const delivered = sent.filter((item) => item.status === 'fulfilled' && item.value === true).length
      return { name: assistant.name, delivered }
    }))
    const reached = results.filter((item) => item.delivered > 0)
    const unreachable = results.filter((item) => !item.delivered).map((item) => item.name)
    return response.json({ success: true, targeted: results.length, reached: reached.map((item) => item.name), unreachable })
  } catch (error) {
    return next(error)
  }
}

module.exports = { refreshOldVersions }
