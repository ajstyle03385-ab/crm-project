const bcrypt = require('bcryptjs')
const User = require('../../models/User.model')

const initialUsername = 'admin1'
const initialPassword = 'admin@123'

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
    if (!existingAdmin.accountSetupCompleted) {
      existingAdmin.username = initialUsername
      existingAdmin.passwordHash = await bcrypt.hash(initialPassword, 12)
    }
    if (!existingAdmin.email && process.env.ADMIN_EMAIL) {
      existingAdmin.email = String(process.env.ADMIN_EMAIL).trim().toLowerCase()
    }
    if (existingAdmin.isModified()) await existingAdmin.save()
    return existingAdmin
  }

  const admin = await User.create({
    name: 'Main Admin',
    username: initialUsername,
    email: String(process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    passwordHash: await bcrypt.hash(initialPassword, 12),
    role: 'super_admin',
    isActive: true,
    tokenVersion: 1,
  })
  console.log(`Initial MongoDB admin created: ${initialUsername}`)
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
