function validateEnvironment() {
  const missing = ['MONGODB_URI', 'JWT_SECRET', 'ADMIN_USERNAME', 'ADMIN_PASSWORD'].filter((name) => !process.env[name])
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
  if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must contain at least 32 characters in production')
  }
  if (process.env.NODE_ENV === 'production') {
    const productionRequired = ['FRONTEND_URL', 'PUBLIC_API_URL', 'ADMIN_USERNAME', 'ADMIN_PASSWORD', 'ADMIN_EMAIL', 'RESEND_API_KEY', 'EMAIL_FROM']
    const productionMissing = productionRequired.filter((name) => !process.env[name])
    if (productionMissing.length) throw new Error(`Missing production environment variables: ${productionMissing.join(', ')}`)
    if (process.env.ADMIN_PASSWORD.length < 12) throw new Error('ADMIN_PASSWORD must contain at least 12 characters in production')
    for (const name of ['FRONTEND_URL', 'PUBLIC_API_URL']) {
      const urls = process.env[name].split(',').map((value) => value.trim()).filter(Boolean)
      if (urls.some((value) => !value.startsWith('https://'))) throw new Error(`${name} must use HTTPS in production`)
    }
  }
  const metaNames = ['META_APP_ID', 'META_APP_SECRET', 'META_VERIFY_TOKEN', 'META_TOKEN_ENCRYPTION_KEY']
  const metaValues = metaNames.filter((name) => process.env[name])
  if (metaValues.length && metaValues.length !== metaNames.length) throw new Error(`${metaNames.join(', ')} must be configured together`)
  if (process.env.META_TOKEN_ENCRYPTION_KEY && !/^[a-f0-9]{64}$/i.test(process.env.META_TOKEN_ENCRYPTION_KEY)) throw new Error('META_TOKEN_ENCRYPTION_KEY must be 64 hexadecimal characters')
}

module.exports = { validateEnvironment }
