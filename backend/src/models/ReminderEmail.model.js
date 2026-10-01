const mongoose = require('mongoose')
const schema = new mongoose.Schema({
  _id: String,
  leadId: { type: mongoose.Schema.Types.ObjectId, required: true },
  status: { type: String, default: 'pending' },
  attempts: { type: Number, default: 0 },
  retryAt: { type: Date, default: Date.now },
  providerId: String,
  lastError: String,
}, { timestamps: true })
module.exports = mongoose.model('ReminderEmail', schema)
