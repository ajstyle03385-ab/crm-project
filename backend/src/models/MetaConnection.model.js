const mongoose = require('mongoose')

const metaConnectionSchema = new mongoose.Schema({
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  pageId: { type: String, required: true, trim: true, index: true },
  pageName: { type: String, trim: true, default: '' },
  formId: { type: String, trim: true, default: '', index: true },
  formName: { type: String, trim: true, default: '' },
  encryptedAccessToken: { type: String, required: true, select: false },
  status: { type: String, enum: ['active', 'inactive', 'error'], default: 'active' },
  lastLeadAt: { type: Date, default: null },
  lastError: { type: String, default: '' },
}, { timestamps: true, versionKey: false })

metaConnectionSchema.index({ pageId: 1, formId: 1 }, { unique: true })

module.exports = mongoose.model('MetaConnection', metaConnectionSchema)
