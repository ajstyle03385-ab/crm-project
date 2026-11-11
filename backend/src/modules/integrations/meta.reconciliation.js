const crypto = require('crypto')
const Lead = require('../../models/Lead.model')
const MetaConnection = require('../../models/MetaConnection.model')
const MetaLeadDelivery = require('../../models/MetaLeadDelivery.model')
const MetaPageOwnership = require('../../models/MetaPageOwnership.model')
const MetaReconciliationJob = require('../../models/MetaReconciliationJob.model')
const Project = require('../../models/Project.model')
const { decryptToken } = require('./meta.crypto')
const { graphRequest } = require('./meta.graph')

const maximumForms = () => Math.min(Math.max(Number(process.env.META_RECONCILE_MAX_FORMS || 500), 1), 5000)
const maximumLeadsPerForm = () => Math.min(Math.max(Number(process.env.META_RECONCILE_MAX_LEADS_PER_FORM || 250), 1), 5000)
const lookbackDays = () => Math.min(Math.max(Number(process.env.META_RECONCILE_LOOKBACK_DAYS || 7), 1), 90)
const reconciliationLeaseMs = 5 * 60 * 1000

function activeJobKey(connectionId) {
  return `meta-reconciliation:${String(connectionId)}`
}

async function heartbeatReconciliation(jobId, leaseId) {
  const heartbeat = await MetaReconciliationJob.updateOne(
    { _id: jobId, status: 'processing', leaseId },
    { $set: { leaseExpiresAt: new Date(Date.now() + reconciliationLeaseMs) }, $currentDate: { updatedAt: true } },
  )
  if (!heartbeat.matchedCount) {
    const error = new Error('This recovery job lease was lost to another worker.')
    error.code = 'META_RECONCILIATION_LEASE_LOST'
    throw error
  }
}

function automaticReconciliationIntervalMs() {
  const configured = Number(process.env.META_AUTO_RECONCILE_INTERVAL_HOURS ?? 6)
  if (configured === 0) return 0
  const hours = Number.isFinite(configured) ? Math.min(Math.max(configured, 1), 168) : 6
  return hours * 60 * 60 * 1000
}

async function upsertRecoveredDelivery({ projectId, connectionId, pageId, formId, metaLead, allowRouteBinding = false }, DeliveryModel = MetaLeadDelivery) {
  const metaLeadId = String(metaLead.id || '')
  if (!metaLeadId) return { queued: false }
  const route = projectId && connectionId
    ? { projectId, connectionId, routingStatus: 'bound', routeBoundAt: new Date() }
    : {}
  const result = await DeliveryModel.updateOne(
    { metaLeadId },
    {
      $setOnInsert: {
        metaLeadId,
        ...route,
        pageId: String(pageId),
        formId: String(metaLead.form_id || formId || ''),
        adId: String(metaLead.ad_id || ''),
        webhookValue: {
          leadgen_id: metaLeadId,
          page_id: String(pageId),
          form_id: String(metaLead.form_id || formId || ''),
          ad_id: String(metaLead.ad_id || ''),
          created_time: metaLead.created_time || null,
          reconciled: true,
        },
        source: 'reconciliation',
        signatureVerified: false,
        status: 'pending',
        nextRetryAt: new Date(),
      },
    },
    { upsert: true },
  )
  if (result.upsertedCount) return { queued: true }
  if (projectId && connectionId && allowRouteBinding) {
    await DeliveryModel.updateOne(
      {
        metaLeadId,
        routingStatus: { $ne: 'bound' },
        $or: [{ projectId: null }, { projectId: { $exists: false } }],
      },
      { $set: route },
    )
  }
  const replay = await DeliveryModel.updateOne(
    { metaLeadId, status: 'failed', ...(projectId ? { projectId } : {}) },
    { $set: { status: 'retry', attempts: 0, nextRetryAt: new Date(), lastErrorCode: '', lastError: 'Recovered by reconciliation and queued again' }, $inc: { replayCount: 1 }, $currentDate: { lastReplayAt: true } },
  )
  if (replay.modifiedCount) return { queued: true }
  if (Lead.db?.readyState === 1 && typeof Lead.exists === 'function') {
    try {
      const missingPhoneLead = await Lead.exists({ metaLeadId, $or: [{ phone: '' }, { phone: null }, { phone: { $exists: false } }] })
      if (missingPhoneLead) {
        const repairReplay = await DeliveryModel.updateOne(
          { metaLeadId, status: 'completed', ...(projectId ? { projectId } : {}) },
          { $set: { status: 'retry', attempts: 0, nextRetryAt: new Date(), lastErrorCode: '', lastError: 'Re-queued to backfill missing lead phone number' }, $inc: { replayCount: 1 }, $currentDate: { lastReplayAt: true } },
        )
        return { queued: Boolean(repairReplay.modifiedCount) }
      }
    } catch {
      // Ignore if Lead model is mocked or unavailable in unit tests.
    }
  }
  return { queued: false }
}

