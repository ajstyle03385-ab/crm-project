const crypto = require('crypto')
const test = require('node:test')
const assert = require('node:assert/strict')
const MetaConnection = require('../src/models/MetaConnection.model')
const MetaLeadDelivery = require('../src/models/MetaLeadDelivery.model')
const { receiveMetaWebhook } = require('../src/modules/integrations/meta.controller')

function signedWebhookRequest(body, secret) {
  const rawBody = Buffer.from(JSON.stringify(body))
  const signature = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`
  return {
    body,
    rawBody,
    get(name) { return name.toLowerCase() === 'x-hub-signature-256' ? signature : '' },
  }
}

function responseRecorder() {
  return {
    statusCode: 200,
    payload: null,
    sent: false,
    status(code) { this.statusCode = code; return this },
    json(payload) { this.payload = payload; this.sent = true; return this },
  }
}

function restoreEnvironment(name, value) {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

test('acknowledges a persisted Meta lead before background processing starts', async () => {
  const originalSecret = process.env.META_APP_SECRET
  const originalBulkWrite = MetaLeadDelivery.bulkWrite
  const originalAggregate = MetaConnection.aggregate
  const originalSetImmediate = global.setImmediate
  const scheduledCallbacks = []
  let persisted = 0
  process.env.META_APP_SECRET = 'webhook-signature-secret'
  let persistedRoute
  MetaConnection.aggregate = async () => [{ _id: 'connection-1', projectId: 'project-1', pageId: 'page-1', formId: 'form-1' }]
  MetaLeadDelivery.bulkWrite = async (operations) => {
    persisted += operations.length
    persistedRoute = operations[0].updateOne.update.$setOnInsert
  }
  global.setImmediate = (callback) => {
    scheduledCallbacks.push(callback)
    return { unref() {} }
  }

  const body = { entry: [{ changes: [{ field: 'leadgen', value: { leadgen_id: 'lead-1', page_id: 'page-1', form_id: 'form-1' } }] }] }
  const response = responseRecorder()
  let nextError
  try {
    await receiveMetaWebhook(signedWebhookRequest(body, process.env.META_APP_SECRET), response, (error) => { nextError = error })
    assert.equal(nextError, undefined)
    assert.equal(persisted, 1)
    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.payload, { success: true, received: 1, queued: 1 })
    assert.equal(persistedRoute.projectId, 'project-1')
    assert.equal(persistedRoute.connectionId, 'connection-1')
    assert.equal(persistedRoute.routingStatus, 'bound')
    assert.equal(scheduledCallbacks.length, 1)
  } finally {
    MetaConnection.aggregate = originalAggregate
    MetaLeadDelivery.bulkWrite = originalBulkWrite
    global.setImmediate = originalSetImmediate
    restoreEnvironment('META_APP_SECRET', originalSecret)
  }
})

test('does not acknowledge a Meta lead when durable persistence fails', async () => {
  const originalSecret = process.env.META_APP_SECRET
  const originalBulkWrite = MetaLeadDelivery.bulkWrite
  const originalAggregate = MetaConnection.aggregate
  process.env.META_APP_SECRET = 'webhook-signature-secret'
  MetaConnection.aggregate = async () => []
  MetaLeadDelivery.bulkWrite = async () => { throw new Error('database unavailable') }

  const body = { entry: [{ changes: [{ field: 'leadgen', value: { leadgen_id: 'lead-2', page_id: 'page-1' } }] }] }
  const response = responseRecorder()
  let nextError
  try {
    await receiveMetaWebhook(signedWebhookRequest(body, process.env.META_APP_SECRET), response, (error) => { nextError = error })
    assert.equal(response.sent, false)
    assert.equal(nextError?.message, 'database unavailable')
  } finally {
    MetaConnection.aggregate = originalAggregate
    MetaLeadDelivery.bulkWrite = originalBulkWrite
    restoreEnvironment('META_APP_SECRET', originalSecret)
  }
})

test('deduplicates repeated leadgen IDs inside one webhook batch', async () => {
  const originalSecret = process.env.META_APP_SECRET
  const originalBulkWrite = MetaLeadDelivery.bulkWrite
  const originalAggregate = MetaConnection.aggregate
  const originalSetImmediate = global.setImmediate
  let persisted = 0
  process.env.META_APP_SECRET = 'webhook-signature-secret'
  MetaConnection.aggregate = async () => []
  MetaLeadDelivery.bulkWrite = async (operations) => { persisted += operations.length }
  global.setImmediate = () => ({ unref() {} })
  const duplicate = { field: 'leadgen', value: { leadgen_id: 'same-lead', page_id: 'page-1' } }
  const body = { entry: [{ changes: [duplicate, duplicate] }] }
  const response = responseRecorder()
  try {
    await receiveMetaWebhook(signedWebhookRequest(body, process.env.META_APP_SECRET), response, (error) => { throw error })
    assert.equal(persisted, 1)
    assert.deepEqual(response.payload, { success: true, received: 1, queued: 1 })
  } finally {
    MetaConnection.aggregate = originalAggregate
    MetaLeadDelivery.bulkWrite = originalBulkWrite
    global.setImmediate = originalSetImmediate
    restoreEnvironment('META_APP_SECRET', originalSecret)
  }
})

test('persists a large signed webhook in one bounded bulk database write', async () => {
  const originalSecret = process.env.META_APP_SECRET
  const originalBulkWrite = MetaLeadDelivery.bulkWrite
  const originalAggregate = MetaConnection.aggregate
  const originalSetImmediate = global.setImmediate
  let bulkCalls = 0
  let operationsReceived = 0
  process.env.META_APP_SECRET = 'webhook-signature-secret'
  MetaConnection.aggregate = async () => []
  MetaLeadDelivery.bulkWrite = async (operations) => { bulkCalls += 1; operationsReceived = operations.length }
  global.setImmediate = () => ({ unref() {} })
  const changes = Array.from({ length: 100 }, (_, index) => ({
    field: 'leadgen',
    value: { leadgen_id: `batch-lead-${index}`, page_id: 'page-1', form_id: 'form-1' },
  }))
  const response = responseRecorder()
  try {
    await receiveMetaWebhook(signedWebhookRequest({ entry: [{ changes }] }, process.env.META_APP_SECRET), response, (error) => { throw error })
    assert.equal(response.statusCode, 200)
    assert.equal(bulkCalls, 1)
    assert.equal(operationsReceived, 100)
  } finally {
    MetaConnection.aggregate = originalAggregate
    MetaLeadDelivery.bulkWrite = originalBulkWrite
    global.setImmediate = originalSetImmediate
    restoreEnvironment('META_APP_SECRET', originalSecret)
  }
})
