const { isValidObjectId } = require('mongoose')
const Lead = require('../../models/Lead.model')
const { extractBudgetFromBody, extractPropertyTypeFromBody, isValidLeadPhone, normalizeEasternDigits, resolveLeadPhone } = require('./lead.phone')

const activityFilter = { $or: [
  { status: { $nin: ['New', '', null] } }, { lastContactAt: { $ne: null } },
  { lastContactNote: /\S/ }, { 'interactionHistory.0': { $exists: true } }, { followUpAt: { $ne: null } }, { taskUpdatedAt: { $type: 'date' } },
] }
const compactProjection = { interactionHistory: { $slice: -1 }, taskHistory: { $slice: -1 }, customFields: 0 }
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function invalid(message) { return Object.assign(new Error(message), { status: 400, statusCode: 400 }) }

function calendarRange(query, field) {
  if (!query.from && !query.to) return []
  const timezone = String(query.timezone || 'UTC')
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }) } catch { throw invalid('Invalid timezone') }
  if (query.from && query.to && query.from > query.to) throw invalid('From date must be on or before To date')
  const bounds = {}
  const comparisons = []
  for (const key of ['from', 'to']) {
    if (!query[key]) continue
    const day = String(query[key])
    const date = new Date(`${day}T00:00:00Z`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== day) throw invalid('Invalid date filter')
    bounds[key === 'from' ? '$gte' : '$lt'] = new Date(+date + (key === 'from' ? -86400000 : 172800000))
    comparisons.push({ [key === 'from' ? '$gte' : '$lte']: [{ $dateToString: { date: `$${field}`, format: '%Y-%m-%d', timezone } }, day] })
  }
  return [{ [field]: bounds }, { $expr: { $and: comparisons } }]
}

const activeStatusFilter = { $nin: ['New', 'Closed', 'Sale Closed', 'Lost'] }

function validTimezone(query) {
  const timezone = String(query.timezone || 'UTC')
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }) } catch { throw invalid('Invalid timezone') }
  return timezone
}

// Calendar day (YYYY-MM-DD) of `date` in the CRM's timezone.
function localDayKey(date, timezone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

// Follow-up urgency: overdue (time passed), today (any time today) or upcoming (tomorrow onwards).
function dueClauses(query, now) {
  if (!query.due) return []
  const timezone = validTimezone(query)
  const today = localDayKey(now, timezone)
  if (query.due === 'overdue') return [{ followUpAt: { $lt: now } }]
  if (query.due === 'today') return calendarRange({ from: today, to: today, timezone }, 'followUpAt')
  if (query.due === 'upcoming') {
    const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)
    return calendarRange({ from: tomorrow, timezone }, 'followUpAt')
  }
  throw invalid('Invalid due filter')
}

