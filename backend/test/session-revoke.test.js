const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { addSseClient, revokeUserSessions } = require('../src/modules/notifications/notification.hub')

function fakeResponse() {
  const response = new EventEmitter()
  response.chunks = []
  response.ended = false
  response.writeHead = () => {}
  response.write = (chunk) => { response.chunks.push(chunk) }
  response.end = () => { response.ended = true; response.emit('close') }
  return response
}

test('changing a password signs out the old screens of that user only', () => {
  const oldTab = fakeResponse()
  const newTab = fakeResponse()
  const otherUser = fakeResponse()
  addSseClient({ role: 'assistant', userId: 'zargham', tokenVersion: 3, response: oldTab })
  addSseClient({ role: 'assistant', userId: 'zargham', tokenVersion: 4, response: newTab })
  addSseClient({ role: 'assistant', userId: 'ali', tokenVersion: 3, response: otherUser })

  assert.equal(revokeUserSessions('zargham', 4), 1)
  assert.equal(oldTab.ended, true)
  assert.match(oldTab.chunks.join(''), /event: session-revoked/)
  assert.equal(newTab.ended, false)
  assert.equal(otherUser.ended, false)

  // Deleted account: every screen of that user is closed.
  assert.equal(revokeUserSessions('zargham'), 1)
  assert.equal(newTab.ended, true)
  assert.equal(otherUser.ended, false)
  otherUser.end()
})
