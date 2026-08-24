const test = require('node:test')
const assert = require('node:assert/strict')
const { fetchMetaLeadWithSnapshot } = require('../src/modules/integrations/meta.controller')

function restore(name, value) {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

test('durably encrypts fetched Meta lead fields and can recover from that snapshot', async () => {
  const originalKey = process.env.META_TOKEN_ENCRYPTION_KEY
  const originalPrevious = process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS
  process.env.META_TOKEN_ENCRYPTION_KEY = 'a'.repeat(64)
  delete process.env.META_TOKEN_ENCRYPTION_KEY_PREVIOUS
  const delivery = { metaLeadId: 'lead-1', encryptedLeadSnapshot: '', saves: 0, async save() { this.saves += 1 } }
  const metaLead = { id: 'lead-1', created_time: '2026-08-24T10:00:00+0000', field_data: [{ name: 'email', values: ['person@example.com'] }] }
  try {
    const fetched = await fetchMetaLeadWithSnapshot(delivery, 'page-token', async () => metaLead)
    assert.deepEqual(fetched, metaLead)
    assert.equal(delivery.saves, 1)
    assert.equal(delivery.encryptedLeadSnapshot.includes('person@example.com'), false)

    const recovered = await fetchMetaLeadWithSnapshot(delivery, 'page-token', async () => { throw new Error('Meta temporarily unavailable') })
    assert.deepEqual(recovered, metaLead)
  } finally {
    restore('META_TOKEN_ENCRYPTION_KEY', originalKey)
    restore('META_TOKEN_ENCRYPTION_KEY_PREVIOUS', originalPrevious)
  }
})
