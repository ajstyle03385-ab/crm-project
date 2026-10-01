const nodemailer = require('nodemailer')
const { randomUUID } = require('crypto')

let cachedTransporter = null

function getTransporter() {
  const user = String(process.env.SMTP_USER || process.env.GMAIL_USER || '').trim()
  const pass = String(process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim()
  if (!user || !pass) return null

  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      ...(process.env.SMTP_HOST ? {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true',
        requireTLS: process.env.SMTP_SECURE !== 'true',
      } : { service: 'gmail' }),
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
      auth: { user, pass },
    })
  }
  return { transporter: cachedTransporter, user }
}

async function sendEmail({ to, subject, html, text, idempotencyKey = randomUUID() }) {
  const smtp = getTransporter()
  const from = String(process.env.EMAIL_FROM || (smtp ? `Nexora CRM <${smtp.user}>` : '')).trim().replace(/^<([^<>\s]+@[^<>\s]+)>$/, '$1')

  const apiKey = String(process.env.RESEND_API_KEY || '').trim()
  // Prefer HTTPS when configured: hosting providers can block SMTP ports.
  if (!apiKey && smtp) {
    const result = await smtp.transporter.sendMail({
      from,
      to,
      subject,
      html,
      text,
    })
    if (result.rejected?.length || !result.accepted?.length) throw new Error('SMTP server did not accept the recipient')
    return result
  }

  if (!apiKey || !from) throw new Error('Email service is not configured')

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ from, to: [to], subject, html, text }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      if ((response.status === 429 || response.status >= 500) && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * (2 ** attempt)))
        continue
      }
      throw new Error(`Email provider rejected request (${response.status}): ${data.message || 'Unable to send email'}`)
    }
    return data
  }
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
