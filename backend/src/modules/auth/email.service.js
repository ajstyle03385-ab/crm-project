const nodemailer = require('nodemailer')

let cachedTransporter = null

function getTransporter() {
  const user = String(process.env.SMTP_USER || process.env.GMAIL_USER || '').trim()
  const pass = String(process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim()
  if (!user || !pass) return null

  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass },
    })
  }
  return { transporter: cachedTransporter, user }
}

async function sendEmail({ to, subject, html }) {
  const smtp = getTransporter()
  const from = String(process.env.EMAIL_FROM || (smtp ? `Nexora CRM <${smtp.user}>` : '')).trim()

  if (smtp) {
    return smtp.transporter.sendMail({
      from,
      to,
      subject,
      html,
    })
  }

  const apiKey = String(process.env.RESEND_API_KEY || '')
  if (!apiKey || !from) throw new Error('Email service is not configured')

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.message || 'Unable to send password recovery email')
  return data
}

async function sendPasswordResetEmail({ email, name, resetUrl }) {
  return sendEmail({
    to: email,
    subject: 'Reset your CRM admin password',
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#292524"><h2>Password reset requested</h2><p>Hello ${escapeHtml(name || 'Admin')},</p><p>Use the button below to set a new CRM admin password. This single-use link expires in 15 minutes.</p><p style="margin:28px 0"><a href="${escapeHtml(resetUrl)}" style="background:#171714;color:white;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold">Reset admin password</a></p><p>If you did not request this, ignore this email. Your current password remains unchanged.</p></div>`,
  })
}

async function sendAdminLoginAlert({ email, name, time, ipAddress, browser }) {
  return sendEmail({
    to: email,
    subject: 'New login to your CRM admin account',
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#292524"><h2>New admin login detected</h2><p>Hello ${escapeHtml(name || 'Admin')},</p><p>Your CRM administrator account was successfully signed in.</p><div style="background:#f5f5f4;border-radius:12px;padding:16px;margin:20px 0"><p><b>Time:</b> ${escapeHtml(time)}</p><p><b>IP address:</b> ${escapeHtml(ipAddress || 'Unavailable')}</p><p><b>Browser/device:</b> ${escapeHtml(browser || 'Unavailable')}</p></div><p>If this was you, no action is needed. If you do not recognize this login, reset your password immediately.</p></div>`,
  })
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character])
}

module.exports = { escapeHtml, sendAdminLoginAlert, sendEmail, sendPasswordResetEmail }
