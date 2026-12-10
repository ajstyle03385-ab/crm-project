const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const crypto = require('crypto')
const User = require('../../models/User.model')
const Setting = require('../../models/Setting.model')
const SecurityEvent = require('../../models/SecurityEvent.model')
const { getAdminByIdentifier, getAdminByUsername, saveAdmin } = require('./admin.store')
const { sendAdminLoginAlert, sendPasswordResetEmail } = require('./email.service')
const { revokeUserSessions } = require('../notifications/notification.hub')

const cookieName = 'crm_admin_token'

async function recordSecurityEvent(event) {
  try { await SecurityEvent.create(event) } catch (error) { console.error('Unable to record admin security event:', error.message) }
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  }
}

function createToken(admin) {
  return jwt.sign(
    {
      role: admin.role,
      tokenVersion: admin.tokenVersion,
    },
    process.env.JWT_SECRET,
    {
      subject: admin.id,
      expiresIn: '8h',
    },
  )
}

async function login(request, response, next) {
  try {
    const identifier = String(request.body.username || request.body.email || '').trim().toLowerCase()
    const password = String(request.body.password || '')

    if (!identifier || !password) {
      return response.status(400).json({
        success: false,
        message: 'Username or email and password are required',
      })
    }

    const admin = await getAdminByIdentifier(identifier)
    const correctPassword = admin
      ? await bcrypt.compare(password, admin.passwordHash)
      : false

    if (!admin || !correctPassword) {
      await recordSecurityEvent({ event: 'login_failed', role: 'admin', username: identifier || 'unknown', ipAddress: request.ip, userAgent: request.get('user-agent') || 'Unavailable' })
      return response.status(401).json({
        success: false,
        message: 'Invalid admin username/email or password',
      })
    }

    await recordSecurityEvent({ event: 'login_success', role: 'admin', username: admin.username, userId: admin.id, ipAddress: request.ip, userAgent: request.get('user-agent') || 'Unavailable' })
    response.cookie(cookieName, createToken(admin), cookieOptions())
    if (admin.email && admin.accountSetupCompleted) {
      const time = new Date().toLocaleString('en-PK', { timeZone: process.env.CRM_TIMEZONE || 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'medium' })
      void sendAdminLoginAlert({
        email: admin.email,
        name: admin.name,
        time,
        ipAddress: request.ip,
        browser: request.get('user-agent'),
      }).catch((emailError) => console.error('Admin login alert email failed:', emailError.message))
    }
    return response.json({
      success: true,
      user: {
        id: admin.id,
        name: admin.name,
        username: admin.username,
        email: admin.email || '',
        phone: admin.phone || '',
        accountSetupCompleted: Boolean(admin.accountSetupCompleted),
        role: admin.role,
      },
    })
  } catch (error) {
    return next(error)
  }
}

function me(request, response) {
  return response.json({
    success: true,
    user: request.admin,
  })
}

function logout(_request, response) {
  response.clearCookie(cookieName, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  })
  return response.json({
    success: true,
    message: 'Logged out successfully',
  })
}

async function changePassword(request, response, next) {
  try {
    const username = String(request.body.username || '').trim().toLowerCase()
    const currentPassword = String(request.body.currentPassword || '')
    const newPassword = String(request.body.newPassword || '')

    if (!username || !currentPassword || !newPassword) {
      return response.status(400).json({
        success: false,
        message: 'All password fields are required',
      })
    }

    if (newPassword.length < 8) {
      return response.status(400).json({
        success: false,
        message: 'New password must contain at least 8 characters',
      })
    }

    const admin = await getAdminByUsername(username)
    const correctPassword = admin
      ? await bcrypt.compare(currentPassword, admin.passwordHash)
      : false

    if (!admin || !correctPassword) {
      return response.status(401).json({
        success: false,
        message: 'Current admin credentials are incorrect',
      })
    }

    admin.passwordHash = await bcrypt.hash(newPassword, 12)
    admin.tokenVersion += 1
    admin.updatedAt = new Date().toISOString()
    await saveAdmin(admin)
    revokeUserSessions(admin.id, admin.tokenVersion)
    response.clearCookie(cookieName, { path: '/' })

    return response.json({
      success: true,
      message: 'Admin password changed successfully',
    })
  } catch (error) {
    return next(error)
  }
}

