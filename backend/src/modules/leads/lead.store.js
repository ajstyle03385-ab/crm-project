const Lead = require('../../models/Lead.model')
const { compactProjection, serializeCompactLead } = require('./lead.query')

async function readLeads(compact = false) {
  if (compact) return (await Lead.find({ archivedAt: null }, compactProjection).sort({ createdAt: -1, _id: -1 }).lean()).map(serializeCompactLead)
  return Lead.find({ archivedAt: null }).sort({ createdAt: -1 })
}

module.exports = { readLeads }
