const { checkAssistantUpdate, isReschedule } = require('./lead.discipline')
const Lead = require('../../models/Lead.model')
const MetaLeadDelivery = require('../../models/MetaLeadDelivery.model')
const Project = require('../../models/Project.model')
const User = require('../../models/User.model')
const Setting = require('../../models/Setting.model')
const { readLeads } = require('./lead.store')
const { withLeadAssignment } = require('./lead.assignment')
const { notifyNewLead, notifyLeadAssigned } = require('./lead.notification')
const { broadcastLeadEvent } = require('../notifications/notification.hub')
const { exactPhoneAliases, extractBudgetFromBody, extractPhoneFromBody, extractPropertyTypeFromBody, flattenIncomingPayload, isFakePhone, normalizeFieldName } = require('./lead.phone')
const { cleanPersonName, isJunkName } = require('./lead.name')
const { REPEAT_REASON, weakLeadReasons } = require('./lead.quality')
const finishedStatuses = ['Closed', 'Sale Closed', 'Lost']
const DUPLICATE_DAYS = 30

// 0300 1234567, 03001234567, +923001234567 and 923001234567 are the same mobile.
function phoneVariants(phone) {
  const text = String(phone || '').trim()
  if (!text) return []
  const digits = text.replace(/\D/g, '')
  const local = digits.match(/^(?:0092|92|0)?(3\d{9})$/)?.[1]
  if (!local) return [text]
  return [...new Set([text, `0${local}`, `+92${local}`, `92${local}`, `0092${local}`, `0${local.slice(0, 3)} ${local.slice(3)}`, `+92 ${local.slice(0, 3)} ${local.slice(3)}`])]
}
const retryStatuses = ['No Answer', 'Call Disconnected']

function readIncomingField(body, aliases) {
  const normalizedAliases = aliases.map(normalizeFieldName)
  const entries = flattenIncomingPayload(body)
  let emptyMatch = ''
  for (const [key, value] of entries) {
    const normalizedKey = normalizeFieldName(key)
    const strippedNoLabel = normalizedKey.replace(/^nolabel/, '')
    if (normalizedAliases.includes(normalizedKey) || (strippedNoLabel && normalizedAliases.includes(strippedNoLabel))) {
      if (String(value ?? '').trim() !== '') return value
      if (emptyMatch === '' && value !== undefined && value !== null) emptyMatch = value
    }
  }
  return emptyMatch
}

function readProjectReference(body, type) {
  const exactAliases = type === 'slug' ? ['projectSlug', 'project_slug'] : ['projectId', 'project_id']
  const exact = readIncomingField(body, exactAliases)
  if (exact) return exact
  const marker = type === 'slug' ? 'projectslug' : 'projectid'
  const matchingEntry = Object.entries(body || {}).find(([key]) => normalizeFieldName(key).includes(marker))
  return matchingEntry?.[1] || ''
}

function parseMetaCreatedAt(value) {
  if (value === undefined || value === null || value === '') return null
  const normalized = String(value).trim()
  const numeric = /^\d+$/.test(normalized) ? Number(normalized) : NaN
  const date = Number.isFinite(numeric)
    ? new Date(numeric < 1_000_000_000_000 ? numeric * 1000 : numeric)
    : new Date(normalized)
  return Number.isNaN(date.getTime()) ? null : date
}

