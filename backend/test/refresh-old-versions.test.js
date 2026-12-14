const test = require('node:test')
const assert = require('node:assert/strict')

test('refresh push goes only to assistants not on the latest build', async () => {
  const pushService = require('../src/modules/notifications/webPush.service')
  const appVersion = require('../src/config/appVersion')
  const User = require('../src/models/User.model')
  const sent = []
  const originals = { push: pushService.sendPushToUser, current: appVersion.currentAppVersion, find: User.find }
  let filterSeen
  pushService.sendPushToUser = async (id, payload) => { sent.push([String(id), payload.url]); return id === 'a1' ? [{ status: 'fulfilled', value: true }] : [] }
  appVersion.currentAppVersion = () => '/assets/index-New1.js'
  User.find = (filter) => { filterSeen = filter; return { select: () => ({ lean: async () => [{ _id: 'a1', name: 'Kashif' }, { _id: 'a2', name: 'Sana' }] }) } }
  try {
    delete require.cache[require.resolve('../src/modules/users/user.refresh')]
    const { refreshOldVersions } = require('../src/modules/users/user.refresh')
    let body
    await refreshOldVersions({}, { json(data) { body = data } }, (error) => { throw error })
    assert.deepEqual(filterSeen.appVersion, { $ne: '/assets/index-New1.js' })
    assert.deepEqual(sent, [['a1', '/assistant'], ['a2', '/assistant']])
    assert.deepEqual(body, { success: true, targeted: 2, reached: ['Kashif'], unreachable: ['Sana'] })
  } finally {
    pushService.sendPushToUser = originals.push
    appVersion.currentAppVersion = originals.current
    User.find = originals.find
  }
})
