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

// One-time unlock asked for on 15 Dec 2026: assistants get 3 days to update their
// ignored leads (with a warning), then the lock comes back on its own.
async function giveStaleLockGrace(now = new Date()) {
  try {
    const result = await Setting.updateOne(
      { key: 'crm', staleLockGrace202612: { $ne: true } },
      { $set: { staleLockPausedUntil: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000), staleLockGrace202612: true } },
    )
    if (result.modifiedCount) console.log('Lead lock paused for 3 days')
  } catch (error) {
    console.error('Lead lock pause failed:', error.message)
  }
}

module.exports = { renameBrandToNgc, giveStaleLockGrace }