async function createLead(request, response, next) {
  try {
    const body = request.body || {}
    const explicitName = String(readIncomingField(body, ['name', 'fullName', 'yourName', 'clientName', 'customerName'])).trim()
    let name = explicitName || [readIncomingField(body, ['firstName']), readIncomingField(body, ['lastName'])].map((value) => String(value || '').trim()).filter(Boolean).join(' ')
    const { phone: extractedPhone, matchedKey: matchedPhoneKey } = extractPhoneFromBody(body)
    let phone = String(extractedPhone || '').trim()
    let email = String(readIncomingField(body, ['email', 'emailAddress', 'yourEmail', 'clientEmail', 'customerEmail'])).trim().toLowerCase()
    const projectSlug = String(request.publicFormProjectSlug || readProjectReference(body, 'slug')).trim()
    const projectId = String(readProjectReference(body, 'id')).trim()
    const budget = String(readIncomingField(body, ['budget', 'estimatedBudget', 'yourBudget']) || extractBudgetFromBody(body)).trim()
    const propertyType = String(readIncomingField(body, ['propertyType', 'property_type', 'property', 'ourVillas', 'sbdVillas', 'villaType', 'villaDetails', 'villaSelection', 'selectVilla', 'villa', 'plotSize', 'unitType']) || extractPropertyTypeFromBody(body)).trim()
    const message = String(readIncomingField(body, ['message', 'comments', 'requirements', 'description', 'yourMessage', 'notes'])).trim()
    const metaLeadId = String(readIncomingField(body, ['metaLeadId', 'leadgenId', 'leadgen_id'])).trim()
    const metaPageId = String(readIncomingField(body, ['metaPageId', 'page_id'])).trim()
    const metaFormId = String(readIncomingField(body, ['metaFormId', 'form_id'])).trim()
    const metaAdId = String(readIncomingField(body, ['metaAdId', 'ad_id'])).trim()
    const isMetaLead = request.leadSource === 'Meta Lead Ads'
    const metaCreatedAt = isMetaLead ? parseMetaCreatedAt(readIncomingField(body, ['metaCreatedAt', 'created_time'])) : null
    const requestedRecoverySource = String(readIncomingField(body, ['metaRecoverySource'])).trim().toLowerCase()
    const metaRecoverySource = isMetaLead && ['webhook', 'reconciliation'].includes(requestedRecoverySource) ? requestedRecoverySource : isMetaLead ? 'webhook' : ''
    let unverifiedMetaPhone = ''
    let unverifiedMetaEmail = ''
    if (isMetaLead && phone && !/^[+0-9()\-\s]{7,20}$/.test(phone)) {
      unverifiedMetaPhone = phone
      phone = ''
    }
    if (isMetaLead && email && !/^\S+@\S+\.\S+$/.test(email)) {
      unverifiedMetaEmail = email
      email = ''
    }
    // Emoji and symbols are dropped from every name; a name left empty keeps the original.
    name = cleanPersonName(name) || name
    if (request.publicFormProjectSlug && name && isJunkName(name)) {
      return response.status(400).json({ success: false, message: 'Please enter your real name' })
    }
    if (isMetaLead && !name) {
      name = metaLeadId ? `Meta Lead ${metaLeadId}` : 'Meta Lead'
    }

    const integrationToken = String(request.params.integrationToken || '').trim()
    const isConnectedWebhook = Boolean(integrationToken || request.externalIntegration || ((projectSlug || projectId) && request.is?.('application/x-www-form-urlencoded')))
    // Public landing-page forms (ads) need only a phone; email is optional there.
    const contactMissing = (isMetaLead || isConnectedWebhook) ? (!email && !phone) : request.publicFormProjectSlug ? !phone : (!email || !phone)
    if (!name || (!isMetaLead && contactMissing) || (!request.integrationProject && !integrationToken && !projectSlug && !projectId)) {
      return response.status(400).json({
        success: false,
        message: isMetaLead ? 'Meta lead must contain a name and at least one contact method (email or phone)' : request.publicFormProjectSlug ? 'Please enter your name and phone number' : 'Name, email, phone and project are required',
      })
    }
    if (email && !/^\S+@\S+\.\S+$/.test(email)) {
      return response.status(400).json({ success: false, message: 'Please enter a valid email address' })
    }
    if (phone && !/^[+0-9()\-\s]{7,20}$/.test(phone)) {
      return response.status(400).json({
        success: false,
        message: 'Please enter a valid phone number',
      })
    }
    // Forms people type into must give a real number. Meta and connected webhooks keep
    // their lead regardless, so nothing they send is lost.
    if (phone && !isMetaLead && !isConnectedWebhook && isFakePhone(phone)) {
      return response.status(400).json({ success: false, message: 'Please enter your real mobile number, e.g. 0300 1234567' })
    }

    const project = request.integrationProject || (integrationToken
      ? await Project.findOne({ integrationToken, status: 'active' }).select('+integrationToken')
      : projectId
        ? await Project.findOne({ _id: projectId, status: 'active' })
        : await Project.findOne({ slug: projectSlug, status: 'active' }))
    if (!project) {
      return response.status(404).json({ success: false, message: 'Selected project is not available' })
    }

    if (metaLeadId) {
      const exactMetaDuplicate = await Lead.findOne({ metaLeadId })
      if (exactMetaDuplicate) {
        if (!String(exactMetaDuplicate.phone || '').trim() && phone) {
          await Lead.updateOne({ _id: exactMetaDuplicate._id }, { $set: { phone } })
        }
        return response.status(200).json({ success: true, duplicate: true, message: 'This Meta lead was already received', leadId: exactMetaDuplicate.id, assigned: Boolean(exactMetaDuplicate.assignedTo) })
      }
    }
    if ((integrationToken || request.externalIntegration || request.publicFormProjectSlug) && !isMetaLead) {
      // The same person filling the form again (any number format) within 30 days does not
      // make a new lead; the existing one only counts the repeat.
      const duplicateSince = new Date(Date.now() - DUPLICATE_DAYS * 24 * 60 * 60 * 1000)
      const contactMatches = [...(email ? [{ email }] : []), ...phoneVariants(phone).map((value) => ({ phone: value }))]
      if (contactMatches.length) {
        const duplicate = await Lead.findOne({ projectId: project._id, createdAt: { $gte: duplicateSince }, $or: contactMatches }, null, { sort: { createdAt: -1 } })
        if (duplicate) {
          await Lead.updateOne({ _id: duplicate._id }, { $inc: { repeatSubmissions: 1 }, $set: { lastRepeatAt: new Date() }, $addToSet: { weakReasons: REPEAT_REASON } }, { timestamps: false })
          return response.status(200).json({ success: true, duplicate: true, message: 'This lead was already received', leadId: duplicate.id, assigned: Boolean(duplicate.assignedTo) })
        }
      }
    }

    const settings = await Setting.findOne({ key: 'crm' })
    const knownBodyFields = new Set([
      ...exactPhoneAliases,
      'name', 'fullname', 'yourname', 'clientname', 'customername', 'firstname', 'lastname',
      'email', 'emailaddress', 'youremail', 'clientemail', 'customeremail',
      'projectslug', 'projectid', 'budget', 'estimatedbudget', 'yourbudget',
      'propertytype', 'property', 'ourvillas', 'sbdvillas', 'villatype', 'villadetails', 'villaselection', 'selectvilla', 'villa', 'plotsize', 'unittype',
      'message', 'comments', 'requirements', 'description', 'yourmessage', 'notes',
      'source', 'task', 'status', 'followupat', 'followupnote', 'assignedto',
      'date', 'time', 'pageurl', 'useragent', 'remoteip', 'poweredby', 'formid', 'formname', 'metaleadid', 'leadgenid', 'metapageid', 'metaformid', 'metaadid', 'metacreatedat', 'metarecoverysource', 'pageid', 'adid', 'createdtime',
      'turnstiletoken', 'cfturnstileresponse', 'fields', 'formfields', 'data',
    ])
    const matchedPhoneNormalized = matchedPhoneKey ? normalizeFieldName(matchedPhoneKey) : ''
    const customFields = {}
    if (unverifiedMetaPhone) customFields['Unverified phone'] = unverifiedMetaPhone
    if (unverifiedMetaEmail) customFields['Unverified email'] = unverifiedMetaEmail
    for (const [key, value] of flattenIncomingPayload(body)) {
      const normalizedKey = normalizeFieldName(key)
      const strippedNoLabel = normalizedKey.replace(/^nolabel/, '')
      if (
        knownBodyFields.has(normalizedKey)
        || (strippedNoLabel && knownBodyFields.has(strippedNoLabel))
        || (phone && matchedPhoneNormalized && normalizedKey === matchedPhoneNormalized)
        || normalizedKey.includes('projectslug')
        || normalizedKey.includes('projectid')
      ) continue
      if (value === undefined || value === null || value === '') continue
      customFields[key] = value
    }

    const { lead, assignedTo } = await withLeadAssignment(settings, project, async (selectedAssistantId) => ({
      assignedTo: selectedAssistantId,
      lead: await Lead.create({
        name,
        phone,
        email,
        projectId: project.id,
        projectName: project.name,
        projectSlug: project.slug,
        budget,
        propertyType,
        message,
        customFields,
        weakReasons: weakLeadReasons(customFields),
        metaLeadId: metaLeadId || undefined,
        metaPageId,
        metaFormId,
        metaAdId,
        metaCreatedAt,
        metaRecoverySource,
        source: request.leadSource || (integrationToken ? 'Connected Website' : request.publicFormProjectSlug ? 'Public CRM Form' : request.is('application/x-www-form-urlencoded') ? 'Website - Elementor' : 'Manual CRM'),
        status: 'New',
        task: settings?.defaultTask || 'Contact Lead',
        assignedTo: selectedAssistantId,
        assignedAt: selectedAssistantId ? new Date() : null,
      }),
    }))

    void notifyNewLead({ lead, assistantId: assignedTo, settings }).catch((notifyError) => {
      console.error('Lead notification error:', notifyError.message)
    })

    void broadcastLeadEvent({ eventType: 'new_lead', lead, assignedTo }).catch((broadcastError) => {
      console.error('Realtime lead broadcast error:', broadcastError.message)
    })

    return response.status(200).json({
      success: true,
      message: 'Your inquiry has been submitted successfully',
      leadId: lead.id,
      assigned: Boolean(assignedTo),
    })
  } catch (error) {
    if (error.code === 11000 && request.body?.metaLeadId) {
      const duplicate = await Lead.findOne({ metaLeadId: String(request.body.metaLeadId) })
      if (duplicate) return response.status(200).json({ success: true, duplicate: true, message: 'This Meta lead was already received', leadId: duplicate.id, assigned: Boolean(duplicate.assignedTo) })
    }
    return next(error)
  }
}

