const test = require('node:test')
const assert = require('node:assert/strict')
const MetaConnection = require('../src/models/MetaConnection.model')
const MetaLeadDelivery = require('../src/models/MetaLeadDelivery.model')
const Project = require('../src/models/Project.model')
const { replayMetaDelivery, routingConditions } = require('../src/modules/integrations/meta.recovery.controller')
const { ensurePageLeadgenSubscription, scanFormLeadPages, upsertRecoveredDelivery } = require('../src/modules/integrations/meta.reconciliation')

test('builds project routing rules for Page-wide and form-specific connections', () => {
  assert.deepEqual(routingConditions([
    { pageId: '111111', formId: '' },
    { pageId: '222222', formId: '333333' },
  ]), [
    { pageId: '111111' },
    { pageId: '222222', formId: '333333' },
  ])
})

test('queues a missed Meta lead with reconciliation metadata', async () => {
  let insertUpdate
  const DeliveryModel = {
    async updateOne(_filter, update) {
      insertUpdate = update
      return { upsertedCount: 1 }
    },
  }
  const result = await upsertRecoveredDelivery({
    projectId: 'project-1',
    connectionId: 'connection-1',
    pageId: '111111',
    formId: '222222',
    metaLead: { id: 'lead-1', form_id: '222222', ad_id: 'ad-1', created_time: '2026-08-24T10:00:00+0000' },
  }, DeliveryModel)
  assert.equal(result.queued, true)
  assert.equal(insertUpdate.$setOnInsert.metaLeadId, 'lead-1')
  assert.equal(insertUpdate.$setOnInsert.projectId, 'project-1')
  assert.equal(insertUpdate.$setOnInsert.connectionId, 'connection-1')
  assert.equal(insertUpdate.$setOnInsert.routingStatus, 'bound')
  assert.equal(insertUpdate.$setOnInsert.webhookValue.reconciled, true)
  assert.equal(insertUpdate.$setOnInsert.source, 'reconciliation')
  assert.equal(insertUpdate.$setOnInsert.signatureVerified, false)
  assert.equal(insertUpdate.$setOnInsert.status, 'pending')
})

test('repairs and confirms a missing Page leadgen subscription', async () => {
  const originalAppId = process.env.META_APP_ID
  process.env.META_APP_ID = 'app-1'
  const calls = []
  const requestGraph = async (path, _token, options = {}) => {
    calls.push({ path, method: options.method || 'GET' })
    if (calls.length === 1) return { data: [] }
    if (calls.length === 2) return { success: true }
    return { data: [{ id: 'app-1', subscribed_fields: ['leadgen'] }] }
  }
  try {
    await ensurePageLeadgenSubscription({ pageId: '111111' }, 'page-token', requestGraph)
    assert.deepEqual(calls.map((call) => call.method), ['GET', 'POST', 'GET'])
  } finally {
    if (originalAppId === undefined) delete process.env.META_APP_ID
    else process.env.META_APP_ID = originalAppId
  }
})

test('reconciliation follows Meta cursors and returns a resumable checkpoint at its bound', async () => {
  const calls = []
  const queued = []
  const pages = [
    { data: [{ id: 'lead-1' }, { id: 'lead-2' }], paging: { next: 'next-page', cursors: { after: 'cursor-1' } } },
    { data: [{ id: 'lead-3' }], paging: { next: 'more', cursors: { after: 'cursor-2' } } },
  ]
  const result = await scanFormLeadPages({
    formId: 'form-1',
    accessToken: 'page-token',
    limit: 3,
    cutoff: 0,
    requestGraph: async (path) => { calls.push(path); return pages.shift() },
    onLead: async (lead) => { queued.push(lead.id); return { queued: true } },
  })
  assert.deepEqual(queued, ['lead-1', 'lead-2', 'lead-3'])
  assert.match(calls[1], /after=cursor-1/)
  assert.equal(result.nextAfter, 'cursor-2')
  assert.equal(result.truncated, true)
})

