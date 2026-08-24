const test = require('node:test')
const assert = require('node:assert/strict')
const Lead = require('../src/models/Lead.model')
const MetaLeadDelivery = require('../src/models/MetaLeadDelivery.model')
const { permanentlyDeleteLead } = require('../src/modules/leads/lead.controller')

test('permanent Meta lead deletion purges its encrypted recovery snapshot and leaves a tombstone', async () => {
  const originalFindOne = Lead.findOne
  const originalDeleteOne = Lead.deleteOne
  const originalDeliveryFindOneAndUpdate = MetaLeadDelivery.findOneAndUpdate
  let deliveryUpdate
  let deliveryFilter
  Lead.findOne = async () => ({ _id: 'crm-lead-1', metaLeadId: 'meta-lead-1' })
  Lead.deleteOne = async () => ({ deletedCount: 1 })
  MetaLeadDelivery.findOneAndUpdate = async (filter, update) => {
    deliveryFilter = filter
    deliveryUpdate = update
    return { status: 'discarded' }
  }
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this },
    json(payload) { this.payload = payload; return this },
  }
  try {
    await permanentlyDeleteLead({ params: { id: 'crm-lead-1' } }, response, (error) => { throw error })
    assert.equal(response.statusCode, 200)
    assert.deepEqual(deliveryFilter, { metaLeadId: 'meta-lead-1', status: { $ne: 'processing' } })
    assert.equal(deliveryUpdate.$set.status, 'discarded')
    assert.equal(deliveryUpdate.$set.lastErrorCode, 'CRM_LEAD_PERMANENTLY_DELETED')
    assert.equal(deliveryUpdate.$unset.encryptedLeadSnapshot, 1)
  } finally {
    Lead.findOne = originalFindOne
    Lead.deleteOne = originalDeleteOne
    MetaLeadDelivery.findOneAndUpdate = originalDeliveryFindOneAndUpdate
  }
})

test('permanent deletion returns 409 and keeps the lead when its Meta delivery is processing', async () => {
  const originalFindOne = Lead.findOne
  const originalDeleteOne = Lead.deleteOne
  const originalDeliveryFindOneAndUpdate = MetaLeadDelivery.findOneAndUpdate
  const originalDeliveryExists = MetaLeadDelivery.exists
  let leadDeleteCalls = 0
  Lead.findOne = async () => ({ _id: 'crm-lead-1', metaLeadId: 'meta-lead-1' })
  Lead.deleteOne = async () => { leadDeleteCalls += 1; return { deletedCount: 1 } }
  MetaLeadDelivery.findOneAndUpdate = async () => null
  MetaLeadDelivery.exists = async () => ({ _id: 'delivery-1' })
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this },
    json(payload) { this.payload = payload; return this },
  }
  try {
    await permanentlyDeleteLead({ params: { id: 'crm-lead-1' } }, response, (error) => { throw error })
    assert.equal(response.statusCode, 409)
    assert.match(response.payload.message, /currently processing/i)
    assert.equal(leadDeleteCalls, 0)
  } finally {
    Lead.findOne = originalFindOne
    Lead.deleteOne = originalDeleteOne
    MetaLeadDelivery.findOneAndUpdate = originalDeliveryFindOneAndUpdate
    MetaLeadDelivery.exists = originalDeliveryExists
  }
})
