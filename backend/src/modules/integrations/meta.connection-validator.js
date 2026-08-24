const { graphRequest } = require('./meta.graph')

const REQUIRED_PAGE_PERMISSIONS = [
  'leads_retrieval',
  'pages_manage_ads',
  'pages_manage_metadata',
  'pages_show_list',
  'pages_read_engagement',
]

class MetaConnectionValidationError extends Error {
  constructor(message, code, details = {}) {
    super(message)
    this.name = 'MetaConnectionValidationError'
    this.code = code
    this.status = 400
    this.details = details
  }
}

function unixTimestampToDate(value) {
  const seconds = Number(value)
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null
}

function ensureConfigured(appId, appSecret) {
  if (!appId || !appSecret) {
    throw new MetaConnectionValidationError('Meta App ID and App Secret are not configured on the server.', 'META_NOT_CONFIGURED')
  }
}

function ensurePageId(pageId) {
  const normalized = String(pageId || '').trim()
  if (!/^\d{5,30}$/.test(normalized)) {
    throw new MetaConnectionValidationError('Enter a valid numeric Facebook Page ID.', 'INVALID_PAGE_ID')
  }
  return normalized
}

function ensurePageToken(pageAccessToken) {
  const normalized = String(pageAccessToken || '').trim()
  if (!normalized) throw new MetaConnectionValidationError('Facebook Page Access Token is required.', 'MISSING_PAGE_TOKEN')
  if (normalized.length > 4096) throw new MetaConnectionValidationError('Facebook Page Access Token is too long.', 'INVALID_PAGE_TOKEN')
  return normalized
}

