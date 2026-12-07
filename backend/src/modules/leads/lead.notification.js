const { notificationEmail } = require('../notifications/email.template')
const User = require('../../models/User.model')
const Lead = require('../../models/Lead.model')
const Setting = require('../../models/Setting.model')
const emailService = require('../auth/email.service')
const { escapeHtml } = emailService

async function recordAssignmentEmail(lead, assistantId, status) {
  if (!lead._id) return
  await Lead.updateOne({ _id: lead._id, assignedTo: assistantId }, {
    $set: { assignmentEmailStatus: status, assignmentEmailUpdatedAt: new Date() },
  }).catch((error) => console.error('Unable to record assignment email status:', error.message))
}

async function sendAssignmentEmail(lead, assistantId, message) {
  await recordAssignmentEmail(lead, assistantId, 'sending')
  try {
    await emailService.sendEmail(message)
    await recordAssignmentEmail(lead, assistantId, 'accepted')
  } catch (error) {
    await recordAssignmentEmail(lead, assistantId, 'failed')
    throw error
  }
}

function getFrontendUrl() {
  const urls = String(process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  return urls[0] || 'http://localhost:5173'
}

function formatTime(date) {
  return new Date(date || Date.now()).toLocaleString('en-PK', {
    timeZone: process.env.CRM_TIMEZONE || 'Asia/Karachi',
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function buildLeadDetailsHtml(lead) {
  const phone = lead.phone ? `<a href="tel:${escapeHtml(lead.phone)}" style="color:#0284c7;text-decoration:none;font-weight:bold">${escapeHtml(lead.phone)}</a>` : '<span style="color:#a8a29e">Not provided</span>'
  const email = lead.email ? `<a href="mailto:${escapeHtml(lead.email)}" style="color:#0284c7;text-decoration:none;font-weight:bold">${escapeHtml(lead.email)}</a>` : '<span style="color:#a8a29e">Not provided</span>'

  return `
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
      <tbody>
        <tr style="border-bottom:1px solid #e7e5e4">
          <td style="padding:10px 0;color:#78716c;font-weight:600;width:140px">Client Name:</td>
          <td style="padding:10px 0;color:#1c1917;font-weight:bold">${escapeHtml(lead.name || 'Anonymous')}</td>
        </tr>
        <tr style="border-bottom:1px solid #e7e5e4">
          <td style="padding:10px 0;color:#78716c;font-weight:600">Phone:</td>
          <td style="padding:10px 0;color:#1c1917">${phone}</td>
        </tr>
        <tr style="border-bottom:1px solid #e7e5e4">
          <td style="padding:10px 0;color:#78716c;font-weight:600">Email:</td>
          <td style="padding:10px 0;color:#1c1917">${email}</td>
        </tr>
        <tr style="border-bottom:1px solid #e7e5e4">
          <td style="padding:10px 0;color:#78716c;font-weight:600">Project:</td>
          <td style="padding:10px 0;color:#1c1917;font-weight:bold">${escapeHtml(lead.projectName || 'General Inquiry')}</td>
        </tr>
        ${lead.propertyType ? `
        <tr style="border-bottom:1px solid #e7e5e4">
          <td style="padding:10px 0;color:#78716c;font-weight:600">Property Type:</td>
          <td style="padding:10px 0;color:#1c1917">${escapeHtml(lead.propertyType)}</td>
        </tr>` : ''}
        ${lead.budget ? `
        <tr style="border-bottom:1px solid #e7e5e4">
          <td style="padding:10px 0;color:#78716c;font-weight:600">Budget:</td>
          <td style="padding:10px 0;color:#1c1917">${escapeHtml(lead.budget)}</td>
        </tr>` : ''}
        <tr style="border-bottom:1px solid #e7e5e4">
          <td style="padding:10px 0;color:#78716c;font-weight:600">Source:</td>
          <td style="padding:10px 0;color:#1c1917"><span style="background:#fef3c7;color:#92400e;padding:3px 8px;border-radius:6px;font-size:12px;font-weight:bold">${escapeHtml(lead.source || 'CRM')}</span></td>
        </tr>
        ${lead.message ? `
        <tr style="border-bottom:1px solid #e7e5e4">
          <td style="padding:10px 0;color:#78716c;font-weight:600;vertical-align:top">Message / Notes:</td>
          <td style="padding:10px 0;color:#44403c;white-space:pre-wrap">${escapeHtml(lead.message)}</td>
        </tr>` : ''}
        <tr>
          <td style="padding:10px 0;color:#78716c;font-weight:600">Received At:</td>
          <td style="padding:10px 0;color:#78716c">${escapeHtml(formatTime(lead.createdAt))}</td>
        </tr>
      </tbody>
    </table>
  `
}

function leadMessage(lead, name, title, intro, path, brand) {
  const url = `${getFrontendUrl().replace(/\/$/, '')}${path}`
  return {
    subject: `${title}: ${lead.name} (${lead.projectName})`,
    text: `${title}\nHello ${name},\n${intro}\nClient: ${lead.name}\nPhone: ${lead.phone || 'Not provided'}\nEmail: ${lead.email || 'Not provided'}\nProject: ${lead.projectName}\nOpen CRM: ${url}`,
    html: notificationEmail({ brand, name, title, intro, details: buildLeadDetailsHtml(lead), url, action: path === '/assistant' ? 'Open assistant portal' : 'View leads' }),
  }
}

async function notifyNewLead({ lead, assistantId, settings }) {
  try {
    const activeSettings = settings || await Setting.findOne({ key: 'crm' })
    const assistant = assistantId ? await User.findById(assistantId) : null
    if (assistantId && !assistant?.email) await recordAssignmentEmail(lead, assistantId, 'missing_email')
    if (assistantId && activeSettings?.notifyNewLead === false) await recordAssignmentEmail(lead, assistantId, 'disabled')
    if (assistant?.email && assistant.isActive !== false && activeSettings?.notifyNewLead !== false) {
      await sendAssignmentEmail(lead, assistantId, { to: assistant.email, ...leadMessage(lead, assistant.name || 'Assistant', 'New Lead Assigned', 'A new client inquiry is assigned to you. Review the details and make your first contact.', '/assistant', activeSettings?.companyName) })
        .catch(error => console.error('Failed to send new lead email to assistant:', error.message))
    }
    if (activeSettings?.notifyAdminNewLead !== false) {
      // The administrator's own account email (editable in Settings) wins, so one address receives every alert.
      const accountEmail = (await User.findOne({ role: 'super_admin', isActive: { $ne: false } }))?.email
      const adminEmail = String(accountEmail || process.env.ADMIN_EMAIL || activeSettings?.companyEmail || '').trim()
      if (adminEmail) await emailService.sendEmail({ to: adminEmail, ...leadMessage(lead, 'Administrator', 'New Lead', assistant ? `Assigned to ${assistant.name} (@${assistant.username}).` : 'This lead is unassigned. Please review availability in your team.', '/leads', activeSettings?.companyName) })
        .catch(error => console.error('Failed to send new lead email to admin:', error.message))
    }
  } catch (error) { console.error('Lead notification workflow error:', error.message) }
}

async function notifyLeadAssigned({ lead, assistantId }) {
  try {
    if (!assistantId) return
    const assistant = await User.findById(assistantId)
    if (!assistant?.email || assistant.isActive === false) {
      await recordAssignmentEmail(lead, assistantId, 'missing_email')
      return
    }
    const settings = await Setting.findOne({ key: 'crm' })
    if (settings?.notifyNewLead === false) {
      await recordAssignmentEmail(lead, assistantId, 'disabled')
      return
    }
    await sendAssignmentEmail(lead, assistantId, { to: assistant.email, ...leadMessage(lead, assistant.name || 'Assistant', 'Lead Assigned', 'An administrator assigned this client to you. Review their details and record your next action.', '/assistant', settings?.companyName) })
  } catch (error) { console.error('Failed to send lead assignment email:', error.message) }
}
module.exports = { buildLeadDetailsHtml, notifyLeadAssigned, notifyNewLead }