// Labels public-form leads by the ad that brought the visitor (UTM / click IDs sent by the landing page).
function publicFormSource(body = {}) {
  const utmSource = String(body.utm_source || '').trim().toLowerCase().slice(0, 40)
  if (body.fbclid || /^(fb|facebook|ig|instagram|meta|an|msg)\b/.test(utmSource)) return 'Facebook Ads Funnel'
  if (body.gclid || /google|youtube/.test(utmSource)) return 'Google Ads Funnel'
  if (/tiktok/.test(utmSource) || body.ttclid) return 'TikTok Ads Funnel'
  if (utmSource) return `Landing Page (${utmSource.replace(/[^a-z0-9 ._-]/g, '')})`
  return 'Public CRM Form'
}

function createPublicFormLead(request, response, next) {
  request.publicFormProjectSlug = String(request.params.projectSlug || '').trim()
  request.leadSource = publicFormSource(request.body)
  return createLead(request, response, next)
}

async function listLeads(request, response, next) {
  try {
    const leads = await readLeads(request.query?.compact === 'true')
    return response.json({ success: true, leads })
  } catch (error) {
    return next(error)
  }
}

async function updateLeadStatus(request, response, next) {
  try {
    const allowedStatuses = ['New', 'No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Closed', 'Lost']
    const status = String(request.body.status || '').trim()

    if (!allowedStatuses.includes(status)) {
      return response.status(400).json({ success: false, message: 'Please select a valid lead status' })
    }

    const update = { status }
    if (finishedStatuses.includes(status)) Object.assign(update, { followUpAt: null, followUpNote: '', task: 'No Task' })
    if (retryStatuses.includes(status)) {
      const retryAt = request.body.followUpAt ? new Date(request.body.followUpAt) : null
      if (!retryAt || !Number.isFinite(retryAt.getTime()) || retryAt <= new Date()) return response.status(400).json({ success: false, message: 'No Answer / Call Disconnected requires a future next-call date and time' })
      Object.assign(update, { followUpAt: retryAt, followUpNote: String(request.body.followUpNote || '').trim(), task: 'Call Back' })
    }
    const lead = await Lead.findByIdAndUpdate(
      request.params.id,
      update,
      { returnDocument: 'after', runValidators: true },
    )
    if (!lead) {
      return response.status(404).json({ success: false, message: 'Lead not found' })
    }

    return response.json({
      success: true,
      message: 'Lead progress updated',
      lead,
    })
  } catch (error) {
    return next(error)
  }
}