async function updateAccount(request, response, next) {
  try {
    const username = typeof request.body.username === 'string' ? request.body.username.trim().toLowerCase() : ''
    const currentPassword = typeof request.body.currentPassword === 'string' ? request.body.currentPassword : ''
    const newPassword = request.body.newPassword ?? ''
    if (!/^[a-z0-9_.-]{3,40}$/.test(username)) return response.status(400).json({ success: false, message: 'Username must contain 3–40 letters, numbers, dots, dashes or underscores' })
    const email = typeof request.body.email === 'string' ? request.body.email.trim().toLowerCase() : null
    if (!currentPassword) return response.status(400).json({ success: false, message: 'Current password is required' })
    if (email !== null && (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254)) return response.status(400).json({ success: false, message: 'Enter a valid email address' })
    if (typeof newPassword !== 'string' || (newPassword && (newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72))) return response.status(400).json({ success: false, message: 'New password must contain at least 8 characters and at most 72 bytes' })
    const admin = await User.findOne({ _id: request.admin.id, isActive: true, role: { $in: ['super_admin', 'admin'] } }).select('+passwordHash')
    if (!admin || !(await bcrypt.compare(currentPassword, admin.passwordHash))) return response.status(401).json({ success: false, message: 'Current password is incorrect' })
    const emailChanged = email !== null && email !== (admin.email || '')
    if (username === admin.username && !newPassword && !emailChanged) return response.status(400).json({ success: false, message: 'Enter a different username, email or a new password' })
    if (await User.exists({ username, _id: { $ne: admin._id } })) return response.status(409).json({ success: false, message: 'This username is already in use' })
    const updates = { username, passwordResetTokenHash: '', passwordResetExpiresAt: null }
    if (emailChanged) updates.email = email
    if (newPassword) updates.passwordHash = await bcrypt.hash(newPassword, 12)
    // Prevent a concurrent password reset or account update from being overwritten.
    const updated = await User.findOneAndUpdate(
      { _id: admin._id, tokenVersion: admin.tokenVersion, passwordHash: admin.passwordHash, isActive: true },
      { $set: updates, $inc: { tokenVersion: 1 } },
      { returnDocument: 'after', runValidators: true },
    )
    if (!updated) return response.status(409).json({ success: false, message: 'Your account changed. Sign in again and retry.' })
    revokeUserSessions(updated.id, updated.tokenVersion)
    response.cookie(cookieName, createToken(updated), cookieOptions())
    return response.json({
      success: true,
      message: 'Account updated successfully. Other sessions have been signed out.',
      user: { id: updated.id, name: updated.name, username: updated.username, email: updated.email || '', phone: updated.phone || '', role: updated.role, accountSetupCompleted: Boolean(updated.accountSetupCompleted) },
    })
  } catch (error) {
    if (error.code === 11000) return response.status(409).json({ success: false, message: 'This username is already in use' })
    return next(error)
  }
}

async function requestPasswordReset(request, response, next) {
  try {
    const identifier = String(request.body.username || request.body.email || '').trim().toLowerCase()
    const genericMessage = 'If the administrator account is configured, a password reset link has been sent.'
    if (!identifier) return response.status(400).json({ success: false, message: 'Admin username or email is required' })
    const admin = await getAdminByIdentifier(identifier)
    if (!admin?.email) return response.json({ success: true, message: genericMessage })

    const token = crypto.randomBytes(32).toString('hex')
    admin.passwordResetTokenHash = crypto.createHash('sha256').update(token).digest('hex')
    admin.passwordResetExpiresAt = new Date(Date.now() + 15 * 60 * 1000)
    await admin.save()

    const frontendUrl = String(process.env.FRONTEND_URL || process.env.PUBLIC_API_URL || `${request.protocol}://${request.get('host')}`).split(',')[0].replace(/\/$/, '')
    const resetUrl = `${frontendUrl}/admin/login?resetToken=${encodeURIComponent(token)}`
    try {
      await sendPasswordResetEmail({ email: admin.email, name: admin.name, resetUrl })
    } catch (emailError) {
      admin.passwordResetTokenHash = ''
      admin.passwordResetExpiresAt = null
      await admin.save()
      if (process.env.NODE_ENV !== 'production') return response.status(503).json({ success: false, message: `${emailError.message}. Configure RESEND_API_KEY and EMAIL_FROM.` })
      console.error('Admin password reset email failed:', emailError.message)
    }
    return response.json({ success: true, message: genericMessage })
  } catch (error) { return next(error) }
}

