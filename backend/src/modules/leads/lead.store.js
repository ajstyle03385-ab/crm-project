const Lead = require('../../models/Lead.model')

async function readLeads() {
  return Lead.find({ archivedAt: null }).sort({ createdAt: -1 })
}

module.exports = { readLeads }
