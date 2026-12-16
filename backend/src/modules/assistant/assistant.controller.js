const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const Lead = require('../../models/Lead.model')
const User = require('../../models/User.model')
const Setting = require('../../models/Setting.model')
const SecurityEvent = require('../../models/SecurityEvent.model')
const { lockSettings, staleLeadFilter } = require('../leads/lead.discipline')
const { compactProjection, hydrateMissingPhones, serializeCompactLead } = require('../leads/lead.query')

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  maxAge: 8 * 60 * 60 * 1000,
  path: '/',
}

async function recordSecurityEvent(event) {
  try { await SecurityEvent.create(event) } catch (error) { console.error('Unable to record assistant security event:', error.message) }
}

async function login(request, response, next) {
  try {
    const username = String(request.body.username || '').trim().toLowerCase()
    const password = String(request.body.password || '')
    const user = await User.findOne({ username, role: 'agent', isActive: true }).select('+passwordHash')
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      await recordSecurityEvent({ event: 'login_failed', role: 'assistant', username: username || 'unknown', ipAddress: request.ip, userAgent: request.get('user-agent') || 'Unavailable' })
      return response.status(401).json({ success: false, message: 'Invalid assistant username or password' })
    }
    await recordSecurityEvent({ event: 'login_success', role: 'assistant', username: user.username, userId: user.id, ipAddress: request.ip, userAgent: request.get('user-agent') || 'Unavailable' })
    const token = jwt.sign({ role: 'agent', tokenVersion: user.tokenVersion }, process.env.JWT_SECRET, { subject: user.id, expiresIn: '8h' })
    response.cookie('crm_assistant_token', token, cookieOptions)
    return response.json({ success: true, user: { id: user.id, name: user.name, username: user.username, role: user.role } })
  } catch (error) {
    return next(error)
  }
}

function me(request, response) {
  return response.json({ success: true, user: request.assistant })
}

function logout(_request, response) {
  response.clearCookie('crm_assistant_token', { ...cookieOptions, maxAge: undefined })
  return response.json({ success: true, message: 'Logged out successfully' })
}

async function listAssignedLeads(request, response, next) {
  try {
    const leads = await Lead.find({ assignedTo: request.assistant.id, archivedAt: null }).sort({ createdAt: -1 })
    return response.json({ success: true, leads })
  } catch (error) {
    return next(error)
  }
}

async function requireAssignedLead(request, response, next) {
  try {
    const belongsToAssistant = await Lead.exists({ _id: request.params.id, assignedTo: request.assistant.id })
    if (!belongsToAssistant) return response.status(403).json({ success: false, message: 'This lead is not assigned to you' })
    return next()
  } catch (error) {
    return next(error)
  }
}

const STALE_PAGE_SIZE = 20

async function listStaleLeads(request, response, next) {
  try {
    const settings = await Setting.findOne({ key: 'crm' }).lean()
    const { enabled, days, pausedUntil } = lockSettings(settings)
    if (!enabled) return response.json({ success: true, enabled, days, leads: [], total: 0, page: 1, pages: 1 })
    const filter = staleLeadFilter({ assistantId: request.assistant.id, days })
    const total = await Lead.countDocuments(filter)
    // Paused: no lock, only the count for a warning that it will lock again.
    if (pausedUntil) return response.json({ success: true, enabled, days, pausedUntil, leads: [], total, page: 1, pages: 1, pageSize: STALE_PAGE_SIZE })
    const pages = Math.max(1, Math.ceil(total / STALE_PAGE_SIZE))
    const page = Math.min(pages, Math.max(1, Math.trunc(Number(request.query.page)) || 1))
    const leads = await Lead.find(filter, compactProjection).sort({ createdAt: 1, _id: 1 }).skip((page - 1) * STALE_PAGE_SIZE).limit(STALE_PAGE_SIZE).lean()
    await hydrateMissingPhones(leads)
    return response.json({ success: true, enabled, days, leads: leads.map(serializeCompactLead), total, page, pages, pageSize: STALE_PAGE_SIZE })
  } catch (error) {
    return next(error)
  }
}

async function getAssistantSettings(_request, response, next) {
  try {
    const settings = await Setting.findOne({ key: 'crm' })
    return response.json({
      success: true,
      settings: {
        notifyNewLead: settings?.notifyNewLead !== false,
        notifyFollowUpDue: settings?.notifyFollowUpDue !== false,
        notifyOverdue: settings?.notifyOverdue !== false,
        followUpReminderHours: settings?.followUpReminderHours || 24,
        defaultCommissionPercent: settings?.defaultCommissionPercent || 0,
        requirePaymentStatus: settings?.requirePaymentStatus !== false,
        staleLockEnabled: lockSettings(settings).enabled,
        staleLockDays: lockSettings(settings).days,
        staleLockPausedUntil: lockSettings(settings).pausedUntil,
      },
    })
  } catch (error) {
    return next(error)
  }
}

module.exports = { listStaleLeads, getAssistantSettings, listAssignedLeads, login, logout, me, requireAssignedLead }
