const { sendFollowUpEmails } = require('./followUp.email')
let checking = false
const Lead = require('../../models/Lead.model')
const Setting = require('../../models/Setting.model')
const { broadcastLeadEvent } = require('./notification.hub')

const finishedStatuses = ['Closed', 'Sale Closed', 'Lost']

async function checkFollowUps() {
  if (checking) return
  checking = true
  try {
    const settings = await Setting.findOne({ key: 'crm' })
    await sendFollowUpEmails(settings).catch((error) => console.error('Follow-up email scan failed:', error.message))
    const notifyDue = settings?.notifyFollowUpDue !== false
    const notifyOverdue = settings?.notifyOverdue !== false
    if (!notifyDue && !notifyOverdue) return

    const now = new Date()
    const fiveMinutesAhead = new Date(now.getTime() + 5 * 60 * 1000)
    const sixtyMinutesAgo = new Date(now.getTime() - 60 * 60 * 1000)

    // 1. Check for Due Follow-ups (due right now or within the next 5 minutes)
    if (notifyDue) {
      const dueLeads = await Lead.find({
        status: { $nin: finishedStatuses },
        archivedAt: null,
        followUpAt: { $gte: sixtyMinutesAgo, $lte: fiveMinutesAhead },
        $or: [
          { followUpNotifiedAt: null },
          { $expr: { $lt: ['$followUpNotifiedAt', '$followUpAt'] } },
        ],
      }).limit(50)

      for (const lead of dueLeads) {
        await Lead.updateOne({ _id: lead._id }, { $set: { followUpNotifiedAt: new Date(Math.max(Date.now(), new Date(lead.followUpAt).getTime())) } }).catch(() => {})
        void broadcastLeadEvent({ eventType: 'follow_up_due', lead }).catch((err) => {
          console.error('Failed to broadcast follow-up due event:', err.message)
        })
      }
    }

    // 2. Check for Overdue Follow-ups (past due by more than 60 minutes)
    if (notifyOverdue) {
      const overdueLeads = await Lead.find({
        status: { $nin: finishedStatuses },
        archivedAt: null,
        followUpAt: { $lt: sixtyMinutesAgo },
        $or: [
          { overdueNotifiedAt: null },
          { $expr: { $lt: ['$overdueNotifiedAt', '$followUpAt'] } },
        ],
      }).limit(50)

      for (const lead of overdueLeads) {
        await Lead.updateOne({ _id: lead._id }, { $set: { overdueNotifiedAt: new Date() } }).catch(() => {})
        void broadcastLeadEvent({ eventType: 'follow_up_overdue', lead }).catch((err) => {
          console.error('Failed to broadcast overdue lead event:', err.message)
        })
      }
    }
  } catch (error) {
    console.error('Error in follow-up notification worker:', error.message)
  } finally { checking = false }
}

function startFollowUpWorker(intervalMs = 60000) {
  const timer = setInterval(checkFollowUps, intervalMs)
  // Run once shortly after startup
  const startupTimer = setTimeout(checkFollowUps, 5000)

  return () => {
    clearInterval(timer)
    clearTimeout(startupTimer)
  }
}

module.exports = {
  checkFollowUps,
  startFollowUpWorker,
}
