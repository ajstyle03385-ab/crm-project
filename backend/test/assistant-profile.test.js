const test = require('node:test')
const assert = require('node:assert/strict')
const User = require('../src/models/User.model')
const { updateAssistant } = require('../src/modules/users/user.controller')

async function run(t, body, { taken = false, duplicate = false, missing = false } = {}) {
  let mutation
  t.mock.method(User, 'exists', async (filter) => {
    assert.equal(filter._id.$ne, 'assistant-id')
    return taken
  })
  t.mock.method(User, 'findOneAndUpdate', async (filter, update, options) => {
    assert.deepEqual(filter, { _id: 'assistant-id', role: 'agent' })
    assert.equal(options.runValidators, true)
    mutation = update
    if (duplicate) throw Object.assign(new Error('duplicate'), { code: 11000 })
    return missing ? null : { id: 'assistant-id', ...update.$set }
  })
  const response = { code: 200, status(code) { this.code = code; return this }, json(body) { this.body = body; return this } }
  await updateAssistant({ params: { id: 'assistant-id' }, body }, response, (error) => { throw error })
  return { response, mutation }
}

test('assistant full name and normalized login username are saved together', async (t) => {
  const { response, mutation } = await run(t, { name: ' Ali Khan ', username: ' Ali.Khan ' })
  assert.equal(response.code, 200)
  assert.deepEqual(mutation.$set, { name: 'Ali Khan', username: 'ali.khan' })
  assert.equal(mutation.$set.passwordHash, undefined)
})

for (const [name, body, options, code] of [
  ['invalid username', { username: 'x@' }, {}, 400],
  ['empty username', { username: '' }, {}, 400],
  ['empty full name', { name: ' ' }, {}, 400],
  ['duplicate username', { username: 'ali' }, { taken: true }, 409],
  ['duplicate username race', { username: 'ali' }, { duplicate: true }, 409],
  ['missing assistant', { username: 'ali' }, { missing: true }, 404],
]) test(name, async (t) => {
  const { response } = await run(t, body, options)
  assert.equal(response.code, code)
})