async function updateLeadFollowUp(request, response, next) {
  try {
    const rating = Number(request.body.rating || 0)
    const followUpNote = String(request.body.followUpNote || '').trim()
    const followUpAt = request.body.followUpAt ? new Date(request.body.followUpAt) : null

    if (!Number.isInteger(rating) || rating < 0 || rating > 5) {
      return response.status(400).json({ success: false, message: 'Rating must be between 0 and 5' })
    }
    if (followUpAt && Number.isNaN(followUpAt.getTime())) {
      return response.status(400).json({ success: false, message: 'Please select a valid follow-up date and time' })
    }

    const existingLead = await Lead.findById(request.params.id)
    if (!existingLead) return response.status(404).json({ success: false, message: 'Lead not found' })
    if (finishedStatuses.includes(existingLead.status) && followUpAt) return response.status(409).json({ success: false, message: 'Reopen this lead before scheduling a follow-up' })
    if (retryStatuses.includes(existingLead.status) && (!followUpAt || followUpAt <= new Date())) return response.status(400).json({ success: false, message: 'No Answer / Call Disconnected requires a future next-call date and time' })
    const update = {
      rating,
      followUpAt,
      followUpNote: followUpAt ? followUpNote : '',
      followUpNotifiedAt: null,
      overdueNotifiedAt: null,
    }
    if (followUpAt) update.status = [...retryStatuses, 'Already in Contact'].includes(existingLead.status) ? existingLead.status : 'Follow-up'

    const lead = await Lead.findOneAndUpdate(
      { _id: request.params.id, status: existingLead.status },
      update,
      { returnDocument: 'after', runValidators: true },
    )
    if (!lead) {
      return response.status(404).json({ success: false, message: 'Lead not found' })
    }

    return response.json({
      success: true,
      message: followUpAt ? 'Follow-up scheduled successfully' : 'Lead rating updated',
      lead,
    })
  } catch (error) {
    return next(error)
  }
}