function buildLeadFilter(query = {}, now = new Date()) {
  const clauses = [{ archivedAt: null }]
  if (query.view === 'activity') clauses.push(activityFilter)
  if (query.view === 'followUps') clauses.push({ status: { $nin: ['New', 'Closed', 'Sale Closed', 'Lost'] }, followUpAt: { $type: 'date' } })
  if (query.view === 'new') clauses.push({ status: 'New' })
  if (query.view === 'pipeline') clauses.push({ status: { $nin: ['New', 'Closed', 'Sale Closed', 'Lost'] }, followUpAt: null })
  if (query.view === 'sales') clauses.push({ status: 'Sale Closed' })
  if (query.view === 'lost') clauses.push({ status: { $in: ['Lost', 'Closed'] } })
  const dateField = ['createdAt', 'updatedAt', 'followUpAt'].includes(query.dateField) ? query.dateField : query.view === 'followUps' ? 'followUpAt' : query.view === 'activity' ? 'updatedAt' : 'createdAt'
  clauses.push(...calendarRange(query, dateField))
  clauses.push(...dueClauses(query, now))
  if (query.staleDays) {
    const days = Math.trunc(Number(query.staleDays))
    if (!(days >= 1 && days <= 365)) throw invalid('Invalid stale filter')
    // Open leads nobody has touched for `days` days.
    clauses.push({ status: activeStatusFilter, updatedAt: { $lt: new Date(+now - days * 86400000) } })
  }
  if (query.status) clauses.push({ status: query.status === 'Lost / Closed' ? { $in: ['Lost', 'Closed'] } : String(query.status) })
  if (query.source) clauses.push({ source: String(query.source) })
  if (query.minUpdates) {
    const minimum = Math.trunc(Number(query.minUpdates))
    if (!(minimum >= 1 && minimum <= 100)) throw invalid('Invalid updates filter')
    // Lead has at least `minimum` saved updates (calls, emails, notes).
    clauses.push({ [`interactionHistory.${minimum - 1}`]: { $exists: true } })
  }
  for (const [key, field] of [['project', 'projectId'], ['assistant', 'assignedTo']]) {
    if (!query[key]) continue
    if (key === 'assistant' && query[key] === 'unassigned') clauses.push({ assignedTo: null })
    else {
      if (!isValidObjectId(query[key])) throw invalid(`Invalid ${key} filter`)
      clauses.push({ [field]: query[key] })
    }
  }
  for (const [key, operator] of [['receivedFrom', '$gt'], ['receivedTo', '$lte']]) {
    if (!query[key]) continue
    const value = new Date(query[key])
    if (!Number.isFinite(value.getTime())) throw invalid('Invalid received date')
    clauses.push({ createdAt: { [operator]: value } })
  }
  if (query.date) {
    const day = String(query.date)
    const date = new Date(`${day}T00:00:00Z`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw invalid('Invalid date filter')
    const timezone = String(query.timezone || 'UTC')
    try { new Intl.DateTimeFormat('en', { timeZone: timezone }) } catch { throw invalid('Invalid timezone') }
    // Bound the indexed scan before matching the exact local calendar day (including DST).
    clauses.push({ createdAt: { $gte: new Date(+date - 86400000), $lt: new Date(+date + 172800000) } })
    clauses.push({ $expr: { $eq: [{ $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone } }, day] } })
  }
  const rawSearch = String(query.query || '').trim().slice(0, 200)
  const search = normalizeEasternDigits(rawSearch)
  if (search) {
    const fields = query.view === 'activity' ? ['name', 'phone'] : ['name', 'phone', 'email', 'projectName']
    const textPattern = escapeRegex(search).replace(/\s+/g, '\\s+')
    const matches = fields.map((field) => ({ [field]: new RegExp(textPattern, 'i') }))
    if (rawSearch !== search) {
      matches.push({ name: new RegExp(escapeRegex(rawSearch).replace(/\s+/g, '\\s+'), 'i') })
    }
    const digits = search.replace(/\D/g, '')
    if (digits && digits.length <= 25 && /^[+\d\s().-]+$/.test(search)) {
      matches.push({ phone: new RegExp(digits.split('').join('[^0-9]*')) })
      if (/^0\d{3,}$/.test(digits)) {
        const national = digits.slice(1)
        matches.push({ phone: new RegExp(`(?:0|\\+?92|0092)[^0-9]*${national.split('').join('[^0-9]*')}`) })
        if (national.length >= 7) {
          matches.push({ phone: new RegExp(national.split('').join('[^0-9]*')) })
        }
      } else if (/^(?:0092|92)\d{3,}$/.test(digits)) {
        const national = digits.replace(/^(?:0092|92)/, '')
        matches.push({ phone: new RegExp(`(?:0|\\+?92|0092)[^0-9]*${national.split('').join('[^0-9]*')}`) })
      }
    }
    clauses.push({ $or: matches })
  }
  return { $and: clauses }
}

function serializeCompactLead(lead) {
  const { _id, ...rest } = lead
  const phone = resolveLeadPhone(lead)
  return { ...rest, phone, id: String(_id), projectId: String(lead.projectId), assignedTo: lead.assignedTo ? String(lead.assignedTo) : null, detailsLoaded: false }
}

async function hydrateMissingPhones(leads) {
  const missingIds = leads
    .filter((lead) => (!String(lead.phone || '').trim() || !String(lead.budget || '').trim() || !String(lead.propertyType || '').trim()) && lead._id)
    .map((lead) => lead._id)
  if (!missingIds.length) return leads
  try {
    const withCustom = await Lead.find({ _id: { $in: missingIds } }).select('_id phone budget propertyType customFields').lean()
    const recoveredById = new Map()
    const updates = []
    for (const item of withCustom) {
      const recoveredPhone = !String(item.phone || '').trim() ? resolveLeadPhone(item) : ''
      const recoveredBudget = !String(item.budget || '').trim() && item.customFields ? extractBudgetFromBody(item.customFields) : ''
      const recoveredProp = !String(item.propertyType || '').trim() && item.customFields ? extractPropertyTypeFromBody(item.customFields) : ''
      const setFields = {}
      if (recoveredPhone && isValidLeadPhone(recoveredPhone)) setFields.phone = recoveredPhone
      if (recoveredBudget) setFields.budget = recoveredBudget
      if (recoveredProp) setFields.propertyType = recoveredProp
      if (recoveredPhone || recoveredBudget || recoveredProp) {
        recoveredById.set(String(item._id), { phone: recoveredPhone, budget: recoveredBudget, propertyType: recoveredProp })
      }
      if (Object.keys(setFields).length > 0) {
        updates.push({ updateOne: { filter: { _id: item._id }, update: { $set: setFields } } })
      }
    }
    if (updates.length) void Lead.bulkWrite(updates, { ordered: false }).catch(() => {})
    for (const lead of leads) {
      const recovered = recoveredById.get(String(lead._id))
      if (!recovered) continue
      if (!String(lead.phone || '').trim() && recovered.phone) lead.phone = recovered.phone
      if (!String(lead.budget || '').trim() && recovered.budget) lead.budget = recovered.budget
      if (!String(lead.propertyType || '').trim() && recovered.propertyType) lead.propertyType = recovered.propertyType
    }
  } catch {
    // Non-fatal fallback; return leads as loaded.
  }
  return leads
}

