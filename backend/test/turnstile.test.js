const test = require('node:test')
const assert = require('node:assert/strict')
const { verifyTurnstile } = require('../src/middleware/turnstile')

function responseRecorder() {
  return {
    statusCode: 200,
    payload: null,
    status(code) { this.statusCode = code; return this },
    json(payload) { this.payload = payload; return this },
  }
}

function restoreEnvironment(name, value) {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

test('development bypasses Turnstile only when no secret is configured', async () => {
  const originalNodeEnv = process.env.NODE_ENV
  const originalSecret = process.env.TURNSTILE_SECRET_KEY
  process.env.NODE_ENV = 'development'
  delete process.env.TURNSTILE_SECRET_KEY
  let continued = false
  try {
    await verifyTurnstile({ body: {}, ip: '127.0.0.1' }, responseRecorder(), () => { continued = true })
    assert.equal(continued, true)
  } finally {
    restoreEnvironment('NODE_ENV', originalNodeEnv)
    restoreEnvironment('TURNSTILE_SECRET_KEY', originalSecret)
  }
})

test('configured Turnstile rejects a missing browser token', async () => {
  const originalSecret = process.env.TURNSTILE_SECRET_KEY
  process.env.TURNSTILE_SECRET_KEY = 'secret'
  const response = responseRecorder()
  try {
    await verifyTurnstile({ body: {}, ip: '127.0.0.1' }, response, () => assert.fail('must not continue'))
    assert.equal(response.statusCode, 400)
  } finally {
    restoreEnvironment('TURNSTILE_SECRET_KEY', originalSecret)
  }
})

test('configured Turnstile accepts a valid crm_lead token', async () => {
  const originalSecret = process.env.TURNSTILE_SECRET_KEY
  const originalFetch = global.fetch
  process.env.TURNSTILE_SECRET_KEY = 'secret'
  global.fetch = async () => ({ ok: true, json: async () => ({ success: true, action: 'crm_lead' }) })
  try {
    let continued = false
    await verifyTurnstile({ body: { turnstileToken: 'valid-token' }, ip: '127.0.0.1' }, responseRecorder(), () => { continued = true })
    assert.equal(continued, true)
  } finally {
    global.fetch = originalFetch
    restoreEnvironment('TURNSTILE_SECRET_KEY', originalSecret)
  }
})