async function updateLeadActivity(request, response, next) {
  try {
    const crmSettings = request.activitySettings || await Setting.findOne({ key: 'crm' })
    const allowedStatuses = ['New', 'No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Closed', 'Sale Closed', 'Lost']
    const status = String(request.body.status || '').trim()
    const contactNote = String(request.body.contactNote || '').trim()
    const closeReason = String(request.body.closeReason || '').trim()
    const saleProperty = String(request.body.saleProperty || '').trim()
    const saleAmount = String(request.body.saleAmount || '').trim()
    const saleDate = request.body.saleDate ? new Date(request.body.saleDate) : null
    const salePaymentStatus = String(request.body.salePaymentStatus || '').trim()
    const commissionInput = String(request.body.saleCommission === '' || request.body.saleCommission === undefined ? (crmSettings?.defaultCommissionPercent || 0) : request.body.saleCommission).replace('%', '').trim()
    const saleCommissionValue = commissionInput === '' ? 0 : Number(commissionInput)
    const saleCommission = `${saleCommissionValue}%`
    const followUpNote = String(request.body.followUpNote || '').trim()
    const scheduleFollowUp = !finishedStatuses.includes(status) && (request.body.scheduleFollowUp === true || retryStatuses.includes(status))
    const rating = Number(request.body.rating || 0)
    const followUpAt = scheduleFollowUp && request.body.followUpAt ? new Date(request.body.followUpAt) : null

    if (!allowedStatuses.includes(status)) {
      return response.status(400).json({ success: false, message: 'Please select a valid lead status' })
    }
    if (status === 'New') return response.status(400).json({ success: false, message: 'Select the call outcome before saving activity; New is for leads without a recorded outcome' })
    if (status !== 'Sale Closed' && !contactNote) {
      return response.status(400).json({ success: false, message: 'Please write what was discussed with the lead' })
    }
    if (status === 'Closed' && !closeReason) {
      return response.status(400).json({ success: false, message: 'Please write why this lead was closed' })
    }
    if (status === 'Sale Closed') {
      if (!saleProperty || !saleAmount || !saleDate || Number.isNaN(saleDate.getTime())) {
        return response.status(400).json({ success: false, message: 'Property, final sale amount and closing date are required' })
      }
      if (crmSettings?.requirePaymentStatus !== false && !['Pending', 'Partial', 'Paid'].includes(salePaymentStatus)) {
        return response.status(400).json({ success: false, message: 'Please select a valid payment status' })
      }
      if (!Number.isFinite(saleCommissionValue) || saleCommissionValue < 0 || saleCommissionValue > 100) {
        return response.status(400).json({ success: false, message: 'Assistant commission must be between 0% and 100%' })
      }
    }
    if (!Number.isInteger(rating) || rating < 0 || rating > 5) {
      return response.status(400).json({ success: false, message: 'Rating must be between 0 and 5' })
    }
    if (scheduleFollowUp && !followUpAt) {
      return response.status(400).json({ success: false, message: 'Please select the next follow-up date and time' })
    }
    if (followUpAt && Number.isNaN(followUpAt.getTime())) {
      return response.status(400).json({ success: false, message: 'Please select a valid follow-up date and time' })
    }

    if (retryStatuses.includes(status) && followUpAt <= new Date()) return response.status(400).json({ success: false, message: 'No Answer / Call Disconnected requires a future next-call date and time' })

    const contactedAt = new Date()
    const actor = request.assistant || request.admin
    const activityNote = contactNote || `Sale closed for ${saleProperty} at ${saleAmount}`
    const existingLead = request.activityLead || await Lead.findById(request.params.id)
    if (!existingLead) {
      return response.status(404).json({ success: false, message: 'Lead not found' })
    }
    if (request.assistant) {
      const ruleError = checkAssistantUpdate({ status, contactNote, closeReason, followUpAt, existingFollowUpAt: existingLead.followUpAt })
      if (ruleError) return response.status(400).json({ success: false, message: ruleError })
    }
    if (existingLead.status === 'Already in Contact' && status === 'Sale Closed') {
      return response.status(409).json({ success: false, message: 'Update this lead to Contacted, Follow-up, Qualified or Negotiation before closing a sale' })
    }
    if (request.body.expectedUpdatedAt && +new Date(request.body.expectedUpdatedAt) !== +new Date(existingLead.updatedAt)) {
      return response.status(409).json({ success: false, message: 'This lead changed since you opened it. Close and reopen it to review the latest data before saving.' })
    }
    const finalStatus = status
    const leadUpdate = {
      status: finalStatus,
      rating,
      followUpAt,
      followUpNote: followUpAt ? followUpNote : '',
      followUpNotifiedAt: null,
      overdueNotifiedAt: null,
      closeReason: status === 'Lost' ? contactNote : status === 'Closed' ? closeReason : '',
      lastContactMethod: 'Update',
      lastContactNote: activityNote,
      lastContactAt: contactedAt,
    }
    if (finishedStatuses.includes(status)) leadUpdate.task = 'No Task'
    else if (retryStatuses.includes(status)) leadUpdate.task = 'Call Back'
    else if (finishedStatuses.includes(existingLead.status)) leadUpdate.task = 'Contact Lead'
    if (status === 'Sale Closed') {
      Object.assign(leadUpdate, {
        task: 'No Task',
        saleProperty,
        saleAmount,
        saleDate,
        salePaymentStatus,
        saleCommission,
        saleClosedBy: actor?.id || null,
        saleClosedByName: actor?.name || 'Admin',
      })
    }
    // Internal bulk preparation validates every selected lead before any write.
    if (request.prepareActivityUpdate) return response.json({ leadUpdate, history: {
      method: 'Update', note: activityNote, status: finalStatus, rating, contactedAt,
      updatedById: actor?.id || null, updatedByName: actor?.name || 'Admin',
    } })
    const lead = await Lead.findOneAndUpdate(
      { _id: request.params.id, updatedAt: existingLead.updatedAt, archivedAt: null, ...(request.assistant ? { assignedTo: request.assistant.id } : {}) },
      {
        $set: leadUpdate,
        ...(isReschedule(existingLead.followUpAt, followUpAt) ? { $inc: { rescheduleCount: 1 } } : {}),
        $push: {
          interactionHistory: {
            method: 'Update',
            note: activityNote,
            status: finalStatus,
            rating,
            contactedAt,
            updatedById: actor?.id || null,
            updatedByName: actor?.name || 'Admin',
          },
        },
      },
      { returnDocument: 'after', runValidators: true },
    )
    if (!lead) {
      return response.status(409).json({ success: false, message: 'Lead changed or is no longer available. Close and reopen it before saving.' })
    }

    return response.json({
      success: true,
      message: followUpAt ? 'Lead updated and follow-up scheduled' : 'Lead activity updated successfully',
      lead,
    })
  } catch (error) {
    return next(error)
  }
}

