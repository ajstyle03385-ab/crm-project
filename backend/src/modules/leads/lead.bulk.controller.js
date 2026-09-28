const { isValidObjectId } = require('mongoose')
const Lead = require('../../models/Lead.model')
const Setting = require('../../models/Setting.model')
const { updateLeadActivity } = require('./lead.controller')

async function bulkUpdateStatus(request, response, next, assistantOnly) {
  try {
    const actor = assistantOnly ? request.assistant : request.admin
    if (!actor) return response.status(401).json({ success: false, message: 'Authentication required' })
    const selections = Array.isArray(request.body.leads) ? request.body.leads.map((item) => item && ({ ...item, id: String(item.id).toLowerCase() })) : null
    if (!Array.isArray(selections) || !selections.length || selections.length > 10
      || selections.some((item) => !item || !isValidObjectId(item.id) || !item.updatedAt || !Number.isFinite(Date.parse(item.updatedAt)))
      || new Set(selections.map((item) => String(item.id))).size !== selections.length) {
      return response.status(400).json({ success: false, message: 'Select 1 to 10 distinct leads with their latest version' })
    }
    const scope = { archivedAt: null, ...(assistantOnly ? { assignedTo: actor.id } : {}) }
    const followUpMode = request.body.followUpMode || 'keep'
    if (!['keep', 'schedule', 'clear'].includes(followUpMode)) return response.status(400).json({ success: false, message: 'Invalid follow-up action' })
    const [leads, activitySettings] = await Promise.all([
      Lead.find({ ...scope, _id: { $in: selections.map((item) => item.id) } }).select('-interactionHistory').lean(),
      Setting.findOne({ key: 'crm' }).lean(),
    ])
    if (leads.length !== selections.length) return response.status(403).json({ success: false, message: assistantOnly ? 'Only your currently assigned, unarchived leads can be updated. Refresh your list.' : 'A selected lead was archived or removed. Refresh your list.' })
    const prepared = []
    for (const lead of leads) {
      const id = String(lead._id)
      const selected = selections.find((item) => item.id === id)
      if (+new Date(selected.updatedAt) !== +new Date(lead.updatedAt)) return response.status(409).json({ success: false, message: 'A selected lead changed. Refresh the list and select the leads again.' })
      const sale = request.body.saleDetails?.[id] || {}
      const body = {
        status: request.body.status, contactNote: request.body.contactNote, closeReason: request.body.closeReason,
        scheduleFollowUp: followUpMode === 'keep' ? Boolean(lead.followUpAt) : followUpMode === 'schedule',
        followUpAt: followUpMode === 'keep' ? lead.followUpAt : followUpMode === 'schedule' ? request.body.followUpAt : null,
        followUpNote: followUpMode === 'keep' ? lead.followUpNote : request.body.followUpNote,
        rating: lead.rating || 0,
        saleProperty: sale.saleProperty, saleAmount: sale.saleAmount, saleDate: sale.saleDate,
        salePaymentStatus: sale.salePaymentStatus, saleCommission: sale.saleCommission,
      }
      const captured = { code: 200, status(code) { this.code = code; return this }, json(data) { this.data = data; return this } }
      await updateLeadActivity({ params: { id }, body, ...(assistantOnly ? { assistant: actor } : { admin: actor }), activityLead: lead, activitySettings: activitySettings || {}, prepareActivityUpdate: true }, captured, (error) => { throw error })
      if (captured.code !== 200) return response.status(captured.code).json({ success: false, message: `${lead.name}: ${captured.data.message}` })
      prepared.push({ lead, ...captured.data })
    }
    const updated = []
    const failed = []
    for (const item of prepared) {
      try {
        const lead = await Lead.findOneAndUpdate(
          { ...scope, _id: item.lead._id, updatedAt: item.lead.updatedAt },
          { $set: item.leadUpdate, $push: { interactionHistory: item.history } },
          { returnDocument: 'after', runValidators: true },
        )
        if (lead) updated.push(lead)
        else failed.push({ id: String(item.lead._id), name: item.lead.name, message: 'Lead changed or was reassigned. Refresh before retrying.' })
      } catch (error) {
        console.error('Bulk lead update failed:', error.message)
        failed.push({ id: String(item.lead._id), name: item.lead.name, message: 'Could not save this lead. Refresh before retrying.' })
      }
    }
    return response.json({ success: true, leads: updated, failed, message: `${updated.length} lead${updated.length === 1 ? '' : 's'} updated${failed.length ? `; ${failed.length} could not be updated` : ''}.` })
  } catch (error) { return next(error) }
}
const bulkUpdateAssignedStatus = (request, response, next) => bulkUpdateStatus(request, response, next, true)
const bulkUpdateLeadStatus = (request, response, next) => bulkUpdateStatus(request, response, next, false)

module.exports = { bulkUpdateAssignedStatus, bulkUpdateLeadStatus }
