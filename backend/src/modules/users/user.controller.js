const bcrypt = require('bcryptjs')
const { currentAppVersion } = require('../../config/appVersion')
const User = require('../../models/User.model')
const Lead = require('../../models/Lead.model')
const SecurityEvent = require('../../models/SecurityEvent.model')
const Project = require('../../models/Project.model')
const { isValidObjectId } = require('mongoose')
const { revokeUserSessions } = require('../notifications/notification.hub')

async function listAssistants(request, response, next) {
  try {
    const users = await User.find({ role: 'agent' }).sort({ createdAt: -1 })
    if (request.query?.view === 'options' || !users.length) return response.json({ success: true, users, currentAppVersion: currentAppVersion() })
    const userIds = users.map((user) => user._id)
    const sevenDaysAgo = new Date(Date.now() - (7 * 24 * 60 * 60 * 1000))
    const [leadActivity, lastLogins] = await Promise.all([
      Lead.aggregate([
        { $match: { 'interactionHistory.updatedById': { $in: userIds } } },
        { $project: { archivedAt: 1, interactionHistory: { $filter: { input: '$interactionHistory', as: 'activity', cond: { $in: ['$$activity.updatedById', userIds] } } } } },
        { $unwind: '$interactionHistory' },
        { $match: { 'interactionHistory.updatedById': { $in: userIds } } },
        { $group: {
          _id: '$interactionHistory.updatedById',
          lastLeadActivityAt: { $max: '$interactionHistory.contactedAt' },
          totalUpdates: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$archivedAt', null] }, null] }, 1, 0] } },
          updatesLast7Days: {
            $sum: { $cond: [{ $gte: ['$interactionHistory.contactedAt', sevenDaysAgo] }, 1, 0] },
          },
        } },
      ]),
      SecurityEvent.aggregate([
        { $match: { userId: { $in: userIds }, role: 'assistant', event: 'login_success' } },
        { $group: { _id: '$userId', lastLoginAt: { $max: '$createdAt' } } },
      ]),
    ])
    const activityByUser = new Map(leadActivity.map((item) => [String(item._id), item]))
    const loginByUser = new Map(lastLogins.map((item) => [String(item._id), item.lastLoginAt]))
    const enrichedUsers = users.map((user) => {
      const serialized = user.toJSON()
      const activity = activityByUser.get(user.id)
      const lastLoginAt = loginByUser.get(user.id) || null
      const lastLeadActivityAt = activity?.lastLeadActivityAt || null
      const timestamps = [lastLoginAt, lastLeadActivityAt].filter(Boolean).map((value) => new Date(value).getTime())
      return {
        ...serialized,
        lastLoginAt,
        lastLeadActivityAt,
        lastActivityAt: timestamps.length ? new Date(Math.max(...timestamps)) : null,
        updatesLast7Days: activity?.updatesLast7Days || 0,
        totalUpdates: activity?.totalUpdates || 0,
      }
    })
    return response.json({ success: true, users: enrichedUsers, currentAppVersion: currentAppVersion() })
  } catch (error) {
    return next(error)
  }
}

async function createAssistant(request, response, next) {
  try {
    const name = String(request.body.name || '').trim()
    const username = String(request.body.username || '').trim().toLowerCase()
    const email = String(request.body.email || '').trim().toLowerCase()
    const phone = String(request.body.phone || '').trim()
    const password = String(request.body.password || '')

    if (!name || !username || password.length < 8) {
      return response.status(400).json({ success: false, message: 'Name, username and an 8-character password are required' })
    }
    if (!/^[a-z0-9_.-]{3,40}$/.test(username)) return response.status(400).json({ success: false, message: 'Username must contain 3-40 letters, numbers, dots, dashes or underscores' })
    if (email && !/^\S+@\S+\.\S+$/.test(email)) {
      return response.status(400).json({ success: false, message: 'Please enter a valid email address' })
    }
    if (await User.exists({ username })) {
      return response.status(409).json({ success: false, message: 'This username is already in use' })
    }
    const user = await User.create({
      name,
      username,
      email,
      phone,
      passwordHash: await bcrypt.hash(password, 12),
      role: 'agent',
      isActive: true,
    })
    return response.status(201).json({ success: true, message: 'Assistant account created', user })
  } catch (error) {
    return next(error)
  }
}

