const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('crypto')
const { decryptToken, decryptTokenWithMetadata, encryptToken } = require('../src/modules/integrations/meta.crypto')

function restore(name, value) {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

test('encrypts Meta tokens with authenticated versioned ciphertext', () => {
  const originalCurrent = process.env.META_TOKEN_ENCRYPTION_KEY
  const originalPrevious = process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS
  process.env.META_TOKEN_ENCRYPTION_KEY = 'a'.repeat(64)
  delete process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS
  try {
    const encrypted = encryptToken('private-page-token')
    assert.match(encrypted, /^v1\.[a-f0-9]{12}\./)
    assert.equal(encrypted.includes('private-page-token'), false)
    assert.equal(decryptToken(encrypted), 'private-page-token')
  } finally {
    restore('META_TOKEN_ENCRYPTION_KEY', originalCurrent)
    restore('META_TOKEN_ENCRYPTION_KEY_PREVIOUS', originalPrevious)
  }
})

test('decrypts existing tokens after a safe encryption-key rotation', () => {
  const originalCurrent = process.env.META_TOKEN_ENCRYPTION_KEY
  const originalPrevious = process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS
  const oldKey = 'b'.repeat(64)
  process.env.META_TOKEN_ENCRYPTION_KEY = oldKey
  delete process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS
  const encryptedWithOldKey = encryptToken('recoverable-page-token')
  process.env.META_TOKEN_ENCRYPTION_KEY = 'c'.repeat(64)
  process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS = oldKey
  try {
    assert.equal(decryptToken(encryptedWithOldKey), 'recoverable-page-token')
    assert.equal(decryptTokenWithMetadata(encryptedWithOldKey).needsReencryption, true)
  } finally {
    restore('META_TOKEN_ENCRYPTION_KEY', originalCurrent)
    restore('META_TOKEN_ENCRYPTION_KEY_PREVIOUS', originalPrevious)
  }
})

test('keeps pre-version legacy ciphertext decryptable', () => {
  const originalCurrent = process.env.META_TOKEN_ENCRYPTION_KEY
  const originalPrevious = process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS
  const keyHex = 'd'.repeat(64)
  process.env.META_TOKEN_ENCRYPTION_KEY = keyHex
  delete process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(keyHex, 'hex'), iv)
  const encrypted = Buffer.concat([cipher.update('legacy-page-token', 'utf8'), cipher.final()])
  const legacyValue = [iv.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted.toString('hex')].join('.')
  try {
    assert.equal(decryptToken(legacyValue), 'legacy-page-token')
  } finally {
    restore('META_TOKEN_ENCRYPTION_KEY', originalCurrent)
    restore('META_TOKEN_ENCRYPTION_KEY_PREVIOUS', originalPrevious)
  }
})

test('reports a typed error when a token rotation key is missing', () => {
  const originalCurrent = process.env.META_TOKEN_ENCRYPTION_KEY
  const originalPrevious = process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS
  process.env.META_TOKEN_ENCRYPTION_KEY = 'e'.repeat(64)
  delete process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS
  const encrypted = encryptToken('page-token-needing-old-key')
  process.env.META_TOKEN_ENCRYPTION_KEY = 'f'.repeat(64)
  try {
    assert.throws(
      () => decryptToken(encrypted),
      (error) => error.code === 'META_TOKEN_DECRYPT_FAILED' && error.name === 'MetaTokenDecryptionError',
    )
  } finally {
    restore('META_TOKEN_ENCRYPTION_KEY', originalCurrent)
    restore('META_TOKEN_ENCRYPTION_KEY_PREVIOUS', originalPrevious)
  }
})
