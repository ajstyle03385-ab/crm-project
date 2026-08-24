const mongoose = require('mongoose')

const metaLeadDeliverySchema = new mongoose.Schema({
  metaLeadId: { type: String, required: true, unique: true, index: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
  connectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'MetaConnection', default: null, index: true },
  pageId: { type: String, required: true, index: true },
  formId: { type: String, default: '', index: true },
  adId: { type: String, default: '' },
  webhookValue: { type: mongoose.Schema.Types.Mixed, required: true },
  source: { type: String, enum: ['webhook', 'reconciliation'], default: 'webhook' },
  signatureVerified: { type: Boolean, default: true },
  routingStatus: { type: String, enum: ['bound', 'unassigned', 'quarantined'], default: 'unassigned', index: true },
  routeBoundAt: { type: Date, default: null },
  status: { type: String, enum: ['pending', 'processing', 'retry', 'completed', 'failed', 'discarded'], default: 'pending', index: true },
  attempts: { type: Number, default: 0 },
  nextRetryAt: { type: Date, default: Date.now, index: true },
  lastErrorCode: { type: String, default: '' },
  lastError: { type: String, default: '' },
  replayCount: { type: Number, default: 0 },
  lastReplayAt: { type: Date, default: null },
  encryptedLeadSnapshot: { type: String, default: '', select: false },
  leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null },
  completedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false })

module.exports = mongoose.model('MetaLeadDelivery', metaLeadDeliverySchema)
