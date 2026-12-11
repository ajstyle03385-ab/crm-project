import test from 'node:test'
import assert from 'node:assert/strict'
import { leadInitials, statusTone, timeAgo, whatsappLink } from '../src/modules/leads/leadDisplay.js'

test('whatsappLink turns local Pakistani numbers into international chat links', () => {
  assert.equal(whatsappLink('0300-1234567'), 'https://wa.me/923001234567')
  assert.equal(whatsappLink('+92 300 1234567'), 'https://wa.me/923001234567')
  assert.equal(whatsappLink('3001234567'), 'https://wa.me/923001234567')
  assert.equal(whatsappLink('0092 300 1234567'), 'https://wa.me/923001234567')
  assert.equal(whatsappLink('12345'), '')
  assert.equal(whatsappLink(''), '')
})

test('timeAgo reads naturally for past and future times', () => {
  const now = Date.parse('2026-12-10T12:00:00Z')
  assert.equal(timeAgo('2026-12-10T11:59:40Z', now), 'just now')
  assert.equal(timeAgo('2026-12-10T11:55:00Z', now), '5 mins ago')
  assert.equal(timeAgo('2026-12-10T11:00:00Z', now), '1 hour ago')
  assert.equal(timeAgo('2026-12-08T12:00:00Z', now), '2 days ago')
  assert.equal(timeAgo('2026-12-10T15:00:00Z', now), 'in 3 hours')
  assert.equal(timeAgo('', now), '')
})

test('status tones and initials', () => {
  assert.equal(statusTone('Sale Closed'), 'emerald')
  assert.equal(statusTone('Unknown'), 'stone')
  assert.equal(leadInitials('ali raza khan'), 'AR')
})
