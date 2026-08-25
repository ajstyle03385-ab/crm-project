const mongoose = require('mongoose')
const crypto = require('crypto')

const projectSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
  location: { type: String, required: true, trim: true },
  type: { type: String, required: true, trim: true },
  description: { type: String, trim: true, default: '' },
  propertyOptions: {
    type: [String],
    default: ['Residential Plot', 'Commercial Plot', 'Apartment', 'Villa', 'Shop / Office'],
  },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  leadAssignmentMode: { type: String, enum: ['all', 'selected'], default: 'all' },
  leadAssigneeIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  leadTeamReceivesOtherLeads: { type: Boolean, default: true },
  leadAssignmentCursor: { type: Number, min: 0, default: 0, select: false },
  integrationToken: { type: String, unique: true, select: false, default: () => crypto.randomBytes(24).toString('hex') },
}, {
  timestamps: true,
  versionKey: false,
  toJSON: {
    transform: (_document, result) => {
      result.id = result._id.toString()
      result.leadAssigneeIds = (result.leadAssigneeIds || []).map(String)
      delete result._id
      delete result.leadAssignmentCursor
      return result
    },
  },
})

module.exports = mongoose.model('Project', projectSchema)