async function updateAssistant(request, response, next) {
  try {
    const set = {}
    if (Object.hasOwn(request.body, 'username')) {
      const username = typeof request.body.username === 'string' ? request.body.username.trim().toLowerCase() : ''
      if (!/^[a-z0-9_.-]{3,40}$/.test(username)) return response.status(400).json({ success: false, message: 'Username must contain 3-40 letters, numbers, dots, dashes or underscores' })
      if (await User.exists({ username, _id: { $ne: request.params.id } })) return response.status(409).json({ success: false, message: 'This username is already in use' })
      set.username = username
    }
    if (Object.hasOwn(request.body, 'name') && (typeof request.body.name !== 'string' || !request.body.name.trim())) return response.status(400).json({ success: false, message: 'Full name is required' })
    if (typeof request.body.name === 'string' && request.body.name.trim()) {
      set.name = request.body.name.trim()
    }
    if (typeof request.body.email === 'string') {
      const email = request.body.email.trim().toLowerCase()
      if (email && !/^\S+@\S+\.\S+$/.test(email)) {
        return response.status(400).json({ success: false, message: 'Please enter a valid email address' })
      }
      set.email = email
    }
    if (typeof request.body.phone === 'string') {
      set.phone = request.body.phone.trim()
    }
    if (typeof request.body.isActive === 'boolean') {
      set.isActive = request.body.isActive
    }
    if (request.body.password) {
      if (String(request.body.password).length < 8) return response.status(400).json({ success: false, message: 'Password must contain at least 8 characters' })
      set.passwordHash = await bcrypt.hash(String(request.body.password), 12)
    }
    const update = { $set: set }
    if (request.body.password || request.body.isActive === false) update.$inc = { tokenVersion: 1 }
    const user = await User.findOneAndUpdate({ _id: request.params.id, role: 'agent' }, update, { returnDocument: 'after', runValidators: true })
    if (!user) return response.status(404).json({ success: false, message: 'Assistant not found' })
    // New password or disabled account: sign the assistant out of every open screen right away.
    if (update.$inc) revokeUserSessions(user.id, user.tokenVersion)
    return response.json({ success: true, message: 'Assistant updated', user })
  } catch (error) {
    if (error.code === 11000) return response.status(409).json({ success: false, message: 'This username is already in use' })
    return next(error)
  }
}

async function deleteAssistant(request, response, next) {
  try {
    const user = await User.findOne({ _id: request.params.id, role: 'agent' })
    if (!user) return response.status(404).json({ success: false, message: 'Assistant not found' })
    await Promise.all([
      Lead.updateMany({ assignedTo: user._id }, { $set: { assignedTo: null } }),
      Project.updateMany({ leadAssigneeIds: user._id }, { $pull: { leadAssigneeIds: user._id } }),
      User.deleteOne({ _id: user._id }),
    ])
    revokeUserSessions(user.id)
    return response.json({ success: true, message: 'Assistant deleted; assigned leads are now unassigned' })
  } catch (error) {
    return next(error)
  }
}

async function unassignAllAssistantLeads(request, response, next) {
  try {
    if (!isValidObjectId(request.params.id)) return response.status(400).json({ success: false, message: 'Invalid assistant ID' })
    const user = await User.findOne({ _id: request.params.id, role: 'agent' })
    if (!user) return response.status(404).json({ success: false, message: 'Assistant not found' })
    // Include all statuses and archived leads; preserve activity and sale history.
    const result = await Lead.updateMany({ assignedTo: user._id }, { $set: { assignedTo: null } })
    return response.json({ success: true, unassignedCount: result.modifiedCount, message: `${result.modifiedCount} leads unassigned from ${user.name}` })
  } catch (error) { return next(error) }
}

module.exports = { createAssistant, deleteAssistant, listAssistants, updateAssistant, unassignAllAssistantLeads }
