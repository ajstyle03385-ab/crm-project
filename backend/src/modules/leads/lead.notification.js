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

async function notifyNewLead({ lead, assistantId, settings }) {
  try {
    const frontendUrl = getFrontendUrl()
    const activeSettings = settings || (await Setting.findOne({ key: 'crm' }).catch(() => null))

    // 1. Send notification to assigned assistant if available
    let assistant = null
    if (assistantId) {
      assistant = await User.findById(assistantId).catch(() => null)
    }

    if (assistantId && !assistant?.email) await recordAssignmentEmail(lead, assistantId, 'missing_email')
    if (assistantId && activeSettings?.notifyNewLead === false) await recordAssignmentEmail(lead, assistantId, 'disabled')
    if (assistant && assistant.email && activeSettings?.notifyNewLead !== false) {
      const assistantPortalUrl = `${frontendUrl}/assistant`
      const leadDetails = buildLeadDetailsHtml(lead)

      const html = `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:600px;margin:auto;background:#ffffff;border:1px solid #e7e5e4;border-radius:16px;overflow:hidden;color:#1c1917">
          <div style="background:#171714;padding:24px 28px">
            <h1 style="color:#f59e0b;margin:0;font-size:20px;font-weight:bold">🔥 New Lead Assigned</h1>
            <p style="color:#a8a29e;margin:6px 0 0 0;font-size:13px">You have been assigned a new client inquiry.</p>
          </div>
          <div style="padding:24px 28px">
            <p style="font-size:15px;margin:0 0 16px 0">Hello <b>${escapeHtml(assistant.name || 'Assistant')}</b>,</p>
            <p style="font-size:14px;color:#44403c;margin:0 0 20px 0">A new lead has just been assigned to you. Please review the details below and contact the client as soon as possible:</p>
            
            <div style="background:#f5f5f4;border-radius:12px;padding:16px 20px;margin:16px 0">
              ${leadDetails}
            </div>

            <div style="margin:28px 0;text-align:center">
              <a href="${escapeHtml(assistantPortalUrl)}" style="display:inline-block;background:#f59e0b;color:#171714;padding:14px 28px;border-radius:12px;text-decoration:none;font-weight:bold;font-size:15px;box-shadow:0 2px 4px rgba(0,0,0,0.1)">Open Assistant Portal & Contact Lead</a>
            </div>

            <div style="border-top:1px solid #e7e5e4;padding-top:16px;margin-top:24px">
              <p style="font-size:12px;color:#a8a29e;margin:0">💡 <b>Quick Tip:</b> Contacting leads within the first 5 minutes increases conversion rates by over 70%!</p>
            </div>
          </div>
        </div>
      `

      await sendAssignmentEmail(lead, assistantId, {
        to: assistant.email,
        subject: `🔥 New Lead Assigned: ${lead.name} (${lead.projectName})`,
        html,
      }).catch((emailError) => {
        console.error(`Failed to send new lead email to assistant ${assistant.email}:`, emailError.message)
      })
    }

    // 2. Send notification to Admin if enabled
    if (activeSettings?.notifyAdminNewLead !== false) {
      let adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase()
      if (!adminEmail && activeSettings?.companyEmail) {
        adminEmail = String(activeSettings.companyEmail).trim().toLowerCase()
      }
      if (!adminEmail) {
        const superAdmin = await User.findOne({ role: 'super_admin' }).catch(() => null)
        if (superAdmin?.email) adminEmail = superAdmin.email
      }

      if (adminEmail) {
        const adminLeadsUrl = `${frontendUrl}/admin/leads`
        const leadDetails = buildLeadDetailsHtml(lead)
        const assignedName = assistant ? `${assistant.name} (@${assistant.username})` : 'Unassigned (No assistant available)'

        const html = `
          <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:600px;margin:auto;background:#ffffff;border:1px solid #e7e5e4;border-radius:16px;overflow:hidden;color:#1c1917">
            <div style="background:#171714;padding:24px 28px">
              <h1 style="color:#ffffff;margin:0;font-size:20px;font-weight:bold">📥 New CRM Lead Received</h1>
              <p style="color:#a8a29e;margin:6px 0 0 0;font-size:13px">A new inquiry has been captured in the CRM system.</p>
            </div>
            <div style="padding:24px 28px">
              <p style="font-size:15px;margin:0 0 16px 0">Hello <b>Administrator</b>,</p>
              
              <div style="background:#f5f5f4;border-radius:12px;padding:16px 20px;margin:16px 0">
                <p style="margin:0 0 12px 0;font-size:14px;color:#1c1917"><b>Assignment Status:</b> <span style="background:${assistant ? '#dcfce7' : '#fee2e2'};color:${assistant ? '#166534' : '#991b1b'};padding:3px 8px;border-radius:6px;font-weight:bold;font-size:12px">${escapeHtml(assignedName)}</span></p>
                ${leadDetails}
              </div>

              <div style="margin:28px 0;text-align:center">
                <a href="${escapeHtml(adminLeadsUrl)}" style="display:inline-block;background:#171714;color:#ffffff;padding:14px 28px;border-radius:12px;text-decoration:none;font-weight:bold;font-size:15px">View All Leads in Admin Panel</a>
              </div>
            </div>
          </div>
        `

        await emailService.sendEmail({
          to: adminEmail,
          subject: `📥 New Lead: ${lead.name} - ${lead.projectName}`,
          html,
        }).catch((emailError) => {
          console.error(`Failed to send new lead email to admin ${adminEmail}:`, emailError.message)
        })
      }
    }
  } catch (error) {
    console.error('Lead notification workflow error:', error.message)
  }
}

