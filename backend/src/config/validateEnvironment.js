function validateEnvironment() {
  const missing = ['MONGODB_URI', 'JWT_SECRET'].filter((name) => !process.env[name])
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
  if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must contain at least 32 characters in production')
  }
  if (process.env.NODE_ENV === 'production') {
    const productionRequired = ['FRONTEND_URL', 'PUBLIC_API_URL', 'ADMIN_EMAIL']
    const productionMissing = productionRequired.filter((name) => !process.env[name])
    if (productionMissing.length) throw new Error(`Missing production environment variables: ${productionMissing.join(', ')}`)
    if (Boolean(process.env.ADMIN_USERNAME) !== Boolean(process.env.ADMIN_PASSWORD)) {
      throw new Error('ADMIN_USERNAME and ADMIN_PASSWORD must be configured together')
    }
    if (process.env.ADMIN_USERNAME && !/^[a-z0-9_.-]{3,40}$/i.test(process.env.ADMIN_USERNAME.trim())) {
      throw new Error('ADMIN_USERNAME must contain 3-40 letters, numbers, dots, dashes or underscores')
    }
    if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length < 12) {
      throw new Error('ADMIN_PASSWORD must contain at least 12 characters in production')
    }
    if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.toLowerCase().includes('replace-with')) {
      throw new Error('ADMIN_PASSWORD must be replaced with a unique production password')
    }
    for (const name of ['FRONTEND_URL', 'PUBLIC_API_URL']) {
      const urls = process.env[name].split(',').map((value) => value.trim()).filter(Boolean)
      if (urls.some((value) => !value.startsWith('https://'))) throw new Error(`${name} must use HTTPS in production`)
    }
  }
  if (Boolean(process.env.RESEND_API_KEY) !== Boolean(process.env.EMAIL_FROM)) {
    throw new Error('RESEND_API_KEY and EMAIL_FROM must be configured together')
  }
  if (Boolean(process.env.TURNSTILE_SITE_KEY) !== Boolean(process.env.TURNSTILE_SECRET_KEY)) {
    throw new Error('TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must be configured together')
  }
  const metaNames = ['META_APP_ID', 'META_APP_SECRET', 'META_TOKEN_ENCRYPTION_KEY']
  const metaValues = metaNames.filter((name) => process.env[name])
  if (metaValues.length && metaValues.length !== metaNames.length) throw new Error(`${metaNames.join(', ')} must be configured together`)
  if (process.env.META_TOKEN_ENCRYPTION_KEY && !/^[a-f0-9]{64}$/i.test(process.env.META_TOKEN_ENCRYPTION_KEY)) throw new Error('META_TOKEN_ENCRYPTION_KEY must be 64 hexadecimal characters')
  const metaOAuthValue = String(process.env.META_OAUTH_ENABLED || '').toLowerCase()
  if (metaOAuthValue && !['true', 'false'].includes(metaOAuthValue)) throw new Error('META_OAUTH_ENABLED must be true or false')
  if (metaOAuthValue === 'true') {
    const oauthRequired = [...metaNames, 'META_LOGIN_CONFIG_ID', 'PUBLIC_API_URL', 'FRONTEND_URL']
    const oauthMissing = oauthRequired.filter((name) => !process.env[name])
    if (oauthMissing.length) throw new Error(`Missing Meta OAuth environment variables: ${oauthMissing.join(', ')}`)
  }
}

module.exports = { validateEnvironment }
