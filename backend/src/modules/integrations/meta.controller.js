const crypto = require('crypto')
const MetaConnection = require('../../models/MetaConnection.model')
const MetaLeadDelivery = require('../../models/MetaLeadDelivery.model')
const Project = require('../../models/Project.model')
const { createLead } = require('../leads/lead.controller')
const { saveValidatedMetaConnection } = require('./meta.connection-service')
const { decryptToken, encryptToken } = require('./meta.crypto')
const { MetaConnectionValidationError, validateMetaPageConnection } = require('./meta.connection-validator')
const { graphRequest } = require('./meta.graph')
const { oauthCallbackUrl, oauthConfigured, oauthEnabled } = require('./meta.oauth')
const { processDueMetaReconciliations } = require('./meta.reconciliation')
const { getMetaVerifyToken, matchesMetaVerifyToken } = require('./meta.verify-token')

let deliveryDrainPromise = null

function publicBaseUrl(request) {
  return String(process.env.PUBLIC_API_URL || `${request.protocol}://${request.get('host')}`).replace(/\/$/, '')
}

function connectionHealth(connection) {
  if (connection.status === 'error') return 'reconnect_required'
  if (connection.subscriptionStatus === 'error') return 'error'
  if (connection.leadAccessStatus === 'error') return 'error'
  if (connection.lastErrorTransient) return 'needs_check'
  const expiries = [connection.tokenExpiresAt, connection.dataAccessExpiresAt].filter(Boolean).map((value) => new Date(value).getTime())
  const nearestExpiry = expiries.length ? Math.min(...expiries) : null
  if (nearestExpiry && nearestExpiry <= Date.now()) return 'reconnect_required'
  if (nearestExpiry && nearestExpiry <= Date.now() + 7 * 24 * 60 * 60 * 1000) return 'token_expiring'
  if (!connection.lastCheckedAt || connection.subscriptionStatus === 'unknown' || ['unknown', 'no_forms'].includes(connection.leadAccessStatus)) return 'needs_check'
  return 'connected'
}

function serializeConnection(connection) {
  return {
    id: connection.id,
    pageId: connection.pageId,
    pageName: connection.pageName,
    formId: connection.formId,
    formName: connection.formName,
    connectionMethod: connection.connectionMethod || 'manual',
    status: connection.status,
    health: connectionHealth(connection),
    permissions: connection.permissions || [],
    subscriptionStatus: connection.subscriptionStatus || 'unknown',
    leadAccessStatus: connection.leadAccessStatus || 'unknown',
    tokenExpiresAt: connection.tokenExpiresAt,
    dataAccessExpiresAt: connection.dataAccessExpiresAt,
    lastCheckedAt: connection.lastCheckedAt,
    lastWebhookAt: connection.lastWebhookAt,
    lastLeadAt: connection.lastLeadAt,
    lastReconciledAt: connection.lastReconciledAt,
    nextReconciliationAt: connection.nextReconciliationAt,
    lastError: connection.lastError,
    lastErrorTransient: connection.lastErrorTransient,
    lastDeliveryError: connection.lastDeliveryError,
    lastDeliveryErrorAt: connection.lastDeliveryErrorAt,
  }
}

function verifyWebhook(request) {
  const secret = String(process.env.META_APP_SECRET || '')
  const signature = String(request.get('x-hub-signature-256') || '')
  if (!secret || !/^sha256=[a-f0-9]{64}$/i.test(signature) || !request.rawBody) return false
  const providedDigest = Buffer.from(signature.slice(7), 'hex')
  const expectedDigest = crypto.createHmac('sha256', secret).update(request.rawBody).digest()
  return providedDigest.length === expectedDigest.length && crypto.timingSafeEqual(providedDigest, expectedDigest)
}

function fieldDataToPayload(fieldData) {
  const payload = {}
  for (const field of fieldData || []) {
    const rawValues = field.values !== undefined ? field.values : field.value
    const value = Array.isArray(rawValues)
      ? rawValues.map((item) => (item === undefined || item === null ? '' : String(item).trim())).filter(Boolean).join(', ')
      : rawValues
    if (value !== undefined && value !== null && (String(value).trim() !== '' || !(field.name in payload))) {
      payload[field.name] = value
    }
  }
  return payload
}

