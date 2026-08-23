function readBootstrapCredentials() {
  const username = String(process.env.ADMIN_USERNAME || '').trim().toLowerCase()
  const password = String(process.env.ADMIN_PASSWORD || '')
  if (!username || !password) {
    throw new Error('ADMIN_USERNAME and ADMIN_PASSWORD are required to create the initial administrator')
  }
  return { username, password }
}

module.exports = { readBootstrapCredentials }
