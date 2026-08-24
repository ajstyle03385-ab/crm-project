const crypto = require('crypto')

function securityHeaders(_request, response, next) {
  response.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  })
  return next()
}

function requestLogger(request, response, next) {
  const requestId = crypto.randomUUID()
  const startedAt = Date.now()
  request.id = requestId
  response.set('X-Request-Id', requestId)
  response.on('finish', () => {
    const pathWithoutQuery = request.originalUrl.split('?')[0]
    const safePath = pathWithoutQuery.replace(/(\/api\/integrations\/leads\/)[^/?]+/, '$1[redacted]')
    console.log(JSON.stringify({ requestId, method: request.method, path: safePath, status: response.statusCode, durationMs: Date.now() - startedAt }))
  })
  return next()
}

function createRateLimiter({ limit, windowMs, message }) {
  const clients = new Map()
  return (request, response, next) => {
    const now = Date.now()
    const key = request.ip || request.socket.remoteAddress || 'unknown'
    const current = clients.get(key)
    const entry = !current || current.resetAt <= now ? { count: 0, resetAt: now + windowMs } : current
    entry.count += 1
    clients.set(key, entry)
    response.set('RateLimit-Limit', String(limit))
    response.set('RateLimit-Remaining', String(Math.max(limit - entry.count, 0)))
    if (entry.count > limit) return response.status(429).json({ success: false, message })
    if (clients.size > 10000) for (const [client, value] of clients) if (value.resetAt <= now) clients.delete(client)
    return next()
  }
}

const loginLimiter = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000, message: 'Too many login attempts. Please try again later.' })
const webhookLimiter = createRateLimiter({ limit: 120, windowMs: 60 * 1000, message: 'Too many webhook requests. Please slow down.' })

module.exports = { loginLimiter, requestLogger, securityHeaders, webhookLimiter }