function routeKey(pageId, formId = '') {
  return `${String(pageId)}:${String(formId || '')}`
}

async function resolveWebhookRoutes(values) {
  const pageIds = [...new Set(values.map((value) => String(value.page_id || '')).filter(Boolean))]
  if (!pageIds.length) return new Map()
  const routes = await MetaConnection.aggregate([
    { $match: { pageId: { $in: pageIds }, status: 'active' } },
    { $lookup: { from: Project.collection.name, localField: 'projectId', foreignField: '_id', as: 'project' } },
    { $unwind: '$project' },
    { $match: { 'project.status': 'active' } },
    { $project: { _id: 1, projectId: 1, pageId: 1, formId: 1 } },
  ])
  const lookup = new Map(routes.map((route) => [routeKey(route.pageId, route.formId), route]))
  const resolved = new Map()
  for (const value of values) {
    const route = lookup.get(routeKey(value.page_id, value.form_id)) || lookup.get(routeKey(value.page_id)) || null
    resolved.set(String(value.leadgen_id), route)
  }
  return resolved
}

class MetaDeliveryError extends Error {
  constructor(message, code, { nonRetryable = false } = {}) {
    super(message)
    this.name = 'MetaDeliveryError'
    this.code = code
    this.nonRetryable = nonRetryable
  }
}

function projectRouteForDelivery(delivery) {
  if (!delivery.projectId || delivery.routingStatus !== 'bound') {
    throw new MetaDeliveryError('This webhook arrived without an active project route and was quarantined. Run missed-lead recovery from the intended project after connecting the Page.', 'META_ROUTE_UNASSIGNED', { nonRetryable: true })
  }
  return { projectId: delivery.projectId, pageId: delivery.pageId, status: 'active' }
}

async function fetchMetaLeadWithSnapshot(delivery, accessToken, requestGraph = graphRequest) {
  try {
    const metaLead = await requestGraph(`${encodeURIComponent(delivery.metaLeadId)}?fields=id,created_time,ad_id,form_id,field_data`, accessToken)
    if (String(metaLead?.id || '') !== String(delivery.metaLeadId)) throw new MetaDeliveryError('Meta returned a lead that did not match this delivery.', 'META_LEAD_ID_MISMATCH', { nonRetryable: true })
    delivery.encryptedLeadSnapshot = encryptToken(JSON.stringify(metaLead))
    await delivery.save()
    return metaLead
  } catch (graphError) {
    if (!delivery.encryptedLeadSnapshot) throw graphError
    try {
      const snapshot = JSON.parse(decryptToken(delivery.encryptedLeadSnapshot))
      if (String(snapshot?.id || '') !== String(delivery.metaLeadId)) throw new Error('Snapshot lead ID mismatch')
      return snapshot
    } catch {
      throw graphError
    }
  }
}

async function getMetaConnection(request, response, next) {
  try {
    const records = await MetaConnection.find({ projectId: request.params.projectId }).sort({ createdAt: 1 })
    const connections = records.map(serializeConnection)
    const verifyToken = getMetaVerifyToken()
    return response.json({
      success: true,
      connections,
      connection: connections[0] || null,
      webhookUrl: `${publicBaseUrl(request)}/api/integrations/meta/webhook`,
      verifyToken,
      configured: Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.META_TOKEN_ENCRYPTION_KEY && verifyToken),
      oauth: {
        enabled: oauthEnabled(),
        configured: oauthConfigured(),
        callbackUrl: oauthCallbackUrl(),
      },
    })
  } catch (error) { return next(error) }
}

