const { isValidObjectId } = require('mongoose')
const Lead = require('../../models/Lead.model')
const { hydrateMissingPhones, readLeadPage, serializeCompactLead } = require('../leads/lead.query')

async function listAssignedLeadIndex(request, response, next) {
  try {
    // Lightweight metadata keeps existing daily-arrival tracking and counters
    // accurate across every page without sending histories or form answers.
    const leads = await Lead.find({ assignedTo: request.assistant.id, archivedAt: null })
      .select('name phone email projectId projectName status followUpAt followUpNote createdAt updatedAt')
      .sort({ createdAt: -1, _id: -1 }).lean()
    await hydrateMissingPhones(leads)
    return response.json({ success: true, leads: leads.map(serializeCompactLead) })
  } catch (error) { return next(error) }
}

async function listAssignedLeadPage(request, response, next) {
  try {
    const body = request.body || {}
    const scope = { assignedTo: request.assistant.id, archivedAt: null }
    if (body.summaryIds !== undefined) {
      if (!Array.isArray(body.summaryIds) || body.summaryIds.length > 20000 || body.summaryIds.some((id) => typeof id !== 'string' || !isValidObjectId(id))) return response.status(400).json({ success: false, message: 'Invalid daily summary selection' })
      scope._id = { $in: body.summaryIds }
    }
    const query = { query: body.query, view: body.view, from: body.from, to: body.to, project: body.project, timezone: body.timezone, dateField: body.dateField, page: body.page, pageSize: 10 }
    return response.json({ success: true, ...await readLeadPage(query, scope) })
  } catch (error) { return next(error) }
}

async function getAssignedLead(request, response, next) {
  try {
    if (!isValidObjectId(request.params.id)) return response.status(400).json({ success: false, message: 'Invalid lead ID' })
    const lead = await Lead.findOne({ _id: request.params.id, assignedTo: request.assistant.id, archivedAt: null })
    if (!lead) return response.status(404).json({ success: false, message: 'Lead is no longer assigned to you' })
    return response.json({ success: true, lead })
  } catch (error) { return next(error) }
}
module.exports = { listAssignedLeadIndex, listAssignedLeadPage, getAssignedLead }
