const test = require('node:test')
const assert = require('node:assert/strict')
const MetaConnection = require('../src/models/MetaConnection.model')
const MetaPageOwnership = require('../src/models/MetaPageOwnership.model')
const { saveValidatedMetaConnection } = require('../src/modules/integrations/meta.connection-service')
const { connectionHealth, projectRouteForDelivery } = require('../src/modules/integrations/meta.controller')

function validation() {
  return {
    pageId: '123456',
    pageName: 'Safe Page',
    formId: '',
    formName: '',
    metaAppId: 'app-1',
    tokenType: 'PAGE',
    permissions: ['leads_retrieval'],
    tokenExpiresAt: null,
    dataAccessExpiresAt: null,
    subscriptionStatus: 'active',
    leadAccessStatus: 'verified',
    checkedAt: new Date(),
  }
}

test('atomically rejects a Page already owned by another CRM project', async () => {
  const originals = {
    connectionFindOne: MetaConnection.findOne,
    ownershipFindOne: MetaPageOwnership.findOne,
    ownershipFindOneAndUpdate: MetaPageOwnership.findOneAndUpdate,
  }
  MetaConnection.findOne = async () => null
  MetaPageOwnership.findOneAndUpdate = async () => { const error = new Error('duplicate'); error.code = 11000; throw error }
  MetaPageOwnership.findOne = async () => ({ projectId: 'project-b' })
  try {
    await assert.rejects(
      saveValidatedMetaConnection({ project: { _id: 'project-a' }, pageAccessToken: 'token', validation: validation(), connectionMethod: 'oauth' }),
      (error) => error.code === 'META_PAGE_ROUTING_CONFLICT' && error.status === 409,
    )
  } finally {
    MetaConnection.findOne = originals.connectionFindOne
    MetaPageOwnership.findOne = originals.ownershipFindOne
    MetaPageOwnership.findOneAndUpdate = originals.ownershipFindOneAndUpdate
  }
})

test('never overwrites an exact Page/Form route belonging to another project', async () => {
  const originals = {
    encryptionKey: process.env.META_TOKEN_ENCRYPTION_KEY,
    connectionFindOne: MetaConnection.findOne,
    connectionFindOneAndUpdate: MetaConnection.findOneAndUpdate,
    ownershipFindOneAndUpdate: MetaPageOwnership.findOneAndUpdate,
  }
  let connectionFilter
  process.env.META_TOKEN_ENCRYPTION_KEY = 'a'.repeat(64)
  MetaConnection.findOne = async () => null
  MetaPageOwnership.findOneAndUpdate = async () => ({ projectId: 'project-a' })
  MetaConnection.findOneAndUpdate = async (filter) => { connectionFilter = filter; return { id: 'connection-a' } }
  try {
    await saveValidatedMetaConnection({ project: { _id: 'project-a' }, pageAccessToken: 'token', validation: validation(), connectionMethod: 'oauth' })
    assert.equal(connectionFilter.projectId, 'project-a')
    assert.equal(connectionFilter.pageId, '123456')
    assert.equal(connectionFilter.formId, '')
  } finally {
    if (originals.encryptionKey === undefined) delete process.env.META_TOKEN_ENCRYPTION_KEY
    else process.env.META_TOKEN_ENCRYPTION_KEY = originals.encryptionKey
    MetaConnection.findOne = originals.connectionFindOne
    MetaConnection.findOneAndUpdate = originals.connectionFindOneAndUpdate
    MetaPageOwnership.findOneAndUpdate = originals.ownershipFindOneAndUpdate
  }
})

