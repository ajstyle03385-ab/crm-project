const mongoose = require('mongoose')

const oauthPageSchema = new mongoose.Schema({
  pageId: { type: String, required: true, trim: true },
  pageName: { type: String, trim: true, default: '' },
  encryptedAccessToken: { type: String, required: true },
  tasks: { type: [String], default: [] },
}, { _id: false })

const metaOAuthFlowSchema = new mongoose.Schema({
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  stateHash: { type: String, unique: true, sparse: true, select: false },
  status: { type: String, enum: ['pending', 'exchanging', 'ready', 'connecting', 'completed', 'failed'], default: 'pending', index: true },
  pages: { type: [oauthPageSchema], default: [], select: false },
  errorCode: { type: String, trim: true, default: '' },
  errorMessage: { type: String, trim: true, default: '' },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  completedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false })

module.exports = mongoose.model('MetaOAuthFlow', metaOAuthFlowSchema)
