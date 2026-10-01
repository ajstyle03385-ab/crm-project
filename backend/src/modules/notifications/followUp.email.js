const { createHash } = require('crypto')
const Lead = require('../../models/Lead.model')
const User = require('../../models/User.model')
const ReminderEmail = require('../../models/ReminderEmail.model')
const emailService = require('../auth/email.service')
const { notificationEmail } = require('./email.template')
const { buildLeadDetailsHtml } = require('../leads/lead.notification')

function reminderType(lead, settings, now) {
  if (!lead.assignedTo || lead.archivedAt || ['Closed', 'Sale Closed', 'Lost'].includes(lead.status) || !lead.followUpAt) return null
  const difference = new Date(lead.followUpAt).getTime() - now.getTime()
  if (!Number.isFinite(difference) || difference < -86400000) return null
  if (difference < -3600000) return settings?.notifyOverdue !== false ? 'overdue' : null
  return difference <= 300000 && settings?.notifyFollowUpDue !== false ? 'due' : null
}

async function sendReminder(lead, settings, now = new Date()) {
  const type = reminderType(lead, settings, now)
  if (!type) return
  const assistant = await User.findOne({ _id: lead.assignedTo, isActive: true, role: 'agent' })
  if (!assistant?.email) return
  const key = createHash('sha256').update(`${lead._id}:${new Date(lead.followUpAt).toISOString()}:${lead.assignedTo}:${type}`).digest('hex')
  // _id is unique even on a fresh deployment. Claim a five-minute lease before sending.
  let job
  try {
    job = await ReminderEmail.findOneAndUpdate({ _id: key, status: { $ne: 'accepted' }, attempts: { $lt: 3 }, retryAt: { $lte: now } }, {
      $set: { status: 'sending', retryAt: new Date(now.getTime() + 300000) },
      $setOnInsert: { leadId: lead._id }, $inc: { attempts: 1 },
    }, { upsert: true, returnDocument: 'after' })
  } catch (error) { if (error.code === 11000) return; throw error }
  if (!job) return
  try {
    // Assignment, schedule or completion might have changed while this job waited.
    const current = await Lead.findOne({ _id: lead._id, assignedTo: lead.assignedTo, followUpAt: lead.followUpAt, archivedAt: null, status: { $nin: ['Closed', 'Sale Closed', 'Lost'] } })
    if (!current) { await ReminderEmail.updateOne({ _id: key }, { $set: { status: 'cancelled', attempts: 3 } }); return }
    const zone = settings?.timezone || process.env.CRM_TIMEZONE || 'Asia/Karachi'
    const when = new Date(current.followUpAt).toLocaleString('en-GB', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' })
    const title = type === 'overdue' ? 'Follow-up overdue' : 'Your follow-up is due'
    const url = `${String(process.env.FRONTEND_URL || '').split(',')[0].trim().replace(/\/$/, '')}/assistant`
    const details = `<div style="margin:20px 0;padding:16px;background:#f1effc;border-radius:12px"><b>${emailService.escapeHtml(when)} (${emailService.escapeHtml(zone)})</b>${current.followUpNote ? `<p style="line-height:1.6;white-space:pre-wrap">${emailService.escapeHtml(current.followUpNote)}</p>` : ''}</div>${buildLeadDetailsHtml(current)}`
    const result = await emailService.sendEmail({ to: assistant.email, subject: `${title}: ${current.name}`, idempotencyKey: key,
      text: `${title}\nHello ${assistant.name},\nClient: ${current.name}\nPhone: ${current.phone || 'Not provided'}\nProject: ${current.projectName}\nScheduled: ${when} (${zone})\n${current.followUpNote || ''}\nOpen CRM: ${url}`,
      html: notificationEmail({ brand: settings?.companyName, title, name: assistant.name, intro: type === 'overdue' ? 'This client is waiting for a follow-up. Please contact them and record the outcome.' : 'It is time to follow up with your client. Review your notes and contact them.', details, url, action: 'Open my follow-ups' }),
    })
    await ReminderEmail.updateOne({ _id: key }, { $set: { status: 'accepted', providerId: result?.id || result?.messageId || '', lastError: '' } })
  } catch (error) {
    await ReminderEmail.updateOne({ _id: key }, { $set: { status: 'failed', lastError: error.message.slice(0, 500) } })
    console.error('Follow-up email failed:', String(lead._id), error.message)
  }
}

async function sendFollowUpEmails(settings) {
  const now = new Date()
  if (settings?.notifyFollowUpDue === false && settings?.notifyOverdue === false) return
  const cursor = Lead.find({ assignedTo: { $ne: null }, archivedAt: null, status: { $nin: ['Closed', 'Sale Closed', 'Lost'] }, followUpAt: { $gte: new Date(+now - 86400000), $lte: new Date(+now + 300000) } }).cursor({ batchSize: 50 })
  for await (const lead of cursor) await sendReminder(lead, settings, now)
}
module.exports = { reminderType, sendReminder, sendFollowUpEmails }