async function assignLead(request, response, next) {
  try {
    const assignedTo = request.body.assignedTo || null
    if (assignedTo) {
      const assistant = await User.findOne({ _id: assignedTo, role: 'agent', isActive: true })
      if (!assistant) return response.status(400).json({ success: false, message: 'Please select an active assistant' })
    }
    const lead = await Lead.findByIdAndUpdate(
      request.params.id,
      { assignedTo, assignedAt: assignedTo ? new Date() : null, assignmentEmailStatus: '', assignmentEmailUpdatedAt: null },
      { returnDocument: 'after', runValidators: true },
    )
    if (!lead) return response.status(404).json({ success: false, message: 'Lead not found' })

    if (assignedTo) {
      void notifyLeadAssigned({ lead, assistantId: assignedTo }).catch((notifyError) => {
        console.error('Lead assignment notification error:', notifyError.message)
      })

      void broadcastLeadEvent({ eventType: 'lead_assigned', lead, assignedTo }).catch((broadcastError) => {
        console.error('Realtime lead assignment broadcast error:', broadcastError.message)
      })
    }

    return response.json({ success: true, message: assignedTo ? 'Lead assigned successfully' : 'Lead unassigned', lead })
  } catch (error) {
    return next(error)
  }
}

async function updateLeadTask(request, response, next) {
  try {
    const allowedTasks = ['Contact Lead', 'Call Back', 'Send Details', 'Site Visit', 'Meeting', 'Payment Follow-up', 'Documentation', 'No Task']
    const task = String(request.body.task || '').trim()
    if (!allowedTasks.includes(task)) {
      return response.status(400).json({ success: false, message: 'Please select a valid task' })
    }
    const scope = { _id: request.params.id, archivedAt: null, ...(request.assistant ? { assignedTo: request.assistant.id } : {}) }
    const existing = await Lead.findOne(scope)
    if (!existing) return response.status(404).json({ success: false, message: 'Lead not found or no longer assigned to you' })
    if (finishedStatuses.includes(existing.status)) return response.status(409).json({ success: false, message: 'Reopen this lead before changing its task' })
    if (existing.task === task) return response.json({ success: true, message: 'Task is already selected', lead: existing })
    const actor = request.assistant || request.admin
    const taskUpdatedAt = new Date()
    const lead = await Lead.findOneAndUpdate({ ...scope, task: existing.task, status: existing.status }, {
      $set: { task, taskUpdatedAt },
      $push: { taskHistory: { task, previousTask: existing.task, updatedAt: taskUpdatedAt, updatedById: actor?.id, updatedByName: actor?.name || 'Admin' } },
    }, { returnDocument: 'after', runValidators: true })
    if (!lead) return response.status(409).json({ success: false, message: 'Lead changed while saving. Refresh and try again.' })
    return response.json({ success: true, message: 'Lead task updated', lead })
  } catch (error) {
    return next(error)
  }
}

