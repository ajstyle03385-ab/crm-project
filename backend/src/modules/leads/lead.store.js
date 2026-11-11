const Lead = require('../../models/Lead.model')
const { compactProjection, hydrateMissingPhones, serializeCompactLead } = require('./lead.query')

async function readLeads(compact = false) {
  if (compact) {
    const leads = await Lead.find({ archivedAt: null }, compactProjection).sort({ createdAt: -1, _id: -1 }).lean()
    await hydrateMissingPhones(leads)
    return leads.map(serializeCompactLead)
  }
  return Lead.find({ archivedAt: null }).sort({ createdAt: -1 })
}

module.exports = { readLeads }
