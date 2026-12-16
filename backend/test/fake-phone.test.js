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
