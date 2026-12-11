const test = require('node:test')
const assert = require('node:assert/strict')
const { buildLeadFilter, localDayKey } = require('../src/modules/leads/lead.query')

const now = new Date('2026-12-10T20:30:00Z') // 11 Dec 01:30 in Karachi
const find = (filter, predicate) => filter.$and.find(predicate)

test('localDayKey uses the CRM timezone', () => {
  assert.equal(localDayKey(now, 'Asia/Karachi'), '2026-12-11')
  assert.equal(localDayKey(now, 'UTC'), '2026-12-10')
})

test('overdue follow-ups are the ones whose time has passed', () => {
  const filter = buildLeadFilter({ view: 'followUps', due: 'overdue', timezone: 'Asia/Karachi' }, now)
  assert.equal(+find(filter, (clause) => clause.followUpAt?.$lt).followUpAt.$lt, +now)
})

test('today and upcoming match calendar days in the CRM timezone', () => {
  const today = buildLeadFilter({ view: 'followUps', due: 'today', timezone: 'Asia/Karachi' }, now)
  assert.match(JSON.stringify(today), /"2026-12-11"/)
  const upcoming = buildLeadFilter({ view: 'followUps', due: 'upcoming', timezone: 'Asia/Karachi' }, now)
  assert.match(JSON.stringify(upcoming), /"\$gte":\[\{"\$dateToString".*"2026-12-12"/)
  assert.doesNotMatch(JSON.stringify(upcoming), /\$lte/)
})

test('unknown due values and bad stale values are rejected', () => {
  assert.throws(() => buildLeadFilter({ due: 'soon' }, now), /Invalid due filter/)
  for (const value of ['0', 'x', '999']) assert.throws(() => buildLeadFilter({ staleDays: value }, now), /Invalid stale filter/)
})

test('stale filter keeps open leads untouched for N days', () => {
  const filter = buildLeadFilter({ view: 'activity', staleDays: '7' }, now)
  const clause = find(filter, (item) => item.updatedAt?.$lt)
  assert.equal(+clause.updatedAt.$lt, +now - 7 * 86400000)
  assert.deepEqual(clause.status.$nin, ['New', 'Closed', 'Sale Closed', 'Lost'])
})
