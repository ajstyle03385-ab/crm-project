const crypto = require('crypto')
const MetaConnection = require('../../models/MetaConnection.model')
const MetaLeadDelivery = require('../../models/MetaLeadDelivery.model')
const Project = require('../../models/Project.model')
const { createLead } = require('../leads/lead.controller')
const { decryptToken, encryptToken } = require('./meta.crypto')
const { MetaConnectionValidationError, validateMetaPageConnection } = require('./meta.connection-validator')
const { graphRequest } = require('./meta.graph')
const { getMetaVerifyToken, matchesMetaVerifyToken } = require('./meta.verify-token')

function publicBaseUrl(request) {
  return String(process.env.PUBLIC_API_URL || `${request.protocol}://${request.get('host')}`).replace(/\/$/, '')
}

function connectionHealth(connection) {
  if (connection.status === 'error') return 'reconnect_required'
  if (connection.subscriptionStatus === 'error') return 'error'
  const expiries = [connection.tokenExpiresAt, connection.dataAccessExpiresAt].filter(Boolean).map((value) => new Date(value).getTime())
  const nearestExpiry = expiries.length ? Math.min(...expiries) : null
  if (nearestExpiry && nearestExpiry <= Date.now()) return 'reconnect_required'
  if (nearestExpiry && nearestExpiry <= Date.now() + 7 * 24 * 60 * 60 * 1000) return 'token_expiring'
  if (!connection.lastCheckedAt || connection.subscriptionStatus === 'unknown') return 'needs_check'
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
    tokenExpiresAt: connection.tokenExpiresAt,
    dataAccessExpiresAt: connection.dataAccessExpiresAt,
    lastCheckedAt: connection.lastCheckedAt,
    lastWebhookAt: connection.lastWebhookAt,
    lastLeadAt: connection.lastLeadAt,
    lastError: connection.lastError,
  }
}

