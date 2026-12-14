const mongoose = require('mongoose')

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  username: { type: String, required: true, unique: true, trim: true, lowercase: true },
  email: { type: String, trim: true, lowercase: true, default: '' },
  phone: { type: String, trim: true, default: '' },
  accountSetupCompleted: { type: Boolean, default: false },
  emailVerified: { type: Boolean, default: false },
  passwordHash: { type: String, required: true, select: false },
  passwordResetTokenHash: { type: String, select: false, default: '' },
  passwordResetExpiresAt: { type: Date, select: false, default: null },
  role: {
    type: String,
    enum: ['super_admin', 'admin', 'manager', 'agent'],
    default: 'agent',
  },
  isActive: { type: Boolean, default: true },
  tokenVersion: { type: Number, default: 1 },
  appVersion: { type: String, default: '' },
  appSeenAt: { type: Date, default: null },
}, {
  timestamps: true,
  versionKey: false,
  toJSON: {
    transform: (_document, result) => {
      result.id = result._id.toString()
      delete result._id
      delete result.passwordHash
      return result
    },
  },
})

module.exports = mongoose.model('User', userSchema)
