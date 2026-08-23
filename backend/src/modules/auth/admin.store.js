const bcrypt = require('bcryptjs')
const User = require('../../models/User.model')
const { readBootstrapCredentials } = require('../../config/bootstrapCredentials')

async function getAdmin() {
  return User.findOne({
    role: { $in: ['super_admin', 'admin'] },
    isActive: true,
  }).select('+passwordHash')
}

async function getAdminByUsername(username) {
  return User.findOne({
    username: String(username || '').trim().toLowerCase(),
    role: { $in: ['super_admin', 'admin'] },
    isActive: true,
  }).select('+passwordHash')
}

async function getAdminByIdentifier(identifier) {
  const normalizedIdentifier = String(identifier || '').trim().toLowerCase()
  return User.findOne({
    $or: [
      { username: normalizedIdentifier },
      { email: normalizedIdentifier },
    ],
    role: { $in: ['super_admin', 'admin'] },
    isActive: true,
  }).select('+passwordHash')
}

async function getAdminById(id) {
  if (!id) return null
  return User.findOne({
    _id: id,
    role: { $in: ['super_admin', 'admin'] },
    isActive: true,
  }).select('+passwordHash')
}

async function saveAdmin(admin) {
  return admin.save()
}

async function ensureAdminExists() {
  const existingAdmin = await getAdmin()
  if (existingAdmin) {
    if (!existingAdmin.email && process.env.ADMIN_EMAIL) {
      existingAdmin.email = String(process.env.ADMIN_EMAIL).trim().toLowerCase()
    }
    if (existingAdmin.isModified()) await existingAdmin.save()
    return existingAdmin
  }

  const { username, password } = readBootstrapCredentials()
  const admin = await User.create({
    name: 'Main Admin',
    username,
    email: String(process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    passwordHash: await bcrypt.hash(password, 12),
    role: 'super_admin',
    isActive: true,
    tokenVersion: 1,
  })
  console.log(`Initial MongoDB admin created: ${username}`)
  return admin
}

module.exports = {
  ensureAdminExists,
  getAdmin,
  getAdminById,
  getAdminByIdentifier,
  getAdminByUsername,
  saveAdmin,
}
