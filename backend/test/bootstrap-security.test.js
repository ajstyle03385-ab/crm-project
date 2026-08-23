const test = require('node:test')
const assert = require('node:assert/strict')
const { validateEnvironment } = require('../src/config/validateEnvironment')
const { readBootstrapCredentials } = require('../src/config/bootstrapCredentials')

function withEnvironment(overrides, run) {
  const original = { ...process.env }
  Object.assign(process.env, overrides)
  try {
    return run()
  } finally {
    for (const name of Object.keys(process.env)) delete process.env[name]
    Object.assign(process.env, original)
  }
}

const productionEnvironment = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
  JWT_SECRET: 'a-secure-jwt-secret-with-more-than-32-characters',
  FRONTEND_URL: 'https://crm.example.com',
  PUBLIC_API_URL: 'https://crm.example.com',
  ADMIN_USERNAME: 'company.admin',
  ADMIN_PASSWORD: 'unique-initial-password-123!',
  ADMIN_EMAIL: 'admin@example.com',
  TURNSTILE_SITE_KEY: 'test-site-key',
  TURNSTILE_SECRET_KEY: 'test-secret-key',
  RESEND_API_KEY: '',
  EMAIL_FROM: '',
  META_APP_ID: '',
  META_APP_SECRET: '',
  META_VERIFY_TOKEN: '',
  META_TOKEN_ENCRYPTION_KEY: '',
}

test('production accepts secure bootstrap credentials', () => {
  withEnvironment(productionEnvironment, () => assert.doesNotThrow(validateEnvironment))
})

test('production rejects a missing bootstrap password', () => {
  withEnvironment({ ...productionEnvironment, ADMIN_PASSWORD: '' }, () => {
    assert.throws(validateEnvironment, /ADMIN_PASSWORD/)
  })
})

test('production rejects a weak bootstrap password', () => {
  withEnvironment({ ...productionEnvironment, ADMIN_PASSWORD: 'short-pass' }, () => {
    assert.throws(validateEnvironment, /at least 12 characters/)
  })
})

test('production rejects missing public form verification keys', () => {
  withEnvironment({ ...productionEnvironment, TURNSTILE_SECRET_KEY: '' }, () => {
    assert.throws(validateEnvironment, /TURNSTILE_SECRET_KEY/)
  })
})

test('bootstrap credentials have no hard-coded fallback', () => {
  withEnvironment({ ADMIN_USERNAME: '', ADMIN_PASSWORD: '' }, () => {
    assert.throws(readBootstrapCredentials, /ADMIN_USERNAME and ADMIN_PASSWORD/)
  })
})

test('bootstrap username is normalized from the environment', () => {
  withEnvironment({ ADMIN_USERNAME: ' Company.Admin ', ADMIN_PASSWORD: 'unique-password' }, () => {
    assert.deepEqual(readBootstrapCredentials(), { username: 'company.admin', password: 'unique-password' })
  })
})
