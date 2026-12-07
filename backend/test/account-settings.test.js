const test = require('node:test')
const assert = require('node:assert/strict')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const User = require('../src/models/User.model')
const { updateAccount } = require('../src/modules/auth/auth.controller')

async function scenario(t, body, options = {}) {
  const admin = { _id: 'admin-id', id: 'admin-id', username: 'admin', passwordHash: await bcrypt.hash('current-password', 4), tokenVersion: 3, role: 'admin', accountSetupCompleted: true }
  let update
  t.mock.method(User, 'findOne', (query) => {
    assert.equal(query._id, 'admin-id')
    return { select: async () => admin }
  })
  t.mock.method(User, 'exists', async () => options.taken || false)
  t.mock.method(User, 'findOneAndUpdate', async (query, changes) => {
    assert.equal(query.tokenVersion, 3)
    assert.equal(query.passwordHash, admin.passwordHash)
    update = changes
    if (options.duplicate) throw Object.assign(new Error('duplicate'), { code: 11000 })
    if (options.concurrent) return null
    return { ...admin, ...changes.$set, tokenVersion: 4 }
  })
  const response = { statusCode: 200, status(code) { this.statusCode = code; return this }, json(data) { this.data = data; return this }, cookie(name, token, options) { this.session = { name, token, options } } }
  const previous = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'test-only-account-secret-long-enough'
  try {
    await updateAccount({ admin: { id: 'admin-id' }, body }, response, (error) => { throw error })
    if (response.session) response.payload = jwt.verify(response.session.token, process.env.JWT_SECRET)
  } finally {
    if (previous === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = previous
  }
  return { response, update, admin }
}

test('username-only change keeps password and renews session without exposing secrets', async (t) => {
  const { response, update } = await scenario(t, { username: ' New.Admin ', currentPassword: 'current-password' })
  assert.equal(response.statusCode, 200)
  assert.equal(response.data.user.username, 'new.admin')
  assert.equal(update.$set.passwordHash, undefined)
  assert.equal(update.$set.passwordResetTokenHash, '')
  assert.equal(response.payload.tokenVersion, 4)
  assert.equal(response.session.options.httpOnly, true)
  assert.equal(response.data.user.passwordHash, undefined)
})
test('password change hashes new password and invalidates reset links and old sessions', async (t) => {
  const { response, update } = await scenario(t, { username: 'admin', currentPassword: 'current-password', newPassword: 'replacement-password' })
  assert.equal(response.statusCode, 200)
  assert.equal(await bcrypt.compare('replacement-password', update.$set.passwordHash), true)
  assert.equal(await bcrypt.compare('current-password', update.$set.passwordHash), false)
  assert.equal(update.$inc.tokenVersion, 1)
  assert.equal(update.$set.passwordResetExpiresAt, null)
})
for (const [name, body, options, status] of [
  ['wrong current password', { username: 'newadmin', currentPassword: 'wrong' }, {}, 401],
  ['missing current password', { username: 'newadmin' }, {}, 400],
  ['invalid username', { username: 'x@', currentPassword: 'current-password' }, {}, 400],
  ['short password', { username: 'admin', currentPassword: 'current-password', newPassword: 'short' }, {}, 400],
  ['overlong multibyte password', { username: 'admin', currentPassword: 'current-password', newPassword: '\u{1F642}'.repeat(20) }, {}, 400],
  ['unchanged credentials', { username: 'admin', currentPassword: 'current-password' }, {}, 400],
  ['taken username', { username: 'newadmin', currentPassword: 'current-password' }, { taken: true }, 409],
  ['duplicate write race', { username: 'newadmin', currentPassword: 'current-password' }, { duplicate: true }, 409],
  ['concurrent credential change', { username: 'newadmin', currentPassword: 'current-password' }, { concurrent: true }, 409],
]) test(name, async (t) => {
  const { response } = await scenario(t, body, options)
  assert.equal(response.statusCode, status)
  assert.equal(response.session, undefined)
})

test('account endpoint rejects unauthenticated requests before changing credentials', async () => {
  const express = require('express')
  const app = express()
  app.use(express.json())
  app.use((request, _response, next) => { request.cookies = {}; next() })
  app.use('/auth', require('../src/modules/auth/auth.routes'))
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/auth/admin/account`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'attacker' }) })
    assert.equal(response.status, 401)
    assert.equal((await response.json()).message, 'Authentication required')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})


test('email-only change saves the new notification email', async (t) => {
  const { response, update } = await scenario(t, { username: 'admin', email: ' Developer@NawazGroupOfCompanies.com ', currentPassword: 'current-password' })
  assert.equal(response.statusCode, 200)
  assert.equal(update.$set.email, 'developer@nawazgroupofcompanies.com')
  assert.equal(update.$set.passwordHash, undefined)
  assert.equal(response.data.user.email, 'developer@nawazgroupofcompanies.com')
})
test('invalid email is rejected', async (t) => {
  const { response, update } = await scenario(t, { username: 'admin', email: 'not-an-email', currentPassword: 'current-password' })
  assert.equal(response.statusCode, 400)
  assert.equal(update, undefined)
})
