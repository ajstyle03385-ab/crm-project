const mongoose = require('mongoose')

const metaPageOwnershipSchema = new mongoose.Schema({
  pageId: { type: String, required: true, trim: true, unique: true, index: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  firstConnectedAt: { type: Date, default: Date.now },
}, { timestamps: true, versionKey: false })

module.exports = mongoose.model('MetaPageOwnership', metaPageOwnershipSchema)