async function archiveLead(request, response, next) {
  try {
    const archiveReason = String(request.body.archiveReason || '').trim()
    if (!archiveReason) return response.status(400).json({ success: false, message: 'Please write why this lead is being archived' })
    const lead = await Lead.findOneAndUpdate(
      { _id: request.params.id, archivedAt: null },
      {
        archivedAt: new Date(),
        archiveReason,
        archivedBy: request.admin.id,
        archivedByName: request.admin.name,
        followUpAt: null,
        followUpNote: '',
      },
      { returnDocument: 'after' },
    )
    if (!lead) return response.status(404).json({ success: false, message: 'Lead not found or already archived' })
    return response.json({ success: true, message: 'Lead archived successfully', lead })
  } catch (error) {
    return next(error)
  }
}

async function listArchivedLeads(_request, response, next) {
  try {
    const leads = await Lead.find({ archivedAt: { $ne: null } }).sort({ archivedAt: -1 })
    return response.json({ success: true, leads })
  } catch (error) {
    return next(error)
  }
}

async function restoreLead(request, response, next) {
  try {
    const lead = await Lead.findOneAndUpdate(
      { _id: request.params.id, archivedAt: { $ne: null } },
      { archivedAt: null, archiveReason: '', archivedBy: null, archivedByName: '' },
      { returnDocument: 'after' },
    )
    if (!lead) return response.status(404).json({ success: false, message: 'Archived lead not found' })
    return response.json({ success: true, message: 'Lead restored successfully', lead })
  } catch (error) {
    return next(error)
  }
}

