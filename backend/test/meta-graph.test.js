const crypto = require('crypto')
const test = require('node:test')
const assert = require('node:assert/strict')
const { graphRequest } = require('../src/modules/integrations/meta.graph')

test('sends ordinary Meta access tokens in the Authorization header', async () => {
  const originalFetch = global.fetch
  let request
  global.fetch = async (url, options) => {
    request = { url, options }
    return { ok: true, json: async () => ({ id: '123456' }) }
  }
  try {
    const result = await graphRequest('me?fields=id', 'private-page-token')
    assert.equal(result.id, '123456')
    assert.equal(request.url.includes('private-page-token'), false)
    assert.equal(request.url.includes('access_token='), false)
    assert.equal(request.options.headers.Authorization, 'Bearer private-page-token')
  } finally {
    global.fetch = originalFetch
  }
})

test('adds appsecret_proof for Page and user Graph requests without exposing the access token', async () => {
  const originalFetch = global.fetch
  const originalAppId = process.env.META_APP_ID
  const originalAppSecret = process.env.META_APP_SECRET
  let requestUrl = ''
  process.env.META_APP_ID = '123456'
  process.env.META_APP_SECRET = 'server-app-secret'
  global.fetch = async (url) => {
    requestUrl = String(url)
    return { ok: true, json: async () => ({ id: '123456' }) }
  }
  try {
    await graphRequest('me?fields=id', 'private-page-token')
    const url = new URL(requestUrl)
    const expected = crypto.createHmac('sha256', 'server-app-secret').update('private-page-token').digest('hex')
    assert.equal(url.searchParams.get('appsecret_proof'), expected)
    assert.equal(requestUrl.includes('private-page-token'), false)
  } finally {
    global.fetch = originalFetch
    if (originalAppId === undefined) delete process.env.META_APP_ID
    else process.env.META_APP_ID = originalAppId
    if (originalAppSecret === undefined) delete process.env.META_APP_SECRET
    else process.env.META_APP_SECRET = originalAppSecret
  }
})

test('does not add appsecret_proof to OAuth code exchange requests', async () => {
  const originalFetch = global.fetch
  const originalAppId = process.env.META_APP_ID
  const originalAppSecret = process.env.META_APP_SECRET
  let requestUrl = ''
  process.env.META_APP_ID = '123456'
  process.env.META_APP_SECRET = 'server-app-secret'
  global.fetch = async (url) => {
    requestUrl = String(url)
    return { ok: true, json: async () => ({ access_token: 'issued-token' }) }
  }
  try {
    await graphRequest('oauth/access_token?code=single-use-code', '123456|server-app-secret')
    assert.equal(new URL(requestUrl).searchParams.has('appsecret_proof'), false)
  } finally {
    global.fetch = originalFetch
    if (originalAppId === undefined) delete process.env.META_APP_ID
    else process.env.META_APP_ID = originalAppId
    if (originalAppSecret === undefined) delete process.env.META_APP_SECRET
    else process.env.META_APP_SECRET = originalAppSecret
  }
})

test('converts a Meta Graph error into a safe actionable error', async () => {
  const originalFetch = global.fetch
  global.fetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({ error: { message: 'Invalid OAuth access token.', code: 190, error_subcode: 463 } }),
  })
  try {
    await assert.rejects(
      graphRequest('me?fields=id', 'expired-token'),
      (error) => error.name === 'MetaGraphError' && error.code === '190' && error.subcode === '463' && error.status === 400,
    )
  } finally {
    global.fetch = originalFetch
  }
})