function hasLeadgenSubscription(result) {
  const appId = String(process.env.META_APP_ID || '')
  const subscriptions = Array.isArray(result?.data) ? result.data : []
  return subscriptions.some((item) => {
    if (String(item.id || '') !== appId) return false
    return Array.isArray(item.subscribed_fields) && item.subscribed_fields.includes('leadgen')
  })
}

async function ensurePageLeadgenSubscription(connection, accessToken, requestGraph = graphRequest) {
  const path = `${encodeURIComponent(connection.pageId)}/subscribed_apps`
  let current = await requestGraph(`${path}?fields=id,name,subscribed_fields`, accessToken)
  if (hasLeadgenSubscription(current)) return
  const subscribed = await requestGraph(`${path}?subscribed_fields=leadgen`, accessToken, { method: 'POST' })
  if (subscribed.success !== true) {
    const error = new Error('Meta did not accept automatic repair of the Page leadgen subscription.')
    error.code = 'META_SUBSCRIPTION_REPAIR_FAILED'
    throw error
  }
  current = await requestGraph(`${path}?fields=id,name,subscribed_fields`, accessToken)
  if (!hasLeadgenSubscription(current)) {
    const error = new Error('The Page leadgen subscription could not be confirmed after repair.')
    error.code = 'META_SUBSCRIPTION_NOT_CONFIRMED'
    throw error
  }
}

async function pageForms(connection, accessToken, { after = '', onPage } = {}) {
  if (connection.formId) return { forms: [{ id: connection.formId }], truncated: false, nextAfter: '' }
  const formLimit = maximumForms()
  const forms = []
  let cursor = String(after || '')
  let truncated = false
  let requests = 0
  while (forms.length < formLimit && requests < 50) {
    requests += 1
    const query = new URLSearchParams({ fields: 'id,name,status', limit: String(Math.min(100, formLimit - forms.length)) })
    if (cursor) query.set('after', cursor)
    const result = await graphRequest(`${encodeURIComponent(connection.pageId)}/leadgen_forms?${query.toString()}`, accessToken)
    const pageForms = (Array.isArray(result.data) ? result.data : []).filter((form) => form.id)
    for (const form of pageForms) if (!forms.some((existing) => String(existing.id) === String(form.id))) forms.push(form)
    cursor = String(result.paging?.cursors?.after || '')
    await onPage?.()
    if (!result.paging?.next || !cursor) { cursor = ''; break }
    if (!pageForms.length) { truncated = true; break }
    if (forms.length >= formLimit) truncated = true
  }
  if (requests >= 50 && cursor) truncated = true
  return { forms, truncated, nextAfter: cursor }
}

function metaLeadCreatedAt(lead) {
  const createdAt = typeof lead.created_time === 'number' ? lead.created_time * 1000 : Date.parse(lead.created_time)
  return Number.isFinite(createdAt) ? createdAt : null
}