async function permanentlyDeleteLead(request, response, next) {
  try {
    const lead = await Lead.findOne({ _id: request.params.id, archivedAt: { $ne: null } })
    if (!lead) return response.status(404).json({ success: false, message: 'Archived lead not found' })
    if (lead.metaLeadId) {
      const discardedDelivery = await MetaLeadDelivery.findOneAndUpdate(
        { metaLeadId: lead.metaLeadId, status: { $ne: 'processing' } },
        {
          $set: {
            status: 'discarded',
            leadId: null,
            nextRetryAt: null,
            lastErrorCode: 'CRM_LEAD_PERMANENTLY_DELETED',
            lastError: 'The archived CRM lead was permanently deleted by an administrator.',
          },
          $unset: { encryptedLeadSnapshot: 1 },
        },
        { returnDocument: 'after' },
      )
      if (!discardedDelivery) {
        const deliveryExists = await MetaLeadDelivery.exists({ metaLeadId: lead.metaLeadId })
        if (deliveryExists) {
          return response.status(409).json({
            success: false,
            message: 'This Meta lead is currently processing. Wait for it to finish, then try permanent deletion again.',
          })
        }
        try {
          await MetaLeadDelivery.create({
            metaLeadId: lead.metaLeadId,
            projectId: lead.projectId || null,
            pageId: lead.metaPageId || 'legacy-deleted-lead',
            formId: lead.metaFormId || '',
            adId: lead.metaAdId || '',
            webhookValue: { permanentlyDeleted: true },
            source: ['webhook', 'reconciliation'].includes(lead.metaRecoverySource) ? lead.metaRecoverySource : 'webhook',
            signatureVerified: false,
            routingStatus: lead.projectId ? 'bound' : 'unassigned',
            routeBoundAt: lead.projectId ? new Date() : null,
            status: 'discarded',
            nextRetryAt: null,
            lastErrorCode: 'CRM_LEAD_PERMANENTLY_DELETED',
            lastError: 'The archived CRM lead was permanently deleted by an administrator.',
          })
        } catch (error) {
          if (error?.code === 11000) {
            return response.status(409).json({
              success: false,
              message: 'This Meta lead started processing while it was being deleted. Wait for it to finish, then try again.',
            })
          }
          throw error
        }
      }
    }
    const deletion = await Lead.deleteOne({ _id: lead._id, archivedAt: { $ne: null } })
    if (!deletion.deletedCount) return response.status(409).json({ success: false, message: 'Lead changed while it was being deleted. Refresh and try again.' })
    return response.json({ success: true, message: 'Lead permanently deleted' })
  } catch (error) {
    return next(error)
  }
}

module.exports = {
  phoneVariants, archiveLead, assignLead, createLead, createPublicFormLead, publicFormSource, listArchivedLeads, listLeads, permanentlyDeleteLead, restoreLead, updateLeadStatus, updateLeadFollowUp, updateLeadActivity, updateLeadTask }
