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
  META_TOKEN_ENCRYPTION_KEY_PREVIOUS: '',
  META_OAUTH_ENABLED: 'false',
  META_LOGIN_CONFIG_ID: '',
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

test('existing production deployments can omit bootstrap and Turnstile credentials', () => {
  withEnvironment({
    ...productionEnvironment,
    ADMIN_USERNAME: '',
    ADMIN_PASSWORD: '',
    TURNSTILE_SITE_KEY: '',
    TURNSTILE_SECRET_KEY: '',
  }, () => assert.doesNotThrow(validateEnvironment))
})

test('production rejects incomplete bootstrap credentials', () => {
  withEnvironment({ ...productionEnvironment, ADMIN_PASSWORD: '' }, () => {
    assert.throws(validateEnvironment, /configured together/)
  })
})

test('production rejects incomplete Turnstile credentials', () => {
  withEnvironment({ ...productionEnvironment, TURNSTILE_SECRET_KEY: '' }, () => {
    assert.throws(validateEnvironment, /configured together/)
  })
})

test('Meta configuration no longer requires a manually created verify token', () => {
  withEnvironment({
    ...productionEnvironment,
    META_APP_ID: '123456789',
    META_APP_SECRET: 'meta-app-secret',
    META_VERIFY_TOKEN: '',
    META_TOKEN_ENCRYPTION_KEY: 'a'.repeat(64),
  }, () => assert.doesNotThrow(validateEnvironment))
})

test('Meta OAuth cannot be enabled without its Business Login configuration', () => {
  withEnvironment({
    ...productionEnvironment,
    META_APP_ID: '123456789',
    META_APP_SECRET: 'meta-app-secret',
    META_TOKEN_ENCRYPTION_KEY: 'a'.repeat(64),
    META_OAUTH_ENABLED: 'true',
    META_LOGIN_CONFIG_ID: '',
  }, () => assert.throws(validateEnvironment, /META_LOGIN_CONFIG_ID/))
})

test('Meta Graph version and recovery bounds must be explicitly valid', () => {
  withEnvironment({ ...productionEnvironment, META_GRAPH_API_VERSION: 'latest' }, () => {
    assert.throws(validateEnvironment, /META_GRAPH_API_VERSION/)
  })
  withEnvironment({ ...productionEnvironment, META_GRAPH_API_VERSION: 'v25.0', META_RECONCILE_MAX_LEADS_PER_FORM: '5001' }, () => {
    assert.throws(validateEnvironment, /META_RECONCILE_MAX_LEADS_PER_FORM/)
  })
})

test('Meta worker intervals must be finite and respect their safe polling bounds', () => {
  withEnvironment({ ...productionEnvironment, META_RETRY_INTERVAL_MS: 'soon' }, () => {
    assert.throws(validateEnvironment, /META_RETRY_INTERVAL_MS/)
  })
  withEnvironment({ ...productionEnvironment, META_RECONCILE_WORKER_INTERVAL_MS: '29999' }, () => {
    assert.throws(validateEnvironment, /META_RECONCILE_WORKER_INTERVAL_MS/)
  })
  withEnvironment({ ...productionEnvironment, META_RETRY_INTERVAL_MS: '10000', META_RECONCILE_WORKER_INTERVAL_MS: '30000' }, () => {
    assert.doesNotThrow(validateEnvironment)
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
