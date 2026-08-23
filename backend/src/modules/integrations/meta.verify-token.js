const crypto = require('crypto')

const tokenPurpose = 'nexora-crm-meta-webhook-verification-v1'

function getMetaVerifyToken() {
  const legacyToken = String(process.env.META_VERIFY_TOKEN || '').trim()
  if (legacyToken) return legacyToken
  const appSecret = String(process.env.META_APP_SECRET || '')
  if (!appSecret) return ''
  return crypto.createHmac('sha256', appSecret).update(tokenPurpose).digest('hex')
}

function matchesMetaVerifyToken(candidate) {
  const expected = getMetaVerifyToken()
  const received = String(candidate || '')
  return Boolean(expected)
    && received.length === expected.length
    && crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected))
}

module.exports = { getMetaVerifyToken, matchesMetaVerifyToken }
