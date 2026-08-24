const crypto = require('crypto')
const mongoose = require('mongoose')
const MetaOAuthFlow = require('../../models/MetaOAuthFlow.model')
const { decryptToken, encryptToken } = require('./meta.crypto')
const { graphRequest, graphVersion } = require('./meta.graph')
const { REQUIRED_PAGE_PERMISSIONS, validateMetaPageConnection } = require('./meta.connection-validator')
const { saveValidatedMetaConnection } = require('./meta.connection-service')

const REQUIRED_OAUTH_USER_PERMISSIONS = [...REQUIRED_PAGE_PERMISSIONS, 'business_management']

class MetaOAuthError extends Error {
  constructor(message, code, status = 400) {
    super(message)
    this.name = 'MetaOAuthError'
    this.code = code
    this.status = status
  }
}

function oauthEnabled() {
  return String(process.env.META_OAUTH_ENABLED || '').toLowerCase() === 'true'
}

function firstConfiguredUrl(name) {
  const value = String(process.env[name] || '').split(',').map((item) => item.trim()).find(Boolean)
  if (!value) return ''
  try { return new URL(value).origin } catch { return '' }
}

function oauthCallbackUrl() {
  const apiOrigin = firstConfiguredUrl('PUBLIC_API_URL')
  return apiOrigin ? `${apiOrigin}/api/integrations/meta/oauth/callback` : ''
}

function oauthFrontendOrigin() {
  return firstConfiguredUrl('FRONTEND_URL') || firstConfiguredUrl('PUBLIC_API_URL')
}

function oauthConfigured() {
  return Boolean(
    oauthEnabled()
    && process.env.META_APP_ID
    && process.env.META_APP_SECRET
    && process.env.META_LOGIN_CONFIG_ID
    && process.env.META_TOKEN_ENCRYPTION_KEY
    && oauthCallbackUrl()
    && oauthFrontendOrigin(),
  )
}

function assertOAuthConfigured() {
  if (!oauthEnabled()) throw new MetaOAuthError('Connect Facebook is temporarily disabled. Use Advanced / Manual backup setup.', 'META_OAUTH_DISABLED', 503)
  const missing = []
  if (!process.env.META_APP_ID) missing.push('META_APP_ID')
  if (!process.env.META_APP_SECRET) missing.push('META_APP_SECRET')
  if (!process.env.META_LOGIN_CONFIG_ID) missing.push('META_LOGIN_CONFIG_ID')
  if (!process.env.META_TOKEN_ENCRYPTION_KEY) missing.push('META_TOKEN_ENCRYPTION_KEY')
  if (!oauthCallbackUrl()) missing.push('PUBLIC_API_URL')
  if (!oauthFrontendOrigin()) missing.push('FRONTEND_URL')
  if (missing.length) throw new MetaOAuthError(`Connect Facebook configuration is incomplete: ${missing.join(', ')}`, 'META_OAUTH_NOT_CONFIGURED', 503)
}

function hashOAuthState(state) {
  return crypto.createHash('sha256').update(String(state)).digest('hex')
}

function buildAuthorizationUrl(state) {
  const url = new URL(`https://www.facebook.com/${graphVersion()}/dialog/oauth`)
  url.search = new URLSearchParams({
    client_id: process.env.META_APP_ID,
    redirect_uri: oauthCallbackUrl(),
    state,
    config_id: process.env.META_LOGIN_CONFIG_ID,
    response_type: 'code',
    override_default_response_type: 'true',
  }).toString()
  return url.toString()
}

async function createOAuthFlow({ projectId, adminId }) {
  assertOAuthConfigured()
  const state = crypto.randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000)
  const flow = await MetaOAuthFlow.create({ projectId, adminId, stateHash: hashOAuthState(state), expiresAt })
  return { flowId: flow.id, authorizationUrl: buildAuthorizationUrl(state), expiresAt }
}

async function claimOAuthFlow(state) {
  if (!state || String(state).length > 512) throw new MetaOAuthError('The Facebook connection state is missing or invalid.', 'INVALID_OAUTH_STATE')
  const flow = await MetaOAuthFlow.findOneAndUpdate(
    { stateHash: hashOAuthState(state), status: 'pending', expiresAt: { $gt: new Date() } },
    { $set: { status: 'exchanging' }, $unset: { stateHash: 1 } },
    { returnDocument: 'after' },
  ).select('+pages')
  if (!flow) throw new MetaOAuthError('This Facebook connection attempt is invalid, expired or already used. Start again.', 'OAUTH_STATE_EXPIRED')
  return flow
}

function tokenExchangePath(parameters) {
  return `oauth/access_token?${new URLSearchParams(parameters).toString()}`
}

