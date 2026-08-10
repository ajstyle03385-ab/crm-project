const mongoose = require('mongoose')

const metaLeadDeliverySchema = new mongoose.Schema({
  metaLeadId: { type: String, required: true, unique: true, index: true },
  pageId: { type: String, required: true, index: true },
  formId: { type: String, default: '', index: true },
  adId: { type: String, default: '' },
  webhookValue: { type: mongoose.Schema.Types.Mixed, required: true },
  status: { type: String, enum: ['pending', 'processing', 'retry', 'completed', 'failed'], default: 'pending', index: true },
  attempts: { type: Number, default: 0 },
  nextRetryAt: { type: Date, default: Date.now, index: true },
  lastError: { type: String, default: '' },
  leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null },
  completedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false })

module.exports = mongoose.model('MetaLeadDelivery', metaLeadDeliverySchema)
