const test = require('node:test')
const assert = require('node:assert/strict')
const { weakLeadReasons } = require('../src/modules/leads/lead.quality')

test('weak leads are marked with plain reasons; good leads get none', () => {
  assert.deepEqual(weakLeadReasons({ utm_source: 'fb', 'Lead quality': 'Hot', fill_seconds: '95' }), [])
  assert.deepEqual(weakLeadReasons({ utm_source: 'an', 'Lead quality': 'Cold', fill_seconds: '12' }), [
    'Came from an Audience Network ad (apps and games)',
    'Cold: budget below the price or just exploring',
    'Whole form filled in 12 seconds',
  ])
  assert.deepEqual(weakLeadReasons({}), [])
  assert.deepEqual(weakLeadReasons(null), [])
})
