const test = require('node:test')
const assert = require('node:assert/strict')
const MetaOAuthFlow = require('../src/models/MetaOAuthFlow.model')
const { decryptToken } = require('../src/modules/integrations/meta.crypto')
const { buildAuthorizationUrl, completeOAuthCallback, connectOAuthPage, hashOAuthState, listOAuthPages, oauthConfigured, REQUIRED_OAUTH_USER_PERMISSIONS } = require('../src/modules/integrations/meta.oauth')
const { popupHtml, popupSecurityHeaders } = require('../src/modules/integrations/meta.oauth.controller')

const oauthEnvironment = {
  META_APP_ID: 'app-123',
  META_APP_SECRET: 'private-app-secret',
  META_LOGIN_CONFIG_ID: 'config-456',
  META_TOKEN_ENCRYPTION_KEY: 'a'.repeat(64),
  META_OAUTH_ENABLED: 'true',
  PUBLIC_API_URL: 'https://api.example.com',
  FRONTEND_URL: 'https://crm.example.com',
}

async function withOAuthEnvironment(run) {
  const original = Object.fromEntries(Object.keys(oauthEnvironment).map((name) => [name, process.env[name]]))
  Object.assign(process.env, oauthEnvironment)
  try { return await run() } finally {
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
}

test('builds Facebook Login for Business URL without exposing the App Secret', async () => {
  await withOAuthEnvironment(async () => {
    assert.equal(oauthConfigured(), true)
    const authorizationUrl = new URL(buildAuthorizationUrl('one-time-state'))
    assert.equal(authorizationUrl.hostname, 'www.facebook.com')
    assert.equal(authorizationUrl.searchParams.get('client_id'), 'app-123')
    assert.equal(authorizationUrl.searchParams.get('config_id'), 'config-456')
    assert.equal(authorizationUrl.searchParams.get('redirect_uri'), 'https://api.example.com/api/integrations/meta/oauth/callback')
    assert.equal(authorizationUrl.searchParams.get('state'), 'one-time-state')
    assert.equal(authorizationUrl.searchParams.has('scope'), false)
    assert.equal(authorizationUrl.toString().includes('private-app-secret'), false)
  })
})

test('exchanges a one-time callback and encrypts returned Page tokens', async () => {
  await withOAuthEnvironment(async () => {
    const originalFindOneAndUpdate = MetaOAuthFlow.findOneAndUpdate
    const flow = {
      id: 'flow-1',
      status: 'pending',
      pages: [],
      async save() { this.saved = true },
    }
    let claimFilter
    MetaOAuthFlow.findOneAndUpdate = (filter) => {
      claimFilter = filter
      return { select: async () => flow }
    }
    const graphCalls = []
    const requestGraph = async (path) => {
      graphCalls.push(path)
      if (graphCalls.length === 1) return { access_token: 'short-user-token' }
      if (graphCalls.length === 2) return { access_token: 'long-user-token' }
      if (path.startsWith('debug_token?')) return { data: { is_valid: true, app_id: 'app-123', scopes: REQUIRED_OAUTH_USER_PERMISSIONS } }
      if (path.startsWith('me/accounts?')) return { data: [{ id: '123456', name: 'AJ Style', access_token: 'raw-page-token', tasks: ['ADVERTISE'] }] }
      throw new Error(`Unexpected Graph path: ${path}`)
    }
    try {
      const result = await completeOAuthCallback({ state: 'one-time-state', code: 'single-use-code', requestGraph })
      assert.equal(claimFilter.stateHash, hashOAuthState('one-time-state'))
      assert.notEqual(claimFilter.stateHash, 'one-time-state')
      assert.equal(result.status, 'ready')
      assert.equal(result.saved, true)
      assert.equal(result.pages.length, 1)
      assert.equal(result.pages[0].encryptedAccessToken.includes('raw-page-token'), false)
      assert.equal(decryptToken(result.pages[0].encryptedAccessToken), 'raw-page-token')
      assert.equal(JSON.stringify(result).includes('long-user-token'), false)
    } finally {
      MetaOAuthFlow.findOneAndUpdate = originalFindOneAndUpdate
    }
  })
})

test('discovers Business Portfolio owned Pages when me/accounts is empty', async () => {
  await withOAuthEnvironment(async () => {
    const calls = []
    const pages = await listOAuthPages('user-token', async (path) => {
      calls.push(path)
      if (path.startsWith('me/accounts?')) return { data: [] }
      if (path.startsWith('me/businesses?')) return { data: [{ id: 'business-1', name: 'IndoorCricketArena' }] }
      if (path.startsWith('business-1/owned_pages?')) return { data: [{ id: '1190908297449361', name: 'Life Of Aj' }] }
      if (path === '1190908297449361?fields=id%2Cname%2Caccess_token') {
        return { id: '1190908297449361', name: 'Life Of Aj', access_token: 'business-page-token' }
      }
      throw new Error(`Unexpected Graph path: ${path}`)
    })
    assert.equal(pages.length, 1)
    assert.equal(pages[0].pageName, 'Life Of Aj')
    assert.equal(decryptToken(pages[0].encryptedAccessToken), 'business-page-token')
    assert.equal(calls.some((path) => path.startsWith('me/businesses?')), true)
  })
})

test('rejects an expired or replayed OAuth state before token exchange', async () => {
  await withOAuthEnvironment(async () => {
    const originalFindOneAndUpdate = MetaOAuthFlow.findOneAndUpdate
    MetaOAuthFlow.findOneAndUpdate = () => ({ select: async () => null })
    let graphCalled = false
    try {
      await assert.rejects(
        completeOAuthCallback({ state: 'already-used-state', code: 'code', requestGraph: async () => { graphCalled = true } }),
        (error) => error.code === 'OAUTH_STATE_EXPIRED',
      )
      assert.equal(graphCalled, false)
    } finally {
      MetaOAuthFlow.findOneAndUpdate = originalFindOneAndUpdate
    }
  })
})

test('atomically claims one selected Page before connection validation starts', async () => {
  const originalFindOneAndUpdate = MetaOAuthFlow.findOneAndUpdate
  let claim
  MetaOAuthFlow.findOneAndUpdate = (filter, update, options) => {
    claim = { filter, update, options }
    return { select: async () => null }
  }
  try {
    await assert.rejects(
      connectOAuthPage({
        flowId: '64b000000000000000000001',
        project: { _id: '64b000000000000000000002' },
        adminId: '64b000000000000000000003',
        pageId: '123456',
      }),
      (error) => error.code === 'OAUTH_FLOW_NOT_READY',
    )
    assert.equal(claim.filter.status, 'ready')
    assert.equal(claim.filter['pages.pageId'], '123456')
    assert.equal(claim.update.$set.status, 'connecting')
    assert.equal(claim.options.returnDocument, 'after')
    assert.equal(MetaOAuthFlow.schema.path('status').enumValues.includes('connecting'), true)
  } finally {
    MetaOAuthFlow.findOneAndUpdate = originalFindOneAndUpdate
  }
})

test('OAuth popup script and CSP share a one-time nonce and suppress referrers', () => {
  const originalFrontend = process.env.FRONTEND_URL
  process.env.FRONTEND_URL = 'https://crm.example.com'
  try {
    const nonce = 'test-nonce-value'
    const headers = popupSecurityHeaders(nonce)
    const html = popupHtml({ status: 'ready', flowId: 'flow-1' }, nonce)
    assert.match(headers['Content-Security-Policy'], /script-src 'nonce-test-nonce-value'/)
    assert.equal(headers['Referrer-Policy'], 'no-referrer')
    assert.match(html, /<script nonce="test-nonce-value">/)
    assert.match(html, /postMessage\(result,targetOrigin\)/)
  } finally {
    if (originalFrontend === undefined) delete process.env.FRONTEND_URL
    else process.env.FRONTEND_URL = originalFrontend
  }
})