async function exchangeCodeForUserToken(code, requestGraph = graphRequest) {
  const appId = String(process.env.META_APP_ID)
  const appSecret = String(process.env.META_APP_SECRET)
  const appAccessToken = `${appId}|${appSecret}`
  const shortLived = await requestGraph(tokenExchangePath({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: oauthCallbackUrl(),
    code,
  }), appAccessToken)
  if (!shortLived.access_token) throw new MetaOAuthError('Meta did not return a user access token.', 'OAUTH_TOKEN_EXCHANGE_FAILED')

  const longLived = await requestGraph(tokenExchangePath({
    grant_type: 'fb_exchange_token',
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: shortLived.access_token,
  }), appAccessToken)
  if (!longLived.access_token) throw new MetaOAuthError('Meta did not return a long-lived access token.', 'OAUTH_LONG_LIVED_TOKEN_FAILED')
  return longLived.access_token
}

async function validateOAuthUserToken(userAccessToken, requestGraph = graphRequest) {
  const appId = String(process.env.META_APP_ID)
  const debug = await requestGraph(`debug_token?input_token=${encodeURIComponent(userAccessToken)}`, `${appId}|${process.env.META_APP_SECRET}`)
  const token = debug.data || {}
  if (!token.is_valid) throw new MetaOAuthError('Meta returned an invalid login token. Start the connection again.', 'INVALID_OAUTH_USER_TOKEN')
  if (String(token.app_id || '') !== appId) throw new MetaOAuthError('The Facebook login token belongs to another Meta App.', 'WRONG_OAUTH_APP')
  const scopes = Array.isArray(token.scopes) ? token.scopes.map(String) : []
  const missing = REQUIRED_OAUTH_USER_PERMISSIONS.filter((permission) => !scopes.includes(permission))
  if (missing.length) throw new MetaOAuthError(`Facebook permission ${missing[0]} was not granted. Start again and allow all requested permissions.`, 'OAUTH_PERMISSION_MISSING')
  const expiries = [token.expires_at, token.data_access_expires_at].map(Number).filter((value) => Number.isFinite(value) && value > 0)
  if (expiries.some((value) => value * 1000 <= Date.now())) throw new MetaOAuthError('The Facebook login token has expired. Start the connection again.', 'OAUTH_USER_TOKEN_EXPIRED')
  return token
}

async function listOAuthPages(userAccessToken, requestGraph = graphRequest) {
  const pages = []
  const addPage = (page) => {
    if (!page?.id || !page.access_token || pages.some((item) => item.pageId === String(page.id))) return
    pages.push({
      pageId: String(page.id),
      pageName: String(page.name || ''),
      encryptedAccessToken: encryptToken(page.access_token),
      tasks: Array.isArray(page.tasks) ? page.tasks.map(String) : [],
    })
  }

  let after = ''
  for (let pageNumber = 0; pageNumber < 5; pageNumber += 1) {
    const query = new URLSearchParams({ fields: 'id,name,access_token,tasks', limit: '100' })
    if (after) query.set('after', after)
    const result = await requestGraph(`me/accounts?${query.toString()}`, userAccessToken)
    for (const page of Array.isArray(result.data) ? result.data : []) addPage(page)
    after = String(result.paging?.cursors?.after || '')
    if (!after || !result.paging?.next) break
  }

  // Some New Pages Experience / Business Portfolio Pages are omitted from
  // /me/accounts even when the same user has full control. Discover those
  // business-owned Pages and obtain each Page token directly on the backend.
  if (!pages.length) {
    const businesses = []
    after = ''
    for (let pageNumber = 0; pageNumber < 5; pageNumber += 1) {
      const query = new URLSearchParams({ fields: 'id,name', limit: '100' })
      if (after) query.set('after', after)
      const result = await requestGraph(`me/businesses?${query.toString()}`, userAccessToken)
      for (const business of Array.isArray(result.data) ? result.data : []) {
        if (business?.id && !businesses.includes(String(business.id))) businesses.push(String(business.id))
      }
      after = String(result.paging?.cursors?.after || '')
      if (!after || !result.paging?.next) break
    }

    for (const businessId of businesses.slice(0, 25)) {
      let ownedAfter = ''
      for (let pageNumber = 0; pageNumber < 5; pageNumber += 1) {
        const query = new URLSearchParams({ fields: 'id,name', limit: '100' })
        if (ownedAfter) query.set('after', ownedAfter)
        const result = await requestGraph(`${encodeURIComponent(businessId)}/owned_pages?${query.toString()}`, userAccessToken)
        for (const ownedPage of Array.isArray(result.data) ? result.data : []) {
          if (!ownedPage?.id || pages.some((item) => item.pageId === String(ownedPage.id))) continue
          const page = await requestGraph(`${encodeURIComponent(String(ownedPage.id))}?fields=id%2Cname%2Caccess_token`, userAccessToken)
          addPage({ ...page, name: page.name || ownedPage.name })
        }
        ownedAfter = String(result.paging?.cursors?.after || '')
        if (!ownedAfter || !result.paging?.next) break
      }
    }
  }
  if (!pages.length) {
    throw new MetaOAuthError('No manageable Facebook Pages were returned from your Facebook account or Business Portfolios. Confirm Page full control, Lead Access and business_management permission.', 'NO_FACEBOOK_PAGES')
  }
  return pages
}