async function saveMetaConnection(request, response, next) {
  try {
    const { pageId, formId = '', formName = '', pageAccessToken } = request.body || {}
    if (!pageId || !pageAccessToken) return response.status(400).json({ success: false, message: 'Facebook Page ID and Page Access Token are required' })
    const project = await Project.findOne({ _id: request.params.projectId, status: 'active' })
    if (!project) return response.status(404).json({ success: false, message: 'Project not found' })
    const validation = await validateMetaPageConnection({ pageId, pageAccessToken, formId })
    const connection = await saveValidatedMetaConnection({ project, pageAccessToken, validation: { ...validation, formName: validation.formName || formName }, connectionMethod: 'manual' })
    const message = validation.leadAccessStatus === 'no_forms'
      ? 'Facebook Page connected, but lead access is not proven because Meta returned no forms. Grant Lead Access and send a test lead before going live.'
      : 'Facebook Page validated, connected and subscribed to lead ads'
    return response.json({ success: true, message, connection: serializeConnection(connection) })
  } catch (error) {
    if (error.code === 11000) return response.status(409).json({ success: false, message: 'This Facebook Page/Form is already connected' })
    if (error instanceof MetaConnectionValidationError) {
      return response.status(error.status).json({ success: false, message: error.message, code: error.code, details: error.details })
    }
    return next(error)
  }
}

async function testMetaConnection(request, response, next) {
  let connection
  try {
    connection = await MetaConnection.findOne({ _id: request.params.connectionId, projectId: request.params.projectId }).select('+encryptedAccessToken')
    if (!connection) return response.status(404).json({ success: false, message: 'Meta connection not found' })
    const validation = await validateMetaPageConnection({ pageId: connection.pageId, pageAccessToken: decryptToken(connection.encryptedAccessToken), formId: connection.formId })
    Object.assign(connection, {
      pageName: validation.pageName,
      formName: validation.formName || connection.formName,
      metaAppId: validation.metaAppId,
      tokenType: validation.tokenType,
      permissions: validation.permissions,
      tokenExpiresAt: validation.tokenExpiresAt,
      dataAccessExpiresAt: validation.dataAccessExpiresAt,
      subscriptionStatus: validation.subscriptionStatus,
      leadAccessStatus: validation.leadAccessStatus,
      status: 'active',
      lastCheckedAt: validation.checkedAt,
      lastError: '',
      lastErrorTransient: false,
    })
    await connection.save()
    return response.json({ success: true, message: 'Facebook connection, permissions and leadgen subscription are healthy', connection: serializeConnection(connection) })
  } catch (error) {
    if (connection) {
      const transient = Boolean(error.transient) || Number(error.status) >= 500
      if (!transient) connection.status = 'error'
      connection.lastErrorTransient = transient
      connection.subscriptionStatus = error.code?.startsWith('META_SUBSCRIPTION') ? 'error' : connection.subscriptionStatus
      connection.leadAccessStatus = error.code === 'META_LEAD_ACCESS_NOT_GRANTED' ? 'error' : connection.leadAccessStatus
      connection.lastCheckedAt = new Date()
      connection.lastError = String(error.message || 'Meta connection validation failed').slice(0, 1000)
      await connection.save().catch(() => {})
    }
    if (error instanceof MetaConnectionValidationError) {
      return response.status(error.status).json({ success: false, message: error.message, code: error.code, details: error.details })
    }
    return next(error)
  }
}

async function removeMetaConnection(request, response, next) {
  try {
    const connection = await MetaConnection.findOne({ _id: request.params.connectionId, projectId: request.params.projectId }).select('+encryptedAccessToken')
    if (!connection) return response.status(404).json({ success: false, message: 'Meta connection not found' })
    await connection.deleteOne()
    let warning = ''
    if (await MetaConnection.countDocuments({ pageId: connection.pageId }) === 0) {
      try {
        await graphRequest(`${encodeURIComponent(connection.pageId)}/subscribed_apps`, decryptToken(connection.encryptedAccessToken), { method: 'DELETE' })
      } catch (error) {
        warning = 'Local connection was removed, but Meta could not be unsubscribed. A fresh Page token can still reconnect it.'
      }
    }
    return response.json({ success: true, message: 'Meta Page/Form connection removed', warning })
  } catch (error) { return next(error) }
}

function verifyMetaWebhook(request, response) {
  if (request.query['hub.mode'] === 'subscribe' && matchesMetaVerifyToken(request.query['hub.verify_token'])) return response.status(200).send(request.query['hub.challenge'])
  return response.sendStatus(403)
}

