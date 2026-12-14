const jwt = require('jsonwebtoken')
const User = require('../../models/User.model')
const { recordAppVersion, isOutdatedVersion } = require('../../config/appVersion')

async function requireAssistant(request, response, next) {
  const token = request.cookies.crm_assistant_token
  if (!token) return response.status(401).json({ success: false, message: 'Assistant authentication required' })
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET)
    const assistant = await User.findOne({ _id: payload.sub, role: 'agent', isActive: true })
    if (!assistant || payload.tokenVersion !== assistant.tokenVersion) {
      return response.status(401).json({ success: false, message: 'Assistant session is no longer valid' })
    }
    request.assistant = { id: assistant.id, name: assistant.name, username: assistant.username, role: assistant.role }
    recordAppVersion(assistant.id, request.get('x-app-version'))
    if (isOutdatedVersion(request.get('x-app-version'))) {
      return response.status(426).json({
        success: false,
        code: 'APP_UPDATE_REQUIRED',
        message: '🔄 Please refresh to get the new version of NGC CRM. Press Ctrl + Shift + R (on a phone, close and reopen the app). You will not get new leads until you refresh.',
      })
    }
    return next()
  } catch {
    return response.status(401).json({ success: false, message: 'Invalid or expired assistant session' })
  }
}

module.exports = { requireAssistant }
