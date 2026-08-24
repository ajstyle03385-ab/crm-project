const mongoose = require('mongoose')

const metaReconciliationJobSchema = new mongoose.Schema({
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  connectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'MetaConnection', required: true, index: true },
  trigger: { type: String, enum: ['automatic', 'manual'], default: 'manual' },
  status: { type: String, enum: ['queued', 'processing', 'retry', 'completed', 'failed'], default: 'queued', index: true },
  activeKey: { type: String, default: undefined },
  leaseId: { type: String, default: '' },
  leaseExpiresAt: { type: Date, default: null, index: true },
  attempts: { type: Number, default: 0 },
  nextRetryAt: { type: Date, default: Date.now, index: true },
  formsScanned: { type: Number, default: 0 },
  leadsFound: { type: Number, default: 0 },
  deliveriesQueued: { type: Number, default: 0 },
  truncated: { type: Boolean, default: false },
  lastErrorCode: { type: String, default: '' },
  lastError: { type: String, default: '' },
  completedAt: { type: Date, default: null },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), index: { expires: 0 } },
}, { timestamps: true, versionKey: false })

metaReconciliationJobSchema.index(
  { activeKey: 1 },
  { unique: true, partialFilterExpression: { activeKey: { $type: 'string' } } },
)

module.exports = mongoose.model('MetaReconciliationJob', metaReconciliationJobSchema)