async function resetPassword(request, response, next) {
  try {
    const token = String(request.body.token || '')
    const newPassword = String(request.body.newPassword || '')
    if (!token || newPassword.length < 8) return response.status(400).json({ success: false, message: 'A valid reset link and an 8-character password are required' })
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const admin = await User.findOne({
      role: { $in: ['super_admin', 'admin'] }, isActive: true,
      passwordResetTokenHash: tokenHash, passwordResetExpiresAt: { $gt: new Date() },
    }).select('+passwordHash +passwordResetTokenHash +passwordResetExpiresAt')
    if (!admin) return response.status(400).json({ success: false, message: 'This password reset link is invalid or has expired' })
    admin.passwordHash = await bcrypt.hash(newPassword, 12)
    admin.passwordResetTokenHash = ''
    admin.passwordResetExpiresAt = null
    admin.tokenVersion += 1
    await admin.save()
    revokeUserSessions(admin.id, admin.tokenVersion)
    response.clearCookie(cookieName, { path: '/' })
    return response.json({ success: true, message: 'Password reset successfully. Sign in with your new password.' })
  } catch (error) { return next(error) }
}

async function completeAccountSetup(request, response, next) {
  try {
    const name = String(request.body.name || '').trim()
    const username = String(request.body.username || '').trim().toLowerCase()
    const email = String(request.body.email || '').trim().toLowerCase()
    const phone = String(request.body.phone || '').trim()
    const companyName = String(request.body.companyName || '').trim()
    const currentPassword = String(request.body.currentPassword || '')
    const newPassword = String(request.body.newPassword || '')
    if (!name || !username || !email || !phone || !companyName || !currentPassword || !newPassword) return response.status(400).json({ success: false, message: 'All account setup fields are required' })
    if (!/^\S+@\S+\.\S+$/.test(email)) return response.status(400).json({ success: false, message: 'Enter a valid admin email address' })
    if (!/^[+0-9()\-\s]{7,20}$/.test(phone)) return response.status(400).json({ success: false, message: 'Enter a valid phone number' })
    if (!/^[a-z0-9_.-]{3,40}$/.test(username)) return response.status(400).json({ success: false, message: 'Username must contain 3–40 letters, numbers, dots, dashes or underscores' })
    if (newPassword.length < 8) return response.status(400).json({ success: false, message: 'New password must contain at least 8 characters' })
    const admin = await User.findById(request.admin.id).select('+passwordHash')
    if (!admin || admin.accountSetupCompleted) return response.status(409).json({ success: false, message: 'Initial account setup has already been completed' })
    if (!(await bcrypt.compare(currentPassword, admin.passwordHash))) return response.status(401).json({ success: false, message: 'Current default password is incorrect' })
    const usernameTaken = await User.exists({ username, _id: { $ne: admin._id } })
    if (usernameTaken) return response.status(409).json({ success: false, message: 'This username is already in use' })

    admin.name = name
    admin.username = username
    admin.email = email
    admin.phone = phone
    admin.passwordHash = await bcrypt.hash(newPassword, 12)
    admin.accountSetupCompleted = true
    admin.tokenVersion += 1
    await admin.save()
    const settings = await Setting.findOneAndUpdate(
      { key: 'crm' },
      { $set: { companyName, companyEmail: email, companyPhone: phone }, $setOnInsert: { key: 'crm' } },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
    )
    response.cookie(cookieName, createToken(admin), cookieOptions())
    void sendAdminLoginAlert({
      email: admin.email,
      name: admin.name,
      time: new Date().toLocaleString('en-PK', { timeZone: process.env.CRM_TIMEZONE || 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'medium' }),
      ipAddress: request.ip,
      browser: request.get('user-agent'),
    }).catch((emailError) => console.error('Initial admin login alert email failed:', emailError.message))
    return response.json({
      success: true,
      message: 'Company and administrator account setup completed successfully',
      settings,
      user: { id: admin.id, name: admin.name, username: admin.username, email: admin.email, phone: admin.phone, role: admin.role, accountSetupCompleted: true },
    })
  } catch (error) { return next(error) }
}

module.exports = {
  updateAccount,
  changePassword,
  login,
  logout,
  me,
  requestPasswordReset,
  resetPassword,
  completeAccountSetup,
}
