const crypto = require('crypto')

function encryptionKey() {
  const value = String(process.env.META_TOKEN_ENCRYPTION_KEY || '')
  if (!/^[a-f0-9]{64}$/i.test(value)) throw new Error('META_TOKEN_ENCRYPTION_KEY must be exactly 64 hexadecimal characters')
  return Buffer.from(value, 'hex')
}

function encryptToken(token) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(String(token), 'utf8'), cipher.final()])
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted.toString('hex')].join('.')
}

function decryptToken(value) {
  const [iv, tag, encrypted] = String(value).split('.')
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'hex'))
  decipher.setAuthTag(Buffer.from(tag, 'hex'))
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'hex')), decipher.final()]).toString('utf8')
}

module.exports = { decryptToken, encryptToken }