async function completeOAuthCallback({ state, code, deniedError = '', requestGraph = graphRequest }) {
  const flow = await claimOAuthFlow(state)
  try {
    if (deniedError) throw new MetaOAuthError('Facebook login was cancelled or permissions were not granted.', 'OAUTH_CANCELLED')
    if (!code || String(code).length > 4096) throw new MetaOAuthError('Meta did not return a valid authorization code.', 'OAUTH_CODE_MISSING')
    const userAccessToken = await exchangeCodeForUserToken(String(code), requestGraph)
    await validateOAuthUserToken(userAccessToken, requestGraph)
    const pages = await listOAuthPages(userAccessToken, requestGraph)
    flow.status = 'ready'
    flow.pages = pages
    flow.errorCode = ''
    flow.errorMessage = ''
    flow.expiresAt = new Date(Date.now() + 15 * 60 * 1000)
    await flow.save()
    return flow
  } catch (error) {
    flow.status = 'failed'
    flow.pages = []
    flow.errorCode = String(error.code || 'META_OAUTH_FAILED').slice(0, 100)
    flow.errorMessage = String(error.message || 'Facebook connection failed').slice(0, 1000)
    flow.expiresAt = new Date(Date.now() + 10 * 60 * 1000)
    await flow.save().catch(() => {})
    error.flowId = flow.id
    throw error
  }
}

function serializeOAuthFlow(flow) {
  return {
    flowId: flow.id,
    projectId: String(flow.projectId),
    status: flow.status,
    pages: (flow.pages || []).map((page) => ({ pageId: page.pageId, pageName: page.pageName, tasks: page.tasks || [] })),
    errorCode: flow.errorCode,
    errorMessage: flow.errorMessage,
    expiresAt: flow.expiresAt,
  }
}

async function getOAuthFlow({ flowId, adminId }) {
  if (!mongoose.isValidObjectId(flowId)) throw new MetaOAuthError('Facebook connection attempt not found.', 'OAUTH_FLOW_NOT_FOUND', 404)
  const flow = await MetaOAuthFlow.findOne({ _id: flowId, adminId }).select('+pages')
  if (!flow) throw new MetaOAuthError('Facebook connection attempt not found.', 'OAUTH_FLOW_NOT_FOUND', 404)
  if (flow.expiresAt <= new Date() && !['completed', 'failed'].includes(flow.status)) {
    throw new MetaOAuthError('This Facebook connection attempt has expired. Start again.', 'OAUTH_FLOW_EXPIRED')
  }
  return serializeOAuthFlow(flow)
}

async function connectOAuthPage({ flowId, project, adminId, pageId }) {
  if (!mongoose.isValidObjectId(flowId)) throw new MetaOAuthError('This Facebook Page selection is invalid or has expired. Start again.', 'OAUTH_FLOW_NOT_READY')
  const normalizedPageId = String(pageId)
  const flow = await MetaOAuthFlow.findOneAndUpdate(
    { _id: flowId, projectId: project._id, adminId, status: 'ready', expiresAt: { $gt: new Date() }, 'pages.pageId': normalizedPageId },
    { $set: { status: 'connecting' } },
    { returnDocument: 'after' },
  ).select('+pages')
  if (!flow) throw new MetaOAuthError('This Facebook Page selection is invalid or has expired. Start again.', 'OAUTH_FLOW_NOT_READY')
  try {
    const page = (flow.pages || []).find((item) => item.pageId === normalizedPageId)
    if (!page) throw new MetaOAuthError('Select a Facebook Page returned by this login attempt.', 'INVALID_OAUTH_PAGE')
    const pageAccessToken = decryptToken(page.encryptedAccessToken)
    const validation = await validateMetaPageConnection({ pageId: page.pageId, pageAccessToken })
    const connection = await saveValidatedMetaConnection({ project, pageAccessToken, validation, connectionMethod: 'oauth' })
    flow.status = 'completed'
    flow.pages = []
    flow.completedAt = new Date()
    flow.expiresAt = new Date(Date.now() + 5 * 60 * 1000)
    await flow.save()
    return connection
  } catch (error) {
    await MetaOAuthFlow.updateOne(
      { _id: flow._id, status: 'connecting', expiresAt: { $gt: new Date() } },
      { $set: { status: 'ready' } },
    ).catch(() => {})
    throw error
  }
}

module.exports = {
  MetaOAuthError,
  buildAuthorizationUrl,
  completeOAuthCallback,
  connectOAuthPage,
  createOAuthFlow,
  getOAuthFlow,
  hashOAuthState,
  listOAuthPages,
  oauthCallbackUrl,
  oauthConfigured,
  oauthEnabled,
  oauthFrontendOrigin,
  serializeOAuthFlow,
  REQUIRED_OAUTH_USER_PERMISSIONS,
}