async function validateMetaPageConnection({
  pageId,
  pageAccessToken,
  formId = '',
  appId = process.env.META_APP_ID,
  appSecret = process.env.META_APP_SECRET,
  subscribe = true,
  requestGraph = graphRequest,
}) {
  ensureConfigured(appId, appSecret)
  const normalizedPageId = ensurePageId(pageId)
  const normalizedToken = ensurePageToken(pageAccessToken)
  const normalizedFormId = String(formId || '').trim()
  if (normalizedFormId && !/^\d{5,30}$/.test(normalizedFormId)) {
    throw new MetaConnectionValidationError('Enter a valid numeric Meta Instant Form ID.', 'INVALID_FORM_ID')
  }

  const appAccessToken = `${appId}|${appSecret}`
  const debugResult = await requestGraph(`debug_token?input_token=${encodeURIComponent(normalizedToken)}`, appAccessToken)
  const token = debugResult.data || {}
  if (!token.is_valid) {
    throw new MetaConnectionValidationError('This Page Access Token is invalid or has been revoked. Generate a fresh token and try again.', 'INVALID_PAGE_TOKEN')
  }
  if (String(token.app_id || '') !== String(appId)) {
    throw new MetaConnectionValidationError('This token belongs to a different Meta App. Generate the Page token from this CRM\'s Meta App.', 'WRONG_META_APP', { expectedAppId: String(appId) })
  }

  const expiresAt = unixTimestampToDate(token.expires_at)
  const dataAccessExpiresAt = unixTimestampToDate(token.data_access_expires_at)
  const now = Date.now()
  if ((expiresAt && expiresAt.getTime() <= now) || (dataAccessExpiresAt && dataAccessExpiresAt.getTime() <= now)) {
    throw new MetaConnectionValidationError('This Page Access Token has expired. Generate a fresh token and reconnect.', 'EXPIRED_PAGE_TOKEN')
  }

  const permissions = Array.from(new Set((Array.isArray(token.scopes) ? token.scopes : []).map(String))).sort()
  const missingPermissions = REQUIRED_PAGE_PERMISSIONS.filter((permission) => !permissions.includes(permission))
  if (missingPermissions.length) {
    const first = missingPermissions[0]
    throw new MetaConnectionValidationError(`This token does not have ${first} permission. Reconnect Facebook and allow all requested permissions.`, 'MISSING_META_PERMISSIONS', { missingPermissions })
  }

  const page = await requestGraph('me?fields=id,name', normalizedToken)
  if (!page.id || String(page.id) !== normalizedPageId) {
    throw new MetaConnectionValidationError(`This token is for Facebook Page ${page.name || page.id || 'unknown'}, not Page ${normalizedPageId}.`, 'WRONG_FACEBOOK_PAGE', { tokenPageId: page.id ? String(page.id) : '' })
  }
  if (token.profile_id && String(token.profile_id) !== normalizedPageId) {
    throw new MetaConnectionValidationError('The token profile does not match the selected Facebook Page.', 'WRONG_FACEBOOK_PAGE', { tokenPageId: String(token.profile_id) })
  }

  let formsResult
  try {
    formsResult = await requestGraph(`${encodeURIComponent(normalizedPageId)}/leadgen_forms?fields=id,name,status&limit=100`, normalizedToken)
  } catch (error) {
    if (error.transient || Number(error.status) >= 500) throw error
    throw new MetaConnectionValidationError('CRM cannot read this Page\'s Instant Forms. Grant this user/app Lead Access Manager access and all requested Lead Ads permissions, then reconnect.', 'META_LEAD_ACCESS_NOT_GRANTED', { metaCode: String(error.code || '') })
  }
  const forms = Array.isArray(formsResult.data) ? [...formsResult.data] : []
  let formCursor = String(formsResult.paging?.cursors?.after || '')
  try {
    for (let pageNumber = 1; normalizedFormId && !forms.some((item) => String(item.id) === normalizedFormId) && formsResult.paging?.next && formCursor && pageNumber < 10; pageNumber += 1) {
      formsResult = await requestGraph(`${encodeURIComponent(normalizedPageId)}/leadgen_forms?fields=id,name,status&limit=100&after=${encodeURIComponent(formCursor)}`, normalizedToken)
      for (const item of Array.isArray(formsResult.data) ? formsResult.data : []) {
        if (!forms.some((existing) => String(existing.id) === String(item.id))) forms.push(item)
      }
      formCursor = String(formsResult.paging?.cursors?.after || '')
    }
  } catch (error) {
    if (error.transient || Number(error.status) >= 500) throw error
    throw new MetaConnectionValidationError('CRM cannot finish checking this Page\'s Instant Forms. Confirm Lead Access Manager access, then reconnect.', 'META_LEAD_ACCESS_NOT_GRANTED', { metaCode: String(error.code || '') })
  }
  let form = null
  if (normalizedFormId) {
    form = forms.find((item) => String(item.id) === normalizedFormId)
    if (!form) {
      throw new MetaConnectionValidationError('This Instant Form does not belong to the selected Page, or this token cannot access it.', 'FORM_NOT_ACCESSIBLE')
    }
  }

  if (subscribe) {
    const subscribeResult = await requestGraph(`${encodeURIComponent(normalizedPageId)}/subscribed_apps?subscribed_fields=leadgen`, normalizedToken, { method: 'POST' })
    if (subscribeResult.success !== true) {
      throw new MetaConnectionValidationError('Meta did not accept the leadgen webhook subscription for this Page.', 'META_SUBSCRIPTION_FAILED')
    }
  }

  const subscriptionResult = await requestGraph(`${encodeURIComponent(normalizedPageId)}/subscribed_apps?fields=id,name,subscribed_fields`, normalizedToken)
  const subscriptions = Array.isArray(subscriptionResult.data) ? subscriptionResult.data : []
  const appSubscription = subscriptions.find((item) => String(item.id) === String(appId))
  if (!appSubscription || !Array.isArray(appSubscription.subscribed_fields) || !appSubscription.subscribed_fields.includes('leadgen')) {
    throw new MetaConnectionValidationError('The Facebook Page is not subscribed to this app\'s leadgen webhook.', 'META_SUBSCRIPTION_NOT_CONFIRMED')
  }

  return {
    pageId: normalizedPageId,
    pageName: String(page.name || ''),
    formId: normalizedFormId,
    formName: String(form?.name || ''),
    formStatus: String(form?.status || ''),
    metaAppId: String(token.app_id),
    tokenType: String(token.type || ''),
    tokenExpiresAt: expiresAt,
    dataAccessExpiresAt,
    permissions,
    subscriptionStatus: 'active',
    leadAccessStatus: forms.length ? 'verified' : 'no_forms',
    checkedAt: new Date(),
  }
}

module.exports = { MetaConnectionValidationError, REQUIRED_PAGE_PERMISSIONS, validateMetaPageConnection }
