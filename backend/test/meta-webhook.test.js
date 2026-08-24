const crypto = require('crypto')
const test = require('node:test')
const assert = require('node:assert/strict')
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
  const originalFindOneAndUpdate = MetaLeadDelivery.findOneAndUpdate
  const originalSetImmediate = global.setImmediate
  const scheduledCallbacks = []
  let persisted = 0
  process.env.META_APP_SECRET = 'webhook-signature-secret'
  MetaLeadDelivery.findOneAndUpdate = async () => { persisted += 1; return { id: `delivery-${persisted}` } }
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
    assert.equal(scheduledCallbacks.length, 1)
  } finally {
    MetaLeadDelivery.findOneAndUpdate = originalFindOneAndUpdate
    global.setImmediate = originalSetImmediate
    restoreEnvironment('META_APP_SECRET', originalSecret)
  }
})

test('does not acknowledge a Meta lead when durable persistence fails', async () => {
  const originalSecret = process.env.META_APP_SECRET
  const originalFindOneAndUpdate = MetaLeadDelivery.findOneAndUpdate
  process.env.META_APP_SECRET = 'webhook-signature-secret'
  MetaLeadDelivery.findOneAndUpdate = async () => { throw new Error('database unavailable') }

  const body = { entry: [{ changes: [{ field: 'leadgen', value: { leadgen_id: 'lead-2', page_id: 'page-1' } }] }] }
  const response = responseRecorder()
  let nextError
  try {
    await receiveMetaWebhook(signedWebhookRequest(body, process.env.META_APP_SECRET), response, (error) => { nextError = error })
    assert.equal(response.sent, false)
    assert.equal(nextError?.message, 'database unavailable')
  } finally {
    MetaLeadDelivery.findOneAndUpdate = originalFindOneAndUpdate
    restoreEnvironment('META_APP_SECRET', originalSecret)
  }
})
