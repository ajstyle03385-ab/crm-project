const Lead = require('../../models/Lead.model')
const Project = require('../../models/Project.model')
const User = require('../../models/User.model')
const Setting = require('../../models/Setting.model')
const { readLeads } = require('./lead.store')

function normalizeFieldName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

function readIncomingField(body, aliases) {
  const normalizedAliases = aliases.map(normalizeFieldName)
  for (const [key, value] of Object.entries(body || {})) {
    const normalizedKey = normalizeFieldName(key)
    if (normalizedAliases.includes(normalizedKey)) return value
  }
  return ''
}

function readProjectReference(body, type) {
  const exactAliases = type === 'slug' ? ['projectSlug', 'project_slug'] : ['projectId', 'project_id']
  const exact = readIncomingField(body, exactAliases)
  if (exact) return exact
  const marker = type === 'slug' ? 'projectslug' : 'projectid'
  const matchingEntry = Object.entries(body || {}).find(([key]) => normalizeFieldName(key).includes(marker))
  return matchingEntry?.[1] || ''
}

async function createLead(request, response, next) {
  try {
    const body = request.body || {}
    const name = String(readIncomingField(body, ['name', 'fullName', 'yourName'])).trim()
    const phone = String(readIncomingField(body, ['phone', 'phoneNumber', 'contact', 'contactNumber', 'mobile', 'mobileNumber', 'whatsapp'])).trim()
    const email = String(readIncomingField(body, ['email', 'emailAddress'])).trim().toLowerCase()
    const projectSlug = String(readProjectReference(body, 'slug')).trim()
    const projectId = String(readProjectReference(body, 'id')).trim()
    const budget = String(readIncomingField(body, ['budget', 'estimatedBudget'])).trim()
    const propertyType = String(readIncomingField(body, ['propertyType', 'property_type', 'property', 'ourVillas', 'villaType', 'villaDetails', 'villaSelection', 'selectVilla', 'villa'])).trim()
    const message = String(readIncomingField(body, ['message', 'comments', 'requirements', 'description'])).trim()
    const metaLeadId = String(readIncomingField(body, ['metaLeadId', 'leadgenId', 'leadgen_id'])).trim()

    const integrationToken = String(request.params.integrationToken || '').trim()
    if (!name || !email || !phone || (!request.integrationProject && !integrationToken && !projectSlug && !projectId)) {
      return response.status(400).json({
        success: false,
        message: 'Name, email, phone and project are required',
      })
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return response.status(400).json({ success: false, message: 'Please enter a valid email address' })
    }
    if (!/^[+0-9()\-\s]{7,20}$/.test(phone)) {
      return response.status(400).json({
        success: false,
        message: 'Please enter a valid phone number',
      })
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
      if (exactMetaDuplicate) return response.status(200).json({ success: true, duplicate: true, message: 'This Meta lead was already received', leadId: exactMetaDuplicate.id, assigned: Boolean(exactMetaDuplicate.assignedTo) })
    }
    if (integrationToken || request.externalIntegration) {
      const duplicateSince = new Date(Date.now() - 2 * 60 * 1000)
      const duplicate = await Lead.findOne({ projectId: project._id, createdAt: { $gte: duplicateSince }, $or: [{ email }, { phone }] })
      if (duplicate) return response.status(200).json({ success: true, duplicate: true, message: 'This lead was already received', leadId: duplicate.id, assigned: Boolean(duplicate.assignedTo) })
    }

    const settings = await Setting.findOne({ key: 'crm' })
    const activeAssistants = settings?.autoAssignment === false
      ? []
      : await User.find({ role: 'agent', isActive: true }).select('_id createdAt').sort({ createdAt: 1 })
    let assignedTo = null
    if (activeAssistants.length > 0) {
      const workloads = await Promise.all(activeAssistants.map(async (assistant) => ({
        id: assistant._id,
        count: await Lead.countDocuments({
          assignedTo: assistant._id,
          archivedAt: null,
          status: { $nin: ['Closed', 'Sale Closed', 'Lost'] },
        }),
      })))
      workloads.sort((first, second) => first.count - second.count)
      const maximum = Number(settings?.maxOpenLeadsPerAssistant || 0)
      if (maximum === 0 || workloads[0].count < maximum) assignedTo = workloads[0].id
    }

    const knownBodyFields = new Set([
      'name', 'fullname', 'yourname', 'phone', 'phonenumber', 'contact', 'contactnumber', 'mobile', 'mobilenumber', 'whatsapp',
      'email', 'emailaddress', 'projectslug', 'projectid', 'budget', 'estimatedbudget', 'propertytype', 'property', 'ourvillas', 'villatype', 'villadetails', 'villaselection', 'selectvilla', 'villa',
      'message', 'comments', 'requirements', 'description', 'source', 'task', 'status', 'followupat', 'followupnote', 'assignedto',
      'date', 'time', 'pageurl', 'useragent', 'remoteip', 'poweredby', 'formid', 'formname', 'metaleadid', 'leadgenid', 'metaformid', 'metaadid',
    ])
    const customFields = {}
    for (const [key, value] of Object.entries(body)) {
      const normalizedKey = normalizeFieldName(key)
      if (knownBodyFields.has(normalizedKey) || normalizedKey.includes('projectslug') || normalizedKey.includes('projectid')) continue
      if (value === undefined || value === null || value === '') continue
      customFields[key] = value
    }

    const lead = await Lead.create({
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
      metaLeadId: metaLeadId || undefined,
      source: request.leadSource || (integrationToken ? 'Connected Website' : request.is('application/x-www-form-urlencoded') ? 'Website - Elementor' : 'CRM Form'),
      status: 'New',
      task: settings?.defaultTask || 'Contact Lead',
      assignedTo,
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

async function listLeads(_request, response, next) {
  try {
    const leads = await readLeads()
    return response.json({ success: true, leads })
  } catch (error) {
    return next(error)
  }
}

async function updateLeadStatus(request, response, next) {
  try {
    const allowedStatuses = ['New', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Closed', 'Lost']
    const status = String(request.body.status || '').trim()

    if (!allowedStatuses.includes(status)) {
      return response.status(400).json({ success: false, message: 'Please select a valid lead status' })
    }

    const lead = await Lead.findByIdAndUpdate(
      request.params.id,
      { status },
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

    const update = { rating, followUpAt, followUpNote }
    if (followUpAt) update.status = 'Follow-up'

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
      message: followUpAt ? 'Follow-up scheduled successfully' : 'Lead rating updated',
      lead,
    })
  } catch (error) {
    return next(error)
  }
}

async function updateLeadActivity(request, response, next) {
  try {
    const crmSettings = await Setting.findOne({ key: 'crm' })
    const allowedStatuses = ['New', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Closed', 'Sale Closed', 'Lost']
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
    const scheduleFollowUp = request.body.scheduleFollowUp === true
    const rating = Number(request.body.rating || 0)
    const followUpAt = scheduleFollowUp && request.body.followUpAt ? new Date(request.body.followUpAt) : null

    if (!allowedStatuses.includes(status)) {
      return response.status(400).json({ success: false, message: 'Please select a valid lead status' })
    }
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

    const contactedAt = new Date()
    const actor = request.assistant || request.admin
    const activityNote = contactNote || `Sale closed for ${saleProperty} at ${saleAmount}`
    const existingLead = await Lead.findById(request.params.id)
    if (!existingLead) {
      return response.status(404).json({ success: false, message: 'Lead not found' })
    }
    const finalStatus = status
    const leadUpdate = {
      status: finalStatus,
      rating,
      followUpAt: status === 'Sale Closed' ? null : followUpAt,
      followUpNote: status === 'Sale Closed' ? '' : followUpNote,
      closeReason: status === 'Closed' ? closeReason : '',
      lastContactMethod: 'Update',
      lastContactNote: activityNote,
      lastContactAt: contactedAt,
    }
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
    const lead = await Lead.findByIdAndUpdate(
      request.params.id,
      {
        $set: leadUpdate,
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
      return response.status(404).json({ success: false, message: 'Lead not found' })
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
      { assignedTo },
      { returnDocument: 'after', runValidators: true },
    )
    if (!lead) return response.status(404).json({ success: false, message: 'Lead not found' })
    return response.json({ success: true, message: assignedTo ? 'Lead assigned successfully' : 'Lead unassigned', lead })
  } catch (error) {
    return next(error)
  }
}

async function markWhatsAppContact(request, response, next) {
  try {
    const actor = request.assistant || request.admin
    const contactedAt = new Date()
    const existingLead = await Lead.findById(request.params.id)
    if (!existingLead) return response.status(404).json({ success: false, message: 'Lead not found' })
    const nextStatus = existingLead.status === 'New' ? 'Contacted' : existingLead.status
    const note = 'WhatsApp opened from CRM; connection/details sharing initiated.'
    const lead = await Lead.findByIdAndUpdate(request.params.id, {
      $set: { status: nextStatus, lastContactMethod: 'WhatsApp', lastContactNote: note, lastContactAt: contactedAt },
      $push: { interactionHistory: { method: 'WhatsApp', note, status: nextStatus, rating: existingLead.rating || 0, contactedAt, updatedById: actor?.id || null, updatedByName: actor?.name || 'Admin' } },
    }, { returnDocument: 'after', runValidators: true })
    return response.json({ success: true, message: 'WhatsApp contact recorded', lead })
  } catch (error) { return next(error) }
}

async function updateLeadTask(request, response, next) {
  try {
    const allowedTasks = ['Contact Lead', 'Call Back', 'Send Details', 'Site Visit', 'Meeting', 'Payment Follow-up', 'Documentation', 'No Task']
    const task = String(request.body.task || '').trim()
    if (!allowedTasks.includes(task)) {
      return response.status(400).json({ success: false, message: 'Please select a valid task' })
    }
    const lead = await Lead.findByIdAndUpdate(request.params.id, { task }, { new: true, runValidators: true })
    if (!lead) return response.status(404).json({ success: false, message: 'Lead not found' })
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
    const lead = await Lead.findOneAndDelete({ _id: request.params.id, archivedAt: { $ne: null } })
    if (!lead) return response.status(404).json({ success: false, message: 'Archived lead not found' })
    return response.json({ success: true, message: 'Lead permanently deleted' })
  } catch (error) {
    return next(error)
  }
}

module.exports = { archiveLead, assignLead, createLead, listArchivedLeads, listLeads, markWhatsAppContact, permanentlyDeleteLead, restoreLead, updateLeadStatus, updateLeadFollowUp, updateLeadActivity, updateLeadTask }
