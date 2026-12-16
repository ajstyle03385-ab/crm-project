const mongoose = require('mongoose')

const settingSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: 'crm' },
  companyName: { type: String, trim: true, default: 'NGC' },
  brandRenamedNgc: { type: Boolean, default: false },
  companyPhone: { type: String, trim: true, default: '' },
  companyEmail: { type: String, trim: true, lowercase: true, default: '' },
  companyAddress: { type: String, trim: true, default: '' },
  companyLogo: { type: String, default: '' },
  currency: { type: String, enum: ['PKR'], default: 'PKR' },
  timezone: { type: String, default: 'Asia/Karachi' },
  autoAssignment: { type: Boolean, default: true },
  autoAssignmentCursor: { type: Number, min: 0, default: 0, select: false },
  autoAssignmentLockToken: { type: String, default: '', select: false },
  autoAssignmentLockExpiresAt: { type: Date, default: null, select: false },
  maxOpenLeadsPerAssistant: { type: Number, min: 0, max: 10000, default: 0 },
  defaultTask: {
    type: String,
    enum: ['Contact Lead', 'Call Back', 'Send Details', 'Site Visit', 'Meeting', 'Payment Follow-up', 'Documentation', 'No Task'],
    default: 'Contact Lead',
  },
  followUpReminderHours: { type: Number, min: 1, max: 168, default: 24 },
  notifyNewLead: { type: Boolean, default: true },
  notifyAdminNewLead: { type: Boolean, default: true },
  notifyFollowUpDue: { type: Boolean, default: true },
  notifyOverdue: { type: Boolean, default: true },
  notifySaleClosed: { type: Boolean, default: true },
  defaultCommissionPercent: { type: Number, min: 0, max: 100, default: 0 },
  requirePaymentStatus: { type: Boolean, default: true },
  staleLockEnabled: { type: Boolean, default: true },
  staleLockDays: { type: Number, min: 1, max: 60, default: 7 },
  // Lock paused until this time: assistants only see a warning to update their leads.
  staleLockPausedUntil: { type: Date, default: null },
  staleLockGrace202612: { type: Boolean, default: false },
  vapidPublicKey: { type: String, default: '' },
  vapidPrivateKey: { type: String, default: '', select: false },
}, { timestamps: true, versionKey: false })

module.exports = mongoose.model('Setting', settingSchema)