function verifyWebhook(request) {
  const secret = String(process.env.META_APP_SECRET || '')
  const signature = String(request.get('x-hub-signature-256') || '')
  if (!secret || !signature || !request.rawBody) return false
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(request.rawBody).digest('hex')}`
  return signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
}

function fieldDataToPayload(fieldData) {
  const payload = {}
  for (const field of fieldData || []) {
    const value = Array.isArray(field.values) ? field.values.join(', ') : field.values
    if (value !== undefined && value !== null) payload[field.name] = value
  }
  return payload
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
    const existing = await MetaConnection.findOne({ pageId: validation.pageId, formId: validation.formId })
    if (existing && existing.projectId.toString() !== project.id) {
      return response.status(409).json({ success: false, message: 'This Facebook Page/Form is already connected to another CRM project' })
    }
    const encryptedAccessToken = encryptToken(pageAccessToken)
    const connection = await MetaConnection.findOneAndUpdate(
      { pageId: validation.pageId, formId: validation.formId },
      {
        projectId: project._id,
        pageId: validation.pageId,
        pageName: validation.pageName,
        formId: validation.formId,
        formName: validation.formName || formName,
        encryptedAccessToken,
        connectionMethod: 'manual',
        metaAppId: validation.metaAppId,
        tokenType: validation.tokenType,
        permissions: validation.permissions,
        tokenExpiresAt: validation.tokenExpiresAt,
        dataAccessExpiresAt: validation.dataAccessExpiresAt,
        subscriptionStatus: validation.subscriptionStatus,
        status: 'active',
        lastCheckedAt: validation.checkedAt,
        lastError: '',
      },
      { upsert: true, new: true, runValidators: true },
    )
    return response.json({ success: true, message: 'Facebook Page validated, connected and subscribed to lead ads', connection: serializeConnection(connection) })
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
      status: 'active',
      lastCheckedAt: validation.checkedAt,
      lastError: '',
    })
    await connection.save()
    return response.json({ success: true, message: 'Facebook connection, permissions and leadgen subscription are healthy', connection: serializeConnection(connection) })
  } catch (error) {
    if (connection) {
      connection.status = 'error'
      connection.subscriptionStatus = error.code?.startsWith('META_SUBSCRIPTION') ? 'error' : connection.subscriptionStatus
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
    const deliveries = []
    for (const change of changes) {
      const value = change.value || {}
      if (!value.leadgen_id || !value.page_id) continue
      const delivery = await MetaLeadDelivery.findOneAndUpdate(
        { metaLeadId: String(value.leadgen_id) },
        { $setOnInsert: { metaLeadId: String(value.leadgen_id), pageId: String(value.page_id), formId: String(value.form_id || ''), adId: String(value.ad_id || ''), webhookValue: value, status: 'pending', nextRetryAt: new Date() } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      )
      deliveries.push(delivery)
    }
    const deliveryIds = deliveries.map((delivery) => delivery.id)
    response.status(200).json({ success: true, received: deliveryIds.length, queued: deliveryIds.length })
    scheduleMetaDeliveryProcessing(deliveryIds)
    return response
  } catch (error) { return next(error) }
}

function scheduleMetaDeliveryProcessing(deliveryIds) {
  if (!deliveryIds.length) return
  const immediate = setImmediate(async () => {
    const results = await Promise.allSettled(deliveryIds.map((deliveryId) => processMetaDelivery(deliveryId)))
    const failed = results.filter((result) => result.status === 'rejected')
    if (failed.length) console.error(`Meta webhook worker: ${failed.length} delivery attempt(s) failed and remain queued`)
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
  )
  if (!delivery) return MetaLeadDelivery.findById(deliveryId)
  let connection
  try {
    connection = await MetaConnection.findOne({ pageId: delivery.pageId, formId: delivery.formId, status: 'active' }).select('+encryptedAccessToken').populate('projectId')
      || await MetaConnection.findOne({ pageId: delivery.pageId, formId: '', status: 'active' }).select('+encryptedAccessToken').populate('projectId')
    if (!connection?.projectId) throw new Error('No active CRM project mapping exists for this Meta Page/Form')
    const accessToken = decryptToken(connection.encryptedAccessToken)
    const metaLead = await graphRequest(`${encodeURIComponent(delivery.metaLeadId)}?fields=id,created_time,ad_id,form_id,field_data`, accessToken)
    const payload = { ...fieldDataToPayload(metaLead.field_data), metaLeadId: metaLead.id, metaFormId: metaLead.form_id || delivery.formId, metaAdId: metaLead.ad_id || delivery.adId }
    const result = await createMetaLead(payload, connection.projectId)
    delivery.status = 'completed'
    delivery.leadId = result.leadId
    delivery.completedAt = new Date()
    delivery.lastError = ''
    delivery.nextRetryAt = null
    connection.lastLeadAt = new Date()
    connection.lastError = ''
    await Promise.all([delivery.save(), connection.save()])
    return delivery
  } catch (error) {
    const maximumAttempts = Number(process.env.META_MAX_RETRY_ATTEMPTS || 10)
    const delayMinutes = Math.min(2 ** Math.max(delivery.attempts - 1, 0), 60)
    delivery.status = delivery.attempts >= maximumAttempts ? 'failed' : 'retry'
    delivery.nextRetryAt = delivery.status === 'retry' ? new Date(Date.now() + delayMinutes * 60 * 1000) : null
    delivery.lastError = String(error.message || 'Unknown Meta delivery error').slice(0, 1000)
    await delivery.save()
    if (connection) await MetaConnection.updateOne({ _id: connection._id }, { $set: { lastError: delivery.lastError } })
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
  const results = await Promise.allSettled(deliveries.map((delivery) => processMetaDelivery(delivery.id)))
  const failed = results.filter((result) => result.status === 'rejected')
  if (failed.length) console.error(`Meta retry worker: ${failed.length} delivery attempt(s) failed and remain queued`)
  return { attempted: results.length, failed: failed.length }
}

function startMetaRetryWorker() {
  const intervalMs = Math.max(Number(process.env.META_RETRY_INTERVAL_MS || 60000), 10000)
  const run = () => processDueMetaDeliveries().catch((error) => console.error('Meta retry worker failed:', error.message))
  const initialTimeout = setTimeout(run, 5000)
  const interval = setInterval(run, intervalMs)
  initialTimeout.unref?.()
  interval.unref?.()
  return () => { clearTimeout(initialTimeout); clearInterval(interval) }
}

module.exports = { getMetaConnection, processDueMetaDeliveries, receiveMetaWebhook, removeMetaConnection, saveMetaConnection, startMetaRetryWorker, testMetaConnection, verifyMetaWebhook }
