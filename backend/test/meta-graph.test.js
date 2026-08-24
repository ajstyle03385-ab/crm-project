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
