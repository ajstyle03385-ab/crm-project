const jwt = require('jsonwebtoken')
const { getAdminById } = require('./admin.store')

async function requireAdmin(request, response, next) {
  const token = request.cookies.crm_admin_token
  if (!token) {
    return response.status(401).json({
      success: false,
      message: 'Authentication required',
    })
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET)
    const admin = await getAdminById(payload.sub)

    if (
      !admin ||
      payload.sub !== admin.id ||
      !['super_admin', 'admin'].includes(payload.role) ||
      payload.tokenVersion !== admin.tokenVersion
    ) {
      return response.status(401).json({
        success: false,
        message: 'Session is no longer valid',
      })
    }

    request.admin = {
      id: admin.id,
      name: admin.name,
      username: admin.username,
      email: admin.email || '',
      phone: admin.phone || '',
      accountSetupCompleted: Boolean(admin.accountSetupCompleted),
      role: admin.role,
    }
    return next()
  } catch {
    return response.status(401).json({
      success: false,
      message: 'Invalid or expired session',
    })
  }
}

module.exports = { requireAdmin }
