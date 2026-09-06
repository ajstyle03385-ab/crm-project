const test = require('node:test')
const assert = require('node:assert/strict')
const nodemailer = require('nodemailer')
const { sendEmail } = require('../src/modules/auth/email.service')

test('HTTPS email takes priority over SMTP and retries temporary provider errors safely', async () => {
  const keys = ['RESEND_API_KEY', 'EMAIL_FROM', 'SMTP_USER', 'SMTP_PASS']
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  const originalFetch = global.fetch
  const originalTransport = nodemailer.createTransport
  const requests = []
  let smtpCalls = 0
  Object.assign(process.env, { RESEND_API_KEY: 'test-key', EMAIL_FROM: 'test@example.com', SMTP_USER: 'test@example.com', SMTP_PASS: 'test-password' })
  nodemailer.createTransport = () => ({ sendMail: async () => { smtpCalls += 1 } })
  global.fetch = async (_url, options) => {
    requests.push(options)
    return requests.length === 1
      ? { ok: false, status: 503, json: async () => ({ message: 'Temporarily unavailable' }) }
      : { ok: true, status: 200, json: async () => ({ id: 'provider-id' }) }
  }
  try {
    assert.deepEqual(await sendEmail({ to: 'agent@example.com', subject: 'Assigned', html: '<p>Lead</p>' }), { id: 'provider-id' })
    assert.equal(smtpCalls, 0)
    assert.equal(requests.length, 2)
    assert.ok(requests[0].headers['Idempotency-Key'])
    assert.equal(requests[0].headers['Idempotency-Key'], requests[1].headers['Idempotency-Key'])
    requests.length = 0
    global.fetch = async () => {
      requests.push({})
      return { ok: false, status: 403, json: async () => ({ message: 'Sender domain unverified' }) }
    }
    await assert.rejects(sendEmail({ to: 'agent@example.com', subject: 'Assigned', html: 'Lead' }), /403.*Sender domain unverified/)
    assert.equal(requests.length, 1)
  } finally {
    global.fetch = originalFetch
    nodemailer.createTransport = originalTransport
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  }
})