async function receiveMetaWebhook(request, response, next) {
  try {
    if (!verifyWebhook(request)) return response.status(401).json({ success: false, message: 'Invalid Meta webhook signature' })
    const changes = (request.body.entry || []).flatMap((entry) => entry.changes || []).filter((change) => change.field === 'leadgen')
    if (!changes.length) return response.status(200).json({ success: true, ignored: true })
    const deliveryValues = new Map()
    for (const change of changes) {
      const value = change.value || {}
      if (!value.leadgen_id || !value.page_id) continue
      deliveryValues.set(String(value.leadgen_id), value)
    }
    const values = [...deliveryValues.values()]
    let routes = new Map()
    if (values.length) {
      routes = await resolveWebhookRoutes(values)
      const receivedAt = new Date()
      try {
        await MetaLeadDelivery.bulkWrite(values.map((value) => ({
        updateOne: {
          filter: { metaLeadId: String(value.leadgen_id) },
          update: { $setOnInsert: (() => {
            const route = routes.get(String(value.leadgen_id))
            return {
              metaLeadId: String(value.leadgen_id),
              projectId: route?.projectId || null,
              connectionId: route?._id || null,
              pageId: String(value.page_id),
              formId: String(value.form_id || ''),
              adId: String(value.ad_id || ''),
              webhookValue: value,
              source: 'webhook',
              signatureVerified: true,
              routingStatus: route ? 'bound' : 'unassigned',
              routeBoundAt: route ? receivedAt : null,
              status: 'pending',
              attempts: 0,
              nextRetryAt: receivedAt,
              lastErrorCode: '',
              lastError: '',
              replayCount: 0,
            }
          })() },
          upsert: true,
        },
        })), { ordered: false })
      } catch (error) {
        const writeErrors = Array.isArray(error.writeErrors) ? error.writeErrors : []
        const duplicateOnly = error.code === 11000 || (writeErrors.length > 0 && writeErrors.every((writeError) => writeError.code === 11000))
        if (!duplicateOnly) throw error
        const persisted = await MetaLeadDelivery.countDocuments({ metaLeadId: { $in: values.map((value) => String(value.leadgen_id)) } })
        if (persisted !== values.length) throw error
      }
    }
    response.status(200).json({ success: true, received: values.length, queued: values.length })
    scheduleMetaDeliveryProcessing(values.length, values.map((value) => ({ connectionId: routes.get(String(value.leadgen_id))?._id || null, pageId: String(value.page_id), formId: String(value.form_id || '') })))
    return response
  } catch (error) { return next(error) }
}

async function processDeliveryIds(deliveryIds, concurrency = 5) {
  const results = []
  for (let index = 0; index < deliveryIds.length; index += concurrency) {
    results.push(...await Promise.allSettled(deliveryIds.slice(index, index + concurrency).map((deliveryId) => processMetaDelivery(deliveryId))))
  }
  return results
}

function triggerMetaDeliveryDrain() {
  if (deliveryDrainPromise) return deliveryDrainPromise
  deliveryDrainPromise = (async () => {
    for (let cycle = 0; cycle < 10; cycle += 1) {
      const result = await processDueMetaDeliveries()
      if (result.attempted < 20) break
    }
  })().finally(() => { deliveryDrainPromise = null })
  return deliveryDrainPromise
}

function scheduleMetaDeliveryProcessing(deliveryCount, routingEvents = []) {
  if (!deliveryCount) return
  const immediate = setImmediate(async () => {
    const connectionIds = [...new Set(routingEvents.map((event) => String(event.connectionId || '')).filter(Boolean))]
    const conditions = []
    const seen = new Set()
    for (const event of routingEvents) {
      for (const condition of [{ pageId: event.pageId, formId: event.formId }, { pageId: event.pageId, formId: '' }]) {
        const key = `${condition.pageId}:${condition.formId}`
        if (condition.pageId && !seen.has(key)) { seen.add(key); conditions.push(condition) }
      }
    }
    if (connectionIds.length || conditions.length) {
      const routeFilter = connectionIds.length ? { _id: { $in: connectionIds } } : { $or: conditions }
      await MetaConnection.updateMany({ status: 'active', ...routeFilter }, { $set: { lastWebhookAt: new Date() } }).catch((error) => console.error('Unable to update Meta webhook health:', error.message))
    }
    await triggerMetaDeliveryDrain().catch((error) => console.error('Meta webhook worker failed:', error.message))
  })
  immediate.unref?.()
}

