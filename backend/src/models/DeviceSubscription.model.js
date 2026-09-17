const mongoose = require('mongoose')

const deviceSubscriptionSchema = new mongoose.Schema({
  deviceId: {
    type: String,
    required: true,
    index: true,
  },
  endpoint: {
    type: String,
    required: true,
    unique: true,
  },
  keys: {
    p256dh: { type: String, required: true },
    auth: { type: String, required: true },
  },
  role: {
    type: String,
    enum: ['admin', 'super_admin', 'assistant', 'agent'],
    required: true,
    index: true,
  },
  userId: {
    type: String,
    default: '',
    index: true,
  },
  deviceLabel: {
    type: String,
    default: 'Web Device',
  },
  userAgent: {
    type: String,
    default: '',
  },
  isActive: {
    type: Boolean,
    default: true,
    index: true,
  },
  lastNotifiedAt: {
    type: Date,
    default: null,
  },
}, { timestamps: true, versionKey: false })

deviceSubscriptionSchema.index({ role: 1, isActive: 1 })
deviceSubscriptionSchema.index({ userId: 1, isActive: 1 })

module.exports = mongoose.model('DeviceSubscription', deviceSubscriptionSchema)
