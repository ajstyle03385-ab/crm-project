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
  return process.env.META_GRAPH_API_VERSION || 'v23.0'
}

async function graphRequest(path, accessToken, options = {}) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), Number(process.env.META_GRAPH_TIMEOUT_MS || 15000))
  try {
    const response = await fetch(`https://graph.facebook.com/${graphVersion()}/${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...options.headers,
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