test('releases only a newly inserted Page ownership when connection persistence fails', async () => {
  const originals = {
    encryptionKey: process.env.META_TOKEN_ENCRYPTION_KEY,
    connectionFindOne: MetaConnection.findOne,
    connectionFindOneAndUpdate: MetaConnection.findOneAndUpdate,
    ownershipDeleteOne: MetaPageOwnership.deleteOne,
    ownershipFindOneAndUpdate: MetaPageOwnership.findOneAndUpdate,
  }
  const persistenceError = new Error('connection write failed')
  let ownershipDeleteFilter
  let ownershipOptions
  process.env.META_TOKEN_ENCRYPTION_KEY = 'a'.repeat(64)
  MetaConnection.findOne = async () => null
  MetaPageOwnership.findOneAndUpdate = async (_filter, _update, options) => {
    ownershipOptions = options
    return {
      lastErrorObject: { updatedExisting: false, upserted: 'ownership-new' },
      value: { _id: 'ownership-new', pageId: '123456', projectId: 'project-a' },
    }
  }
  MetaConnection.findOneAndUpdate = async () => { throw persistenceError }
  MetaPageOwnership.deleteOne = async (filter) => { ownershipDeleteFilter = filter }
  try {
    await assert.rejects(
      saveValidatedMetaConnection({ project: { _id: 'project-a' }, pageAccessToken: 'token', validation: validation(), connectionMethod: 'oauth' }),
      (error) => error === persistenceError,
    )
    assert.equal(ownershipOptions.includeResultMetadata, true)
    assert.deepEqual(ownershipDeleteFilter, { _id: 'ownership-new', pageId: '123456', projectId: 'project-a' })
  } finally {
    if (originals.encryptionKey === undefined) delete process.env.META_TOKEN_ENCRYPTION_KEY
    else process.env.META_TOKEN_ENCRYPTION_KEY = originals.encryptionKey
    MetaConnection.findOne = originals.connectionFindOne
    MetaConnection.findOneAndUpdate = originals.connectionFindOneAndUpdate
    MetaPageOwnership.deleteOne = originals.ownershipDeleteOne
    MetaPageOwnership.findOneAndUpdate = originals.ownershipFindOneAndUpdate
  }
})

test('preserves pre-existing same-project Page ownership when connection persistence fails', async () => {
  const originals = {
    encryptionKey: process.env.META_TOKEN_ENCRYPTION_KEY,
    connectionFindOne: MetaConnection.findOne,
    connectionFindOneAndUpdate: MetaConnection.findOneAndUpdate,
    ownershipDeleteOne: MetaPageOwnership.deleteOne,
    ownershipFindOneAndUpdate: MetaPageOwnership.findOneAndUpdate,
  }
  let ownershipDeleted = false
  process.env.META_TOKEN_ENCRYPTION_KEY = 'a'.repeat(64)
  MetaConnection.findOne = async () => null
  MetaPageOwnership.findOneAndUpdate = async () => ({
    lastErrorObject: { updatedExisting: true },
    value: { _id: 'ownership-existing', pageId: '123456', projectId: 'project-a' },
  })
  MetaConnection.findOneAndUpdate = async () => { throw new Error('connection write failed') }
  MetaPageOwnership.deleteOne = async () => { ownershipDeleted = true }
  try {
    await assert.rejects(
      saveValidatedMetaConnection({ project: { _id: 'project-a' }, pageAccessToken: 'token', validation: validation(), connectionMethod: 'oauth' }),
      /connection write failed/,
    )
    assert.equal(ownershipDeleted, false)
  } finally {
    if (originals.encryptionKey === undefined) delete process.env.META_TOKEN_ENCRYPTION_KEY
    else process.env.META_TOKEN_ENCRYPTION_KEY = originals.encryptionKey
    MetaConnection.findOne = originals.connectionFindOne
    MetaConnection.findOneAndUpdate = originals.connectionFindOneAndUpdate
    MetaPageOwnership.deleteOne = originals.ownershipDeleteOne
    MetaPageOwnership.findOneAndUpdate = originals.ownershipFindOneAndUpdate
  }
})

test('delivery retries remain locked to the project captured at webhook receipt', () => {
  assert.deepEqual(
    projectRouteForDelivery({ projectId: 'original-project', pageId: '123456', routingStatus: 'bound' }),
    { projectId: 'original-project', pageId: '123456', status: 'active' },
  )
  assert.throws(
    () => projectRouteForDelivery({ projectId: null, pageId: '123456', routingStatus: 'unassigned' }),
    (error) => error.code === 'META_ROUTE_UNASSIGNED' && error.nonRetryable === true,
  )
})

test('a record-level lead failure does not falsely mark Facebook auth as broken', () => {
  const connection = {
    status: 'active',
    subscriptionStatus: 'active',
    leadAccessStatus: 'verified',
    lastCheckedAt: new Date(),
    lastError: '',
    lastDeliveryError: 'Lead did not contain a contact method',
  }
  assert.equal(connectionHealth(connection), 'connected')
  assert.equal(connectionHealth({ ...connection, lastError: 'Meta timed out', lastErrorTransient: true }), 'needs_check')
})
