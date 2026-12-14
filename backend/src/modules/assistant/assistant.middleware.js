const jwt = require('jsonwebtoken')
const User = require('../../models/User.model')
const { recordAppVersion } = require('../../config/appVersion')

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
    return next()
  } catch {
    return response.status(401).json({ success: false, message: 'Invalid or expired assistant session' })
  }
}

module.exports = { requireAssistant }