test('reconciliation stops paging once Meta records are older than the lookback', async () => {
  let calls = 0
  const cutoff = Date.parse('2026-08-20T00:00:00Z')
  const result = await scanFormLeadPages({
    formId: 'form-1',
    accessToken: 'page-token',
    limit: 100,
    cutoff,
    requestGraph: async () => {
      calls += 1
      return {
        data: [
          { id: 'recent', created_time: '2026-08-21T00:00:00Z' },
          { id: 'old', created_time: '2026-08-19T00:00:00Z' },
        ],
        paging: { next: 'should-not-follow', cursors: { after: 'cursor-old' } },
      }
    },
    onLead: async () => ({ queued: true }),
  })
  assert.equal(calls, 1)
  assert.equal(result.found, 1)
  assert.equal(result.reachedCutoff, true)
  assert.equal(result.nextAfter, '')
})

test('requeues a terminal failed delivery but leaves synced duplicates untouched', async () => {
  let calls = 0
  const failedDeliveryModel = {
    async updateOne() {
      calls += 1
      return calls === 1 ? { upsertedCount: 0 } : { modifiedCount: 1 }
    },
  }
  const failedResult = await upsertRecoveredDelivery({ pageId: '111111', formId: '222222', metaLead: { id: 'lead-2' } }, failedDeliveryModel)
  assert.equal(failedResult.queued, true)

  calls = 0
  const completedDeliveryModel = {
    async updateOne() {
      calls += 1
      return calls === 1 ? { upsertedCount: 0 } : { modifiedCount: 0 }
    },
  }
  const completedResult = await upsertRecoveredDelivery({ pageId: '111111', formId: '222222', metaLead: { id: 'lead-2' } }, completedDeliveryModel)
  assert.equal(completedResult.queued, false)
})

test('only an explicit manual recovery can bind a previously unrouted webhook', async () => {
  const calls = []
  const DeliveryModel = {
    async updateOne(filter, update) {
      calls.push({ filter, update })
      if (calls.length === 1) return { upsertedCount: 0 }
      return { modifiedCount: 1 }
    },
  }
  const result = await upsertRecoveredDelivery({
    projectId: 'project-1',
    connectionId: 'connection-1',
    pageId: '111111',
    formId: '222222',
    metaLead: { id: 'lead-unrouted' },
    allowRouteBinding: true,
  }, DeliveryModel)
  assert.equal(result.queued, true)
  assert.equal(calls.length, 3)
  assert.equal(calls[1].update.$set.projectId, 'project-1')
  assert.equal(calls[1].update.$set.routingStatus, 'bound')
  assert.equal(calls[2].filter.projectId, 'project-1')
})

test('manual replay cannot overwrite a delivery discarded by a concurrent permanent deletion', async () => {
  const projectId = '64b000000000000000000001'
  const deliveryId = '64b000000000000000000002'
  const connectionId = '64b000000000000000000003'
  const originalProjectExists = Project.exists
  const originalDeliveryFindById = MetaLeadDelivery.findById
  const originalDeliveryFindOneAndUpdate = MetaLeadDelivery.findOneAndUpdate
  const originalConnectionFindOne = MetaConnection.findOne
  let findCalls = 0
  let atomicFilter
  Project.exists = async () => true
  MetaLeadDelivery.findById = async () => {
    findCalls += 1
    return findCalls === 1
      ? { _id: deliveryId, projectId, pageId: 'page-1', formId: 'form-1', status: 'failed', routeBoundAt: null }
      : { _id: deliveryId, projectId, pageId: 'page-1', formId: 'form-1', status: 'discarded' }
  }
  MetaLeadDelivery.findOneAndUpdate = async (filter) => { atomicFilter = filter; return null }
  MetaConnection.findOne = () => ({ select: async () => ({ _id: connectionId }) })
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this },
    json(payload) { this.payload = payload; return this },
  }
  try {
    await replayMetaDelivery({ params: { projectId, deliveryId } }, response, (error) => { throw error })
    assert.equal(response.statusCode, 409)
    assert.match(response.payload.message, /permanently deleted/i)
    assert.deepEqual(atomicFilter.status, { $in: ['failed', 'retry'] })
  } finally {
    Project.exists = originalProjectExists
    MetaLeadDelivery.findById = originalDeliveryFindById
    MetaLeadDelivery.findOneAndUpdate = originalDeliveryFindOneAndUpdate
    MetaConnection.findOne = originalConnectionFindOne
  }
})
