const test = require('node:test')
const assert = require('node:assert/strict')
const { getMetaVerifyToken, matchesMetaVerifyToken } = require('../src/modules/integrations/meta.verify-token')

function withMetaEnvironment(values, run) {
  const originalSecret = process.env.META_APP_SECRET
  const originalToken = process.env.META_VERIFY_TOKEN
  if (values.appSecret === undefined) delete process.env.META_APP_SECRET
  else process.env.META_APP_SECRET = values.appSecret
  if (values.verifyToken === undefined) delete process.env.META_VERIFY_TOKEN
  else process.env.META_VERIFY_TOKEN = values.verifyToken
  try {
    return run()
  } finally {
    if (originalSecret === undefined) delete process.env.META_APP_SECRET
    else process.env.META_APP_SECRET = originalSecret
    if (originalToken === undefined) delete process.env.META_VERIFY_TOKEN
    else process.env.META_VERIFY_TOKEN = originalToken
  }
}

test('generates a stable 64-character token from the Meta app secret', () => {
  withMetaEnvironment({ appSecret: 'company-meta-secret', verifyToken: '' }, () => {
    const first = getMetaVerifyToken()
    const second = getMetaVerifyToken()
    assert.equal(first.length, 64)
    assert.equal(first, second)
    assert.equal(matchesMetaVerifyToken(first), true)
    const altered = `${first.slice(0, -1)}${first.endsWith('0') ? '1' : '0'}`
    assert.equal(matchesMetaVerifyToken(altered), false)
  })
})

test('different Meta app secrets generate different verify tokens', () => {
  const first = withMetaEnvironment({ appSecret: 'first-secret' }, getMetaVerifyToken)
  const second = withMetaEnvironment({ appSecret: 'second-secret' }, getMetaVerifyToken)
  assert.notEqual(first, second)
})

test('keeps an existing explicit verify token for backward compatibility', () => {
  withMetaEnvironment({ appSecret: 'company-meta-secret', verifyToken: 'existing-render-token' }, () => {
    assert.equal(getMetaVerifyToken(), 'existing-render-token')
    assert.equal(matchesMetaVerifyToken('existing-render-token'), true)
  })
})

test('does not generate a token before the Meta app secret is configured', () => {
  withMetaEnvironment({}, () => assert.equal(getMetaVerifyToken(), ''))
})