async function scanFormLeadPages({ formId, accessToken, after = '', limit, cutoff, onLead, onPage, stopAtLeadId = '', requestGraph = graphRequest }) {
  let cursor = String(after || '')
  let scanned = 0
  let found = 0
  let queued = 0
  let reachedCutoff = false
  let anchorFound = false
  let firstLeadId = ''
  while (scanned < limit) {
    const query = new URLSearchParams({ fields: 'id,created_time,ad_id,form_id', limit: String(Math.min(100, limit - scanned)) })
    if (cursor) query.set('after', cursor)
    const leads = await requestGraph(`${encodeURIComponent(formId)}/leads?${query.toString()}`, accessToken)
    const pageRecords = Array.isArray(leads.data) ? leads.data : []
    if (!firstLeadId && pageRecords[0]?.id) firstLeadId = String(pageRecords[0].id)
    if (stopAtLeadId && pageRecords.some((lead) => String(lead.id || '') === String(stopAtLeadId))) anchorFound = true
    scanned += pageRecords.length
    const records = pageRecords.filter((lead) => {
      const createdAt = metaLeadCreatedAt(lead)
      if (createdAt !== null && createdAt < cutoff) {
        reachedCutoff = true
        return false
      }
      return true
    })
    found += records.length
    for (const metaLead of records) {
      const result = await onLead(metaLead)
      if (result?.queued) queued += 1
    }
    await onPage?.()
    const nextCursor = String(leads.paging?.cursors?.after || '')
    if (anchorFound || reachedCutoff || !leads.paging?.next || !nextCursor || !pageRecords.length) {
      cursor = ''
      break
    }
    cursor = nextCursor
  }
  return { scanned, found, queued, nextAfter: cursor, truncated: Boolean(cursor), reachedCutoff, anchorFound, firstLeadId }
}

