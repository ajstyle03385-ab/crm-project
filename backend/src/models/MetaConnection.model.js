const mongoose = require('mongoose')

const metaConnectionSchema = new mongoose.Schema({
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  pageId: { type: String, required: true, trim: true, index: true },
  pageName: { type: String, trim: true, default: '' },
  formId: { type: String, trim: true, default: '', index: true },
  formName: { type: String, trim: true, default: '' },
  encryptedAccessToken: { type: String, required: true, select: false },
  connectionMethod: { type: String, enum: ['manual', 'oauth'], default: 'manual' },
  metaAppId: { type: String, trim: true, default: '' },
  tokenType: { type: String, trim: true, default: '' },
  permissions: { type: [String], default: [] },
  tokenExpiresAt: { type: Date, default: null },
  dataAccessExpiresAt: { type: Date, default: null },
  subscriptionStatus: { type: String, enum: ['unknown', 'active', 'error'], default: 'unknown' },
  leadAccessStatus: { type: String, enum: ['unknown', 'verified', 'no_forms', 'error'], default: 'unknown' },
  status: { type: String, enum: ['active', 'inactive', 'error'], default: 'active' },
  lastCheckedAt: { type: Date, default: null },
  lastWebhookAt: { type: Date, default: null },
  lastLeadAt: { type: Date, default: null },
  lastReconciledAt: { type: Date, default: null },
  nextReconciliationAt: { type: Date, default: Date.now, index: true },
  reconciliationCursors: { type: mongoose.Schema.Types.Mixed, default: {}, select: false },
  reconciliationFormCursor: { type: String, default: '', select: false },
  lastError: { type: String, default: '' },
  lastErrorTransient: { type: Boolean, default: false },
  lastDeliveryError: { type: String, default: '' },
  lastDeliveryErrorAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false })

metaConnectionSchema.index({ pageId: 1, formId: 1 }, { unique: true })

module.exports = mongoose.model('MetaConnection', metaConnectionSchema)
