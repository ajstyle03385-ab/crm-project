const mongoose = require('mongoose')

const leadSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, trim: true, default: '' },
  email: { type: String, trim: true, lowercase: true, default: '' },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  projectName: { type: String, required: true },
  projectSlug: { type: String, required: true },
  budget: { type: String, trim: true, default: '' },
  propertyType: { type: String, trim: true, default: '' },
  message: { type: String, trim: true, default: '' },
  customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
  metaLeadId: { type: String, trim: true, unique: true, sparse: true, index: true },
  metaPageId: { type: String, trim: true, default: '', index: true },
  metaFormId: { type: String, trim: true, default: '', index: true },
  metaAdId: { type: String, trim: true, default: '' },
  metaCreatedAt: { type: Date, default: null },
  // The same person sent the form again; no new lead was made.
  repeatSubmissions: { type: Number, default: 0 },
  // Why this lead looks weak (Audience Network, Cold, filled too fast, sent again); empty = no sign.
  weakReasons: { type: [String], default: [] },
  lastRepeatAt: { type: Date, default: null },
  metaRecoverySource: { type: String, enum: ['', 'webhook', 'reconciliation'], default: '' },
  source: { type: String, default: 'CRM Form' },
  task: {
    type: String,
    enum: ['Contact Lead', 'Call Back', 'Send Details', 'Site Visit', 'Meeting', 'Payment Follow-up', 'Documentation', 'No Task'],
    default: 'Contact Lead',
  },
  status: {
    type: String,
    enum: ['New', 'No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Closed', 'Sale Closed', 'Lost'],
    default: 'New',
    index: true,
  },
  rating: { type: Number, min: 0, max: 5, default: 0 },
  taskUpdatedAt: { type: Date, default: null },
  taskHistory: [{
    task: String,
    previousTask: String,
    updatedAt: { type: Date, default: Date.now },
    updatedById: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedByName: String,
  }],
  followUpAt: { type: Date, default: null, index: true },
  followUpNote: { type: String, trim: true, default: '' },
  closeReason: { type: String, trim: true, default: '' },
  saleProperty: { type: String, trim: true, default: '' },
  saleAmount: { type: String, trim: true, default: '' },
  saleDate: { type: Date, default: null },
  salePaymentStatus: { type: String, enum: ['', 'Pending', 'Partial', 'Paid'], default: '' },
  saleCommission: { type: String, trim: true, default: '' },
  saleClosedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  saleClosedByName: { type: String, trim: true, default: '' },
  lastContactMethod: { type: String, enum: ['', 'Call', 'Email', 'Update'], default: '' },
  lastContactNote: { type: String, trim: true, default: '' },
  lastContactAt: { type: Date, default: null },
  interactionHistory: [{
    method: { type: String, enum: ['Call', 'Email', 'Update'], required: true },
    note: { type: String, trim: true, required: true },
    status: { type: String, required: true },
    rating: { type: Number, min: 0, max: 5, default: 0 },
    contactedAt: { type: Date, default: Date.now },
    updatedById: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedByName: { type: String, trim: true, default: 'Admin' },
  }],
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignedAt: { type: Date, default: null },
  rescheduleCount: { type: Number, min: 0, default: 0 },
  assignmentEmailStatus: { type: String, enum: ['', 'sending', 'accepted', 'failed', 'missing_email', 'disabled'], default: '' },
  assignmentEmailUpdatedAt: { type: Date, default: null },
  archivedAt: { type: Date, default: null, index: true },
  archiveReason: { type: String, trim: true, default: '' },
  archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  archivedByName: { type: String, trim: true, default: '' },
  followUpNotifiedAt: { type: Date, default: null },
  overdueNotifiedAt: { type: Date, default: null },
}, {
  timestamps: true,
  versionKey: false,
  toJSON: {
    transform: (_document, result) => {
      result.id = result._id.toString()
      result.projectId = result.projectId.toString()
      if (result.assignedTo) result.assignedTo = result.assignedTo.toString()
      if (!result.phone && result.customFields && typeof result.customFields === 'object') {
        const { resolveLeadPhone } = require('../modules/leads/lead.phone')
        const recovered = resolveLeadPhone(result)
        if (recovered) result.phone = recovered
      }
      delete result._id
      return result
    },
  },
})

leadSchema.index({ assignedTo: 1, archivedAt: 1, status: 1 })
leadSchema.index({ archivedAt: 1, createdAt: -1, _id: -1 })
leadSchema.index({ archivedAt: 1, updatedAt: -1, _id: -1 })
leadSchema.index({ archivedAt: 1, followUpAt: 1, _id: 1 })
leadSchema.index({ assignedTo: 1, archivedAt: 1, createdAt: -1, _id: -1 })
leadSchema.index({ projectId: 1, archivedAt: 1, createdAt: -1, _id: -1 })
leadSchema.index({ 'interactionHistory.updatedById': 1 })

module.exports = mongoose.model('Lead', leadSchema)
