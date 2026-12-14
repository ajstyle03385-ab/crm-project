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

test('outdated app builds are refused; new builds get a grace period after a deploy', () => {
  const { isOutdatedVersion } = require('../src/config/appVersion')
  const latest = '/assets/index-New111.js'
  const startedAt = 1_000_000
  const soon = { latest, startedAt, now: startedAt + 5 * 60 * 1000 }
  const later = { latest, startedAt, now: startedAt + 60 * 60 * 1000 }
  assert.equal(isOutdatedVersion(undefined, soon), true, 'builds without the header are refused at once')
  assert.equal(isOutdatedVersion('/assets/index-Old000.js', soon), false, 'a recent build may finish its work')
  assert.equal(isOutdatedVersion('/assets/index-Old000.js', later), true)
  assert.equal(isOutdatedVersion(latest, later), false)
  assert.equal(isOutdatedVersion('dev', later), false)
  assert.equal(isOutdatedVersion(undefined, { ...later, latest: '' }), false, 'unknown deployed build blocks nobody')
})