function createMetaLead(payload, project) {
  return new Promise((resolve, reject) => {
    let statusCode = 200
    const fakeResponse = {
      status(code) { statusCode = code; return this },
      json(data) {
        if (statusCode >= 400) {
          const error = new Error(data.message || 'Unable to create CRM lead')
          error.status = statusCode
          return reject(error)
        }
        return resolve(data)
      },
    }
    const fakeRequest = { body: payload, params: {}, integrationProject: project, externalIntegration: true, leadSource: 'Meta Lead Ads', is: () => false }
    void createLead(fakeRequest, fakeResponse, reject)
  })
}

async function processMetaDelivery(deliveryId) {
  const now = new Date()
  const delivery = await MetaLeadDelivery.findOneAndUpdate(
    { _id: deliveryId, status: { $in: ['pending', 'retry'] }, nextRetryAt: { $lte: now } },
    { $set: { status: 'processing' }, $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).select('+encryptedLeadSnapshot')
  if (!delivery) return MetaLeadDelivery.findById(deliveryId)
  let connection
  try {
    const projectRoute = projectRouteForDelivery(delivery)
    if (delivery.connectionId) {
      connection = await MetaConnection.findOne({ _id: delivery.connectionId, ...projectRoute }).select('+encryptedAccessToken').populate({ path: 'projectId', match: { status: 'active' } })
    }
    connection = connection
      || await MetaConnection.findOne({ ...projectRoute, formId: delivery.formId }).select('+encryptedAccessToken').populate({ path: 'projectId', match: { status: 'active' } })
      || await MetaConnection.findOne({ ...projectRoute, formId: '' }).select('+encryptedAccessToken').populate({ path: 'projectId', match: { status: 'active' } })
    if (!connection?.projectId) throw new MetaDeliveryError('The original CRM project route is inactive or disconnected. Reconnect this Page to the same project, then replay the lead.', 'META_ORIGINAL_ROUTE_INACTIVE')
    if (String(delivery.connectionId || '') !== String(connection._id)) {
      delivery.connectionId = connection._id
      delivery.routeBoundAt = delivery.routeBoundAt || new Date()
    }
    const accessToken = decryptToken(connection.encryptedAccessToken)
    const metaLead = await fetchMetaLeadWithSnapshot(delivery, accessToken)
    const payload = {
      ...fieldDataToPayload(metaLead.field_data),
      metaLeadId: metaLead.id,
      metaPageId: delivery.pageId,
      metaFormId: metaLead.form_id || delivery.formId,
      metaAdId: metaLead.ad_id || delivery.adId,
      metaCreatedAt: metaLead.created_time || delivery.webhookValue?.created_time || null,
      metaRecoverySource: delivery.source,
    }
    const activeProject = await Project.findOne({ _id: delivery.projectId, status: 'active' })
    if (!activeProject) throw new MetaDeliveryError('The original CRM project was deactivated before this lead could be saved.', 'META_PROJECT_INACTIVE', { nonRetryable: true })
    const result = await createMetaLead(payload, activeProject)
    const completedAt = new Date()
    const completedDelivery = await MetaLeadDelivery.findOneAndUpdate(
      { _id: delivery._id, status: 'processing', attempts: delivery.attempts },
      { $set: { status: 'completed', leadId: result.leadId, completedAt, lastError: '', lastErrorCode: '', nextRetryAt: null }, $unset: { encryptedLeadSnapshot: 1 } },
      { returnDocument: 'after' },
    )
    if (!completedDelivery) return MetaLeadDelivery.findById(delivery._id)
    connection.lastLeadAt = new Date()
    connection.lastDeliveryError = ''
    connection.lastDeliveryErrorAt = null
    await connection.save()
    return completedDelivery
  } catch (error) {
    const maximumAttempts = Number(process.env.META_MAX_RETRY_ATTEMPTS || 10)
    const delayMinutes = Math.min(2 ** Math.max(delivery.attempts - 1, 0), 60)
    const failureStatus = error.nonRetryable || delivery.attempts >= maximumAttempts ? 'failed' : 'retry'
    const lastError = String(error.message || 'Unknown Meta delivery error').slice(0, 1000)
    const lastErrorCode = String(error.code || '').slice(0, 100)
    const failedDelivery = await MetaLeadDelivery.findOneAndUpdate(
      { _id: delivery._id, status: 'processing', attempts: delivery.attempts },
      {
        $set: {
          status: failureStatus,
          ...(lastErrorCode === 'META_ROUTE_UNASSIGNED' ? { routingStatus: 'quarantined' } : {}),
          nextRetryAt: failureStatus === 'retry' ? new Date(Date.now() + delayMinutes * 60 * 1000) : null,
          lastError,
          lastErrorCode,
        },
      },
      { returnDocument: 'after' },
    )
    if (!failedDelivery) return MetaLeadDelivery.findById(delivery._id)
    if (connection) {
      const connectionUpdate = { lastDeliveryError: lastError, lastDeliveryErrorAt: new Date() }
      if (['10', '102', '190', '200', 'META_TOKEN_DECRYPT_FAILED'].includes(lastErrorCode)) {
        connectionUpdate.status = 'error'
        connectionUpdate.lastError = lastError
        connectionUpdate.lastErrorTransient = false
      }
      await MetaConnection.updateOne({ _id: connection._id }, { $set: connectionUpdate })
    }
    throw error
  }
}

async function processDueMetaDeliveries() {
  const staleBefore = new Date(Date.now() - 10 * 60 * 1000)
  await MetaLeadDelivery.updateMany(
    { status: 'processing', updatedAt: { $lt: staleBefore } },
    { $set: { status: 'retry', nextRetryAt: new Date(), lastError: 'Previous processing attempt was interrupted; safely queued again' } },
  )
  const deliveries = await MetaLeadDelivery.find({ status: { $in: ['pending', 'retry'] }, nextRetryAt: { $lte: new Date() } }).select('_id').sort({ nextRetryAt: 1 }).limit(20)
  const results = await processDeliveryIds(deliveries.map((delivery) => delivery.id))
  const failed = results.filter((result) => result.status === 'rejected')
  if (failed.length) console.error(`Meta retry worker: ${failed.length} delivery attempt(s) failed and remain queued`)
  return { attempted: results.length, failed: failed.length }
}

function startMetaRetryWorker() {
  const intervalMs = Math.max(Number(process.env.META_RETRY_INTERVAL_MS || 60000), 10000)
  let reconciliationRunning = false
  const runDeliveries = () => triggerMetaDeliveryDrain().catch((error) => console.error('Meta delivery worker failed:', error.message))
  const runReconciliation = async () => {
    if (reconciliationRunning) return
    reconciliationRunning = true
    try { await processDueMetaReconciliations() } catch (error) { console.error('Meta reconciliation worker failed:', error.message) } finally { reconciliationRunning = false }
  }
  const deliveryInitialTimeout = setTimeout(runDeliveries, 5000)
  const reconciliationInitialTimeout = setTimeout(runReconciliation, 10000)
  const deliveryInterval = setInterval(runDeliveries, intervalMs)
  const reconciliationInterval = setInterval(runReconciliation, Math.max(Number(process.env.META_RECONCILE_WORKER_INTERVAL_MS || 60000), 30000))
  deliveryInitialTimeout.unref?.()
  reconciliationInitialTimeout.unref?.()
  deliveryInterval.unref?.()
  reconciliationInterval.unref?.()
  return () => { clearTimeout(deliveryInitialTimeout); clearTimeout(reconciliationInitialTimeout); clearInterval(deliveryInterval); clearInterval(reconciliationInterval) }
}

module.exports = { connectionHealth, fetchMetaLeadWithSnapshot, getMetaConnection, processDueMetaDeliveries, projectRouteForDelivery, receiveMetaWebhook, removeMetaConnection, saveMetaConnection, scheduleMetaDeliveryProcessing, serializeConnection, startMetaRetryWorker, testMetaConnection, triggerMetaDeliveryDrain, verifyMetaWebhook }
