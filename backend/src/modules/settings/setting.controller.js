const Setting = require('../../models/Setting.model')
const { readPauseUntil } = require('../leads/lead.discipline')

const allowedFields = [
  'companyName', 'companyPhone', 'companyEmail', 'companyAddress', 'companyLogo', 'currency', 'timezone',
  'autoAssignment', 'maxOpenLeadsPerAssistant', 'defaultTask', 'followUpReminderHours',
  'notifyNewLead', 'notifyAdminNewLead', 'notifyFollowUpDue', 'notifyOverdue', 'notifySaleClosed',
  'defaultCommissionPercent', 'requirePaymentStatus', 'staleLockEnabled', 'staleLockDays', 'staleLockPausedUntil',
]

const publicFields = 'companyName companyPhone companyEmail companyAddress companyLogo currency timezone'

async function getPublicSettings(_request, response, next) {
  try {
    const settings = await Setting.findOneAndUpdate(
      { key: 'crm' },
      { $setOnInsert: { key: 'crm' } },
      { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
    ).select(publicFields)
    const turnstileSiteKey = String(process.env.TURNSTILE_SITE_KEY || '')
    const publicFormEnabled = true
    return response.json({
      success: true,
      settings,
      publicSecurity: { turnstileSiteKey, publicFormEnabled },
    })
  } catch (error) {
    return next(error)
  }
}

async function getSettings(_request, response, next) {
  try {
    const settings = await Setting.findOneAndUpdate(
      { key: 'crm' },
      { $setOnInsert: { key: 'crm' } },
      { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
    )
    return response.json({ success: true, settings })
  } catch (error) {
    return next(error)
  }
}

async function updateSettings(request, response, next) {
  try {
    if (request.body.companyLogo && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(request.body.companyLogo)) {
      return response.status(400).json({ success: false, message: 'Logo must be a PNG, JPG or WebP image' })
    }
    const update = {}
    for (const field of allowedFields) {
      if (request.body[field] !== undefined) update[field] = request.body[field]
    }
    if ('staleLockPausedUntil' in update) update.staleLockPausedUntil = readPauseUntil(update.staleLockPausedUntil)
    const settings = await Setting.findOneAndUpdate(
      { key: 'crm' },
      { $set: update, $setOnInsert: { key: 'crm' } },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true },
    )
    return response.json({ success: true, message: 'CRM settings saved successfully', settings })
  } catch (error) {
    return next(error)
  }
}

module.exports = { getPublicSettings, getSettings, updateSettings }
