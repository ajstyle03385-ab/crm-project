const Setting = require('../models/Setting.model')

// One-time switch of the company name to "NGC" (shown as "NGC CRM").
// Runs once; afterwards admins can change the name in Settings as usual.
async function renameBrandToNgc() {
  try {
    const result = await Setting.updateOne(
      { key: 'crm', brandRenamedNgc: { $ne: true } },
      { $set: { companyName: 'NGC', brandRenamedNgc: true } },
    )
    if (result.modifiedCount) console.log('Company name set to NGC')
  } catch (error) {
    console.error('Company name update failed:', error.message)
  }
}

module.exports = { renameBrandToNgc }
