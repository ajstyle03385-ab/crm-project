const verificationEndpoint = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

async function verifyTurnstile(request, response, next) {
  const secret = String(process.env.TURNSTILE_SECRET_KEY || '')
  if (!secret && process.env.NODE_ENV !== 'production') return next()
  if (!secret) return response.status(503).json({ success: false, message: 'Public form verification is not configured' })

  const token = String(request.body?.turnstileToken || request.body?.['cf-turnstile-response'] || '')
  if (!token || token.length > 2048) {
    return response.status(400).json({ success: false, message: 'Please complete the security verification and try again' })
  }

  try {
    const payload = new URLSearchParams({ secret, response: token })
    if (request.ip) payload.set('remoteip', request.ip)
    const verification = await fetch(verificationEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: payload,
      signal: AbortSignal.timeout(8000),
    })
    const result = await verification.json().catch(() => ({}))
    if (!verification.ok) throw new Error('Turnstile verification service rejected the request')
    if (!result.success || result.action !== 'crm_lead') {
      return response.status(400).json({ success: false, message: 'Security verification failed or expired. Please try again.' })
    }
    return next()
  } catch (error) {
    console.error('Turnstile verification failed:', error.message)
    return response.status(502).json({ success: false, message: 'Security verification is temporarily unavailable. Please try again.' })
  }
}

module.exports = { verifyTurnstile }
