const test = require('node:test')
const assert = require('node:assert/strict')
const User = require('../src/models/User.model')

test('server records which app build a request came from', () => {
  const writes = []
  const original = User.updateOne
  User.updateOne = (filter, update) => { writes.push([String(filter._id), update.$set.appVersion]); return Promise.resolve() }
  try {
    const { recordAppVersion } = require('../src/config/appVersion')
    recordAppVersion('u1', '/assets/index-AbC123.js')
    recordAppVersion('u1', '/assets/index-AbC123.js')
    recordAppVersion('u2', undefined)
    recordAppVersion('u3', '<script>bad</script>')
    assert.deepEqual(writes, [['u1', '/assets/index-AbC123.js'], ['u2', 'old'], ['u3', 'old']])
  } finally {
    User.updateOne = original
  }
})
