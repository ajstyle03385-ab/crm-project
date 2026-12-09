const test = require('node:test')
const assert = require('node:assert/strict')
const { buildLeadFilter } = require('../src/modules/leads/lead.query')

test('minUpdates filter keeps only leads with at least that many saved updates', () => {
  const filter = buildLeadFilter({ view: 'activity', minUpdates: '3' })
  assert.ok(filter.$and.some((clause) => clause['interactionHistory.2']?.$exists === true))
  assert.ok(!buildLeadFilter({ view: 'activity' }).$and.some((clause) => Object.keys(clause).some((key) => /^interactionHistory\.\d+$/.test(key) && key !== 'interactionHistory.0')))
})

test('invalid minUpdates values are rejected', () => {
  for (const value of ['0', '-2', 'abc', '500']) assert.throws(() => buildLeadFilter({ minUpdates: value }), /Invalid updates filter/)
})
