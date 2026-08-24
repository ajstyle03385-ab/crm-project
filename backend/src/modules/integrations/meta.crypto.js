const crypto = require('crypto')

class MetaTokenDecryptionError extends Error {
  constructor(message) {
    super(message)
    this.name = 'MetaTokenDecryptionError'
    this.code = 'META_TOKEN_DECRYPT_FAILED'
  }
}

function parseKey(value, name) {
  const normalized = String(value || '').trim()
  if (!/^[a-f0-9]{64}$/i.test(normalized)) throw new Error(`${name} must contain exactly 64 hexadecimal characters`)
  return Buffer.from(normalized, 'hex')
}

function encryptionKeys() {
  const current = parseKey(process.env.META_TOKEN_ENCRYPTION_KEY, 'META_TOKEN_ENCRYPTION_KEY')
  const previous = String(process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS || '').split(',').map((value) => value.trim()).filter(Boolean).map((value) => parseKey(value, 'META_TOKEN_ENCRYPTION_KEY_PREVIOUS'))
  return [current, ...previous]
}

function keyId(key) {
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 12)
}

function currentEncryptionKeyId() {
  return keyId(encryptionKeys()[0])
}

function encryptToken(token) {
  const key = encryptionKeys()[0]
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(String(token), 'utf8'), cipher.final()])
  return ['v1', keyId(key), iv.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted.toString('hex')].join('.')
}

function decryptTokenWithMetadata(value) {
  const parts = String(value || '').split('.')
  const versioned = parts.length === 5 && parts[0] === 'v1'
  const [storedKeyId, iv, tag, encrypted] = versioned ? parts.slice(1) : ['', ...parts]
  if (!iv || !tag || !encrypted) throw new MetaTokenDecryptionError('Stored Meta token is malformed')
  let configuredKeys
  try {
    configuredKeys = encryptionKeys()
  } catch (error) {
    throw new MetaTokenDecryptionError(error.message)
  }
  const currentKeyId = keyId(configuredKeys[0])
  const keys = [...configuredKeys].sort((first, second) => Number(keyId(second) === storedKeyId) - Number(keyId(first) === storedKeyId))
  for (const key of keys) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'))
      decipher.setAuthTag(Buffer.from(tag, 'hex'))
      return {
        plaintext: Buffer.concat([decipher.update(Buffer.from(encrypted, 'hex')), decipher.final()]).toString('utf8'),
        keyId: keyId(key),
        needsReencryption: !versioned || keyId(key) !== currentKeyId,
      }
    } catch { /* Try the next configured rotation key. */ }
  }
  throw new MetaTokenDecryptionError('Unable to decrypt the stored Meta token with the configured encryption keys')
}

function decryptToken(value) {
  return decryptTokenWithMetadata(value).plaintext
}

module.exports = { currentEncryptionKeyId, decryptToken, decryptTokenWithMetadata, encryptToken, MetaTokenDecryptionError }