async function notifyLeadAssigned({ lead, assistantId }) {
  try {
    if (!assistantId) return
    const assistant = await User.findById(assistantId).catch(() => null)
    if (!assistant || !assistant.email) {
      await recordAssignmentEmail(lead, assistantId, 'missing_email')
      return
    }

    const frontendUrl = getFrontendUrl()
    const assistantPortalUrl = `${frontendUrl}/assistant`
    const leadDetails = buildLeadDetailsHtml(lead)

    const html = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:600px;margin:auto;background:#ffffff;border:1px solid #e7e5e4;border-radius:16px;overflow:hidden;color:#1c1917">
        <div style="background:#171714;padding:24px 28px">
          <h1 style="color:#f59e0b;margin:0;font-size:20px;font-weight:bold">📋 Lead Assigned to You</h1>
          <p style="color:#a8a29e;margin:6px 0 0 0;font-size:13px">An administrator assigned a lead directly to your account.</p>
        </div>
        <div style="padding:24px 28px">
          <p style="font-size:15px;margin:0 0 16px 0">Hello <b>${escapeHtml(assistant.name || 'Assistant')}</b>,</p>
          <p style="font-size:14px;color:#44403c;margin:0 0 20px 0">The following lead has been assigned to you. Please review their details and update the lead activity in your portal:</p>
          
          <div style="background:#f5f5f4;border-radius:12px;padding:16px 20px;margin:16px 0">
            ${leadDetails}
          </div>

          <div style="margin:28px 0;text-align:center">
            <a href="${escapeHtml(assistantPortalUrl)}" style="display:inline-block;background:#f59e0b;color:#171714;padding:14px 28px;border-radius:12px;text-decoration:none;font-weight:bold;font-size:15px">Open Lead in Assistant Portal</a>
          </div>
        </div>
      </div>
    `

    await sendAssignmentEmail(lead, assistantId, {
      to: assistant.email,
      subject: `📋 Lead Assigned: ${lead.name} (${lead.projectName})`,
      html,
    }).catch((emailError) => {
      console.error(`Failed to send lead assignment email to assistant ${assistant.email}:`, emailError.message)
    })
  } catch (error) {
    console.error('Lead assignment notification workflow error:', error.message)
  }
}

module.exports = {
  buildLeadDetailsHtml,
  notifyLeadAssigned,
  notifyNewLead,
}
