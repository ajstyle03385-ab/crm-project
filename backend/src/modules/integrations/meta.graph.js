const crypto = require('crypto')

class MetaGraphError extends Error {
  constructor(message, { code = '', subcode = '', status = 400, transient = false } = {}) {
    super(message)
    this.name = 'MetaGraphError'
    this.code = code
    this.subcode = subcode
    this.status = status
    this.transient = transient
  }
}

function graphVersion() {
  return process.env.META_GRAPH_API_VERSION || 'v25.0'
}

async function graphRequest(path, accessToken, options = {}) {
  const { appSecretProof = true, ...fetchOptions } = options
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), Number(process.env.META_GRAPH_TIMEOUT_MS || 15000))
  try {
    const url = new URL(`https://graph.facebook.com/${graphVersion()}/${path}`)
    const appSecret = String(process.env.META_APP_SECRET || '')
    const appAccessToken = `${String(process.env.META_APP_ID || '')}|${appSecret}`
    const isOAuthExchange = String(path).replace(/^\/+/, '').startsWith('oauth/access_token')
    const shouldProve = appSecretProof && appSecret && accessToken && accessToken !== appAccessToken && !isOAuthExchange
    if (shouldProve) {
      url.searchParams.set('appsecret_proof', crypto.createHmac('sha256', appSecret).update(String(accessToken)).digest('hex'))
    }
    const response = await fetch(url.toString(), {
      ...fetchOptions,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...fetchOptions.headers,
      },
      signal: controller.signal,
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || data.error) {
      const metaError = data.error || {}
      const isTransient = Boolean(metaError.is_transient) || response.status >= 500
      throw new MetaGraphError(metaError.error_user_msg || metaError.message || 'Meta Graph API request failed', {
        code: metaError.code ? String(metaError.code) : '',
        subcode: metaError.error_subcode ? String(metaError.error_subcode) : '',
        status: isTransient ? 502 : 400,
        transient: isTransient,
      })
    }
    return data
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new MetaGraphError('Meta did not respond in time. Try again; if this continues, reconnect the Facebook Page.', { status: 504, transient: true })
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

module.exports = { graphRequest, graphVersion, MetaGraphError }