async function processMetaReconciliation(jobId) {
  const leaseId = crypto.randomUUID()
  const job = await MetaReconciliationJob.findOneAndUpdate(
    { _id: jobId, status: { $in: ['queued', 'retry'] }, nextRetryAt: { $lte: new Date() } },
    { $set: { status: 'processing', leaseId, leaseExpiresAt: new Date(Date.now() + reconciliationLeaseMs), truncated: false }, $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  )
  if (!job) return MetaReconciliationJob.findById(jobId)
  let connection
  try {
    connection = await MetaConnection.findOne({ _id: job.connectionId, projectId: job.projectId, status: 'active' })
      .select('+encryptedAccessToken +reconciliationCursors +reconciliationFormCursor')
      .populate({ path: 'projectId', match: { status: 'active' }, select: '_id' })
    if (!connection?.projectId) throw new Error('The Meta connection or CRM project is inactive. Reactivate the project and reconnect Facebook before recovery.')
    const ownership = await MetaPageOwnership.findOne({ pageId: connection.pageId, projectId: connection.projectId._id })
    if (!ownership) {
      const error = new Error('This Page is not safely owned by the selected CRM project. Reconnect it before recovery.')
      error.code = 'META_PAGE_OWNERSHIP_MISSING'
      throw error
    }
    const accessToken = decryptToken(connection.encryptedAccessToken)
    await ensurePageLeadgenSubscription(connection, accessToken)
    await heartbeatReconciliation(job._id, leaseId)
    const formResult = await pageForms(connection, accessToken, {
      after: connection.reconciliationFormCursor,
      onPage: () => heartbeatReconciliation(job._id, leaseId),
    })
    let leadsFound = 0
    let deliveriesQueued = 0
    const lookbackCutoff = Date.now() - lookbackDays() * 24 * 60 * 60 * 1000
    const ownershipBoundary = ownership.firstConnectedAt || ownership.createdAt || connection.createdAt
    const ownershipCutoff = ownershipBoundary ? new Date(ownershipBoundary).getTime() - 5 * 60 * 1000 : 0
    const cutoff = Math.max(lookbackCutoff, Number.isFinite(ownershipCutoff) ? ownershipCutoff : 0)
    const cursors = { ...(connection.reconciliationCursors || {}) }
    for (const form of formResult.forms) {
      const leadLimit = maximumLeadsPerForm()
      const formId = String(form.id)
      let leadsSinceHeartbeat = 0
      const onLead = async (metaLead) => {
        const recovered = await upsertRecoveredDelivery({ projectId: connection.projectId._id, connectionId: connection._id, pageId: connection.pageId, formId, metaLead, allowRouteBinding: true })
        leadsSinceHeartbeat += 1
        if (leadsSinceHeartbeat >= 25) {
          leadsSinceHeartbeat = 0
          await heartbeatReconciliation(job._id, leaseId)
        }
        return recovered
      }
      let finalState = null
      const storedState = cursors[formId]
      if (storedState && typeof storedState === 'object') {
        const state = storedState
        const headBudget = Math.min(100, Math.max(Math.floor(leadLimit * 0.4), 1))
        const head = await scanFormLeadPages({ formId, accessToken, limit: headBudget, cutoff, onLead, onPage: () => heartbeatReconciliation(job._id, leaseId), stopAtLeadId: state.headAnchor || '' })
        leadsFound += head.found
        deliveriesQueued += head.queued
        if (state.headAnchor && !head.anchorFound && !head.reachedCutoff && head.nextAfter) {
          finalState = { olderCursor: head.nextAfter, headAnchor: head.firstLeadId || state.headAnchor }
        } else if (state.olderCursor && !head.reachedCutoff && leadLimit > head.scanned) {
          try {
            const continuation = await scanFormLeadPages({ formId, accessToken, after: state.olderCursor, limit: leadLimit - head.scanned, cutoff, onLead, onPage: () => heartbeatReconciliation(job._id, leaseId) })
            leadsFound += continuation.found
            deliveriesQueued += continuation.queued
            finalState = { olderCursor: continuation.nextAfter, headAnchor: head.firstLeadId || state.headAnchor }
          } catch (error) {
            if (error.transient || Number(error.status) >= 500) throw error
            finalState = { olderCursor: head.nextAfter, headAnchor: head.firstLeadId || state.headAnchor }
          }
        } else if (head.firstLeadId) finalState = { olderCursor: '', headAnchor: head.firstLeadId }
      } else {
        const scan = await scanFormLeadPages({ formId, accessToken, limit: leadLimit, cutoff, onLead, onPage: () => heartbeatReconciliation(job._id, leaseId) })
        leadsFound += scan.found
        deliveriesQueued += scan.queued
        if (scan.firstLeadId) finalState = { olderCursor: scan.nextAfter, headAnchor: scan.firstLeadId }
      }
      if (finalState) cursors[formId] = finalState
      else delete cursors[formId]
      if (finalState?.olderCursor) job.truncated = true
      await heartbeatReconciliation(job._id, leaseId)
    }
    job.status = 'completed'
    job.formsScanned = formResult.forms.length
    job.leadsFound = leadsFound
    job.deliveriesQueued = deliveriesQueued
    job.truncated = job.truncated || formResult.truncated
    job.nextRetryAt = null
    job.lastErrorCode = ''
    job.lastError = ''
    job.completedAt = new Date()
    job.activeKey = undefined
    job.leaseId = ''
    job.leaseExpiresAt = null
    connection.lastReconciledAt = job.completedAt
    connection.subscriptionStatus = 'active'
    connection.leadAccessStatus = formResult.forms.length ? 'verified' : 'no_forms'
    connection.lastCheckedAt = job.completedAt
    connection.lastError = ''
    connection.lastErrorTransient = false
    connection.reconciliationCursors = cursors
    connection.reconciliationFormCursor = formResult.nextAfter
    connection.markModified('reconciliationCursors')
    const automaticInterval = automaticReconciliationIntervalMs()
    connection.nextReconciliationAt = automaticInterval ? new Date(Date.now() + automaticInterval) : null
    await Promise.all([job.save(), connection.save()])
    return job
  } catch (error) {
    if (error.code === 'META_RECONCILIATION_LEASE_LOST') throw error
    const maximumAttempts = 3
    job.status = job.attempts >= maximumAttempts ? 'failed' : 'retry'
    job.nextRetryAt = job.status === 'retry' ? new Date(Date.now() + 2 ** Math.max(job.attempts - 1, 0) * 60 * 1000) : null
    job.lastErrorCode = String(error.code || '').slice(0, 100)
    job.lastError = String(error.message || 'Meta reconciliation failed').slice(0, 1000)
    job.leaseId = ''
    job.leaseExpiresAt = null
    if (job.status === 'failed') job.activeKey = undefined
    const connectionUpdate = {}
    if (String(error.code || '').startsWith('META_SUBSCRIPTION')) {
      connectionUpdate.subscriptionStatus = 'error'
      connectionUpdate.lastError = job.lastError
      connectionUpdate.lastErrorTransient = false
    }
    if (['10', '102', '190', '200', 'META_TOKEN_DECRYPT_FAILED'].includes(String(error.code || ''))) {
      connectionUpdate.status = 'error'
      connectionUpdate.lastError = job.lastError
      connectionUpdate.lastErrorTransient = false
    }
    await Promise.all([
      job.save(),
      connection && Object.keys(connectionUpdate).length ? MetaConnection.updateOne({ _id: connection._id }, { $set: connectionUpdate }) : null,
    ])
    throw error
  }
}

function scheduleMetaReconciliation(jobId, onCompleted) {
  const immediate = setImmediate(async () => {
    try {
      await processMetaReconciliation(jobId)
      await onCompleted?.()
    } catch (error) { console.error('Meta reconciliation failed:', error.message) }
  })
  immediate.unref?.()
}

async function processDueMetaReconciliations() {
  await queueDueMetaReconciliations()
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000)
  const now = new Date()
  await MetaReconciliationJob.updateMany(
    {
      status: 'processing',
      $or: [
        { leaseExpiresAt: { $lte: now } },
        { leaseExpiresAt: null, updatedAt: { $lt: staleBefore } },
        { leaseExpiresAt: { $exists: false }, updatedAt: { $lt: staleBefore } },
      ],
    },
    { $set: { status: 'retry', leaseId: '', leaseExpiresAt: null, nextRetryAt: now, lastError: 'Previous recovery attempt was interrupted; safely queued again' } },
  )
  const jobs = await MetaReconciliationJob.find({ status: { $in: ['queued', 'retry'] }, nextRetryAt: { $lte: new Date() } }).select('_id').sort({ nextRetryAt: 1 }).limit(2)
  const results = []
  for (const job of jobs) {
    try { results.push(await processMetaReconciliation(job.id)) } catch { results.push(null) }
  }
  return { attempted: results.length, failed: results.filter((result) => !result).length }
}

