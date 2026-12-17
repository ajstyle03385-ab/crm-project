const test = require('node:test')
const assert = require('node:assert/strict')
const { isFakePhone } = require('../src/modules/leads/lead.phone')

test('typed-in junk phone numbers are recognised; real ones pass', () => {
  for (const fake of ['+00000000', '00000000000', '03000000000', '0300-0000000', '03111111111', '1234567890', '+0300 1234567', '0000123']) {
    assert.equal(isFakePhone(fake), true, fake)
  }
  for (const real of ['03001234567', '+92 300 1234567', '0614512345', '+447700900123', '0321-7654321']) {
    assert.equal(isFakePhone(real), false, real)
  }
})

test('mobile numbers with a prefix no network uses are refused', () => {
  assert.equal(isFakePhone('03891234567'), true)
  assert.equal(isFakePhone('+92 389 1234567'), true)
  assert.equal(isFakePhone('03551234567'), false)
  assert.equal(isFakePhone('03451234567'), false)
  assert.equal(isFakePhone('+903363964565'), true)
  assert.equal(isFakePhone('+393381234567'), false)
})

test('names lose emoji; junk names are recognised', () => {
  const { cleanPersonName, isJunkName } = require('../src/modules/leads/lead.name')
  assert.equal(cleanPersonName('Ali Raza 😎🔥'), 'Ali Raza')
  assert.equal(cleanPersonName('👑 Hanian 👑'), 'Hanian')
  assert.equal(cleanPersonName('یوسف ❤️'), 'یوسف')
  assert.equal(cleanPersonName('😀😀'), '')
  for (const junk of ['😀😀', 'test', 'Abc', 'a', 'xx', 'aaaa', '12345', 'Name']) assert.equal(isJunkName(junk), true, junk)
  for (const real of ['Ali', 'Muhammad Usman', 'یوسف', "O'Brien", 'Hanian']) assert.equal(isJunkName(real), false, real)
})

test('every way of writing one mobile is matched as the same lead', () => {
  const { phoneVariants } = require('../src/modules/leads/lead.controller')
  const variants = phoneVariants('+92 300 1234567')
  for (const value of ['03001234567', '+923001234567', '923001234567', '0300 1234567']) assert.ok(variants.includes(value), value)
  assert.deepEqual(phoneVariants(''), [])
})