async function readLeadPage(query = {}, scope = {}) {
  const filter = { $and: [buildLeadFilter(query), scope] }
  const pageSize = Math.min(100, Math.max(1, Math.trunc(Number(query.pageSize)) || 50))
  const requestedPage = Math.max(1, Math.trunc(Number(query.page)) || 1)
  const total = await Lead.countDocuments(filter)
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(requestedPage, pages)
  const skip = (page - 1) * pageSize
  let leads
  if (query.sort === 'mostUpdates') {
    // Aggregation does not auto-cast string IDs, so cast the filter the same way find() would.
    const match = Lead.find().cast(Lead, filter)
    leads = await Lead.aggregate([
      { $match: match },
      { $addFields: { updateCount: { $size: { $ifNull: ['$interactionHistory', []] } } } },
      { $sort: { updateCount: -1, updatedAt: -1, _id: -1 } },
      { $skip: skip },
      { $limit: pageSize },
      { $project: { customFields: 0, updateCount: 0 } },
      { $addFields: { interactionHistory: { $slice: [{ $ifNull: ['$interactionHistory', []] }, -1] }, taskHistory: { $slice: [{ $ifNull: ['$taskHistory', []] }, -1] } } },
    ])
  } else {
    const sort = query.view === 'followUps' ? { followUpAt: 1, _id: 1 } : query.view === 'activity' ? { updatedAt: -1, _id: -1 } : { createdAt: -1, _id: -1 }
    leads = await Lead.find(filter, compactProjection).sort(sort).skip(skip).limit(pageSize).lean()
  }
  await Promise.all([hydrateMissingPhones(leads), attachUpdateStats(leads)])
  return { leads: leads.map(serializeCompactLead), pagination: { page, pageSize, total, pages } }
}

// Adds updateCount and the names of everyone who updated each lead (the page list only carries the latest update).
async function attachUpdateStats(leads) {
  const ids = leads.map((lead) => lead._id).filter(Boolean)
  if (!ids.length) return leads
  try {
    const stats = await Lead.aggregate([
      { $match: { _id: { $in: ids } } },
      { $project: { updateCount: { $size: { $ifNull: ['$interactionHistory', []] } }, updatedByNames: { $setUnion: [{ $ifNull: ['$interactionHistory.updatedByName', []] }, []] } } },
    ])
    const byId = new Map(stats.map((item) => [String(item._id), item]))
    for (const lead of leads) {
      const item = byId.get(String(lead._id))
      lead.updateCount = item?.updateCount || 0
      lead.updatedByNames = (item?.updatedByNames || []).filter(Boolean)
    }
  } catch {
    // Non-fatal: the list still loads without counts.
  }
  return leads
}

async function listLeadPage(request, response, next) {
  try { return response.json({ success: true, ...await readLeadPage(request.query) }) } catch (error) { return next(error) }
}
// Counts for the Follow-ups page and how many overdue follow-ups each assistant has.
async function readFollowUpSummary(query = {}, scope = {}, now = new Date()) {
  const base = { view: 'followUps', timezone: query.timezone, assistant: query.assistant, project: query.project }
  const count = (due) => Lead.countDocuments({ $and: [buildLeadFilter({ ...base, due }, now), scope] })
  const [overdue, today, upcoming, total, byAssistant] = await Promise.all([
    count('overdue'), count('today'), count('upcoming'), count(''),
    Lead.aggregate([
      { $match: Lead.find().cast(Lead, { $and: [buildLeadFilter({ ...base, due: 'overdue' }, now), scope] }) },
      { $group: { _id: '$assignedTo', overdue: { $sum: 1 }, oldest: { $min: '$followUpAt' } } },
      { $sort: { overdue: -1 } },
    ]),
  ])
  return {
    counts: { overdue, today, upcoming, total },
    overdueByAssistant: byAssistant.map((item) => ({ assistantId: item._id ? String(item._id) : null, overdue: item.overdue, oldest: item.oldest })),
  }
}

async function followUpSummary(request, response, next) {
  try { return response.json({ success: true, ...await readFollowUpSummary(request.query) }) } catch (error) { return next(error) }
}

async function leadListOptions(_request, response, next) {
  try { return response.json({ success: true, sources: (await Lead.distinct('source', { archivedAt: null })).filter(Boolean).sort() }) } catch (error) { return next(error) }
}
async function getLead(request, response, next) {
  try {
    if (!isValidObjectId(request.params.id)) throw invalid('Invalid lead ID')
    const lead = await Lead.findById(request.params.id)
    if (!lead) return response.status(404).json({ success: false, message: 'Lead not found' })
    return response.json({ success: true, lead })
  } catch (error) { return next(error) }
}

module.exports = { followUpSummary, readFollowUpSummary, localDayKey, activityFilter, compactProjection, serializeCompactLead, hydrateMissingPhones, buildLeadFilter, readLeadPage, listLeadPage, leadListOptions, getLead }
