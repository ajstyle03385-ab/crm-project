import test from 'node:test'
import assert from 'node:assert/strict'
import { IDLE_TIMEOUT_MS, sessionExpired, startSession, touchSession, isIdle, checkRequestSession } from '../src/services/session.js'

test('idle timeout expires at 30 minutes, including a suspended tab', () => {
  assert.equal(sessionExpired(1000, 1000 + IDLE_TIMEOUT_MS - 1), false)
  assert.equal(sessionExpired(1000, 1000 + IDLE_TIMEOUT_MS), true)
  assert.equal(sessionExpired(1000, 1000 + 86400000), true)
})
test('activity cannot revive an expired session or send a stale write', () => {
  const values = new Map()
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
  globalThis.window = { dispatchEvent() {} }
  startSession('assistant')
  assert.equal(isIdle('assistant'), false)
  values.set('crm:lastActivity:assistant', '0')
  touchSession('assistant')
  assert.equal(isIdle('assistant'), true)
  assert.throws(() => checkRequestSession('/assistant/leads/123/task'), /Session expired/)
  assert.doesNotThrow(() => checkRequestSession('/assistant/logout'))
  assert.doesNotThrow(() => checkRequestSession('/assistant/login'))
  startSession('assistant')
  assert.equal(isIdle('assistant'), false)
})
