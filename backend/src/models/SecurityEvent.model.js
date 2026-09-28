const mongoose = require('mongoose')

const securityEventSchema = new mongoose.Schema({
  event: { type: String, enum: ['login_success', 'login_failed'], required: true, index: true },
  role: { type: String, enum: ['admin', 'assistant'], required: true, index: true },
  username: { type: String, trim: true, lowercase: true, default: 'unknown' },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  ipAddress: { type: String, trim: true, default: 'Unavailable' },
  userAgent: { type: String, trim: true, default: 'Unavailable' },
}, { timestamps: true, versionKey: false })

securityEventSchema.index({ createdAt: -1 })
securityEventSchema.index({ userId: 1, role: 1, event: 1, createdAt: -1 })

module.exports = mongoose.model('SecurityEvent', securityEventSchema)