async function queueDueMetaReconciliations() {
  const intervalMs = automaticReconciliationIntervalMs()
  if (!intervalMs) return { queued: 0 }
  const now = new Date()
  const due = { $or: [{ nextReconciliationAt: { $lte: now } }, { nextReconciliationAt: null }, { nextReconciliationAt: { $exists: false } }] }
  const activeProjectIds = await Project.distinct('_id', { status: 'active' })
  if (!activeProjectIds.length) return { queued: 0 }
  const candidates = await MetaConnection.find({ projectId: { $in: activeProjectIds }, status: 'active', ...due }).select('_id projectId').sort({ nextReconciliationAt: 1 }).limit(2)
  let queued = 0
  for (const connection of candidates) {
    const claimed = await MetaConnection.findOneAndUpdate(
      { _id: connection._id, projectId: { $in: activeProjectIds }, status: 'active', ...due },
      { $set: { nextReconciliationAt: new Date(Date.now() + intervalMs) } },
      { returnDocument: 'after' },
    )
    if (!claimed) continue
    const activeJob = await MetaReconciliationJob.exists({ connectionId: claimed._id, status: { $in: ['queued', 'processing', 'retry'] } })
    if (!activeJob) {
      try {
        await MetaReconciliationJob.create({ projectId: claimed.projectId, connectionId: claimed._id, trigger: 'automatic', activeKey: activeJobKey(claimed._id) })
        queued += 1
      } catch (error) {
        if (error.code !== 11000) throw error
      }
    }
  }
  return { queued }
}

module.exports = { activeJobKey, automaticReconciliationIntervalMs, ensurePageLeadgenSubscription, processDueMetaReconciliations, processMetaReconciliation, queueDueMetaReconciliations, scanFormLeadPages, scheduleMetaReconciliation, upsertRecoveredDelivery }
