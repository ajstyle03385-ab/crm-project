const mongoose = require('mongoose')
const Lead = require('../models/Lead.model')
const MetaConnection = require('../models/MetaConnection.model')
const MetaLeadDelivery = require('../models/MetaLeadDelivery.model')
const MetaPageOwnership = require('../models/MetaPageOwnership.model')
const MetaReconciliationJob = require('../models/MetaReconciliationJob.model')
const { currentEncryptionKeyId, decryptTokenWithMetadata, encryptToken } = require('../modules/integrations/meta.crypto')

async function backfillMetaPageOwnership() {
  const pages = await MetaConnection.aggregate([
    { $group: { _id: '$pageId', projectIds: { $addToSet: '$projectId' }, firstConnectedAt: { $min: '$createdAt' } } },
  ])
  const unambiguous = pages.filter((page) => page._id && page.projectIds.length === 1)
  if (unambiguous.length) {
    const existingOwnerships = await MetaPageOwnership.find({ pageId: { $in: unambiguous.map((page) => page._id) } }).lean()
    const ownershipByPage = new Map(existingOwnerships.map((ownership) => [ownership.pageId, ownership]))
    const safePages = []
    const stalePages = []
    for (const page of unambiguous) {
      const existing = ownershipByPage.get(page._id)
      if (existing && String(existing.projectId) !== String(page.projectIds[0])) stalePages.push(page)
      else safePages.push(page)
    }
    if (safePages.length) await MetaPageOwnership.bulkWrite(safePages.map((page) => ({
      updateOne: {
        filter: { pageId: page._id, projectId: page.projectIds[0] },
        update: { $setOnInsert: { pageId: page._id, projectId: page.projectIds[0], firstConnectedAt: page.firstConnectedAt || new Date() } },
        upsert: true,
      },
    })), { ordered: false })
    if (stalePages.length) {
      await MetaConnection.updateMany(
        { pageId: { $in: stalePages.map((page) => page._id) } },
        { $set: { status: 'error', lastErrorTransient: false, lastError: 'This Page ownership conflicts with its current project route. Delete the obsolete project or correct the route before reconnecting.' } },
      )
      console.error(`Meta routing safety: ${stalePages.length} stale Page ownership route(s) were disabled.`)
    }
  }
  const conflicts = pages.filter((page) => page.projectIds.length > 1)
  if (conflicts.length) {
    await MetaConnection.updateMany(
      { pageId: { $in: conflicts.map((page) => page._id) } },
      { $set: { status: 'error', lastErrorTransient: false, lastError: 'This Page has conflicting project routes. Disconnect every mapping and reconnect it to exactly one project.' } },
    )
    console.error(`Meta routing safety: ${conflicts.length} conflicting Page(s) were disabled until an administrator reconnects one project route.`)
  }
}

function routeKey(pageId, formId = '') {
  return `${String(pageId)}:${String(formId || '')}`
}

async function backfillLegacyMetaDeliveryRoutes() {
  const legacyErrorCode = 'META_LEGACY_ROUTE_UNVERIFIED'
  const deliveries = await MetaLeadDelivery.find({ status: { $ne: 'discarded' }, lastErrorCode: { $ne: legacyErrorCode }, $or: [{ projectId: null }, { projectId: { $exists: false } }] })
    .select('_id pageId formId leadId')
    .limit(5000)
    .lean()
  if (!deliveries.length) return
  const pageIds = [...new Set(deliveries.map((delivery) => delivery.pageId))]
  const leadIds = deliveries.map((delivery) => delivery.leadId).filter(Boolean)
  const [connections, leads] = await Promise.all([
    MetaConnection.find({ pageId: { $in: pageIds } }).select('_id projectId pageId formId').lean(),
    Lead.find({ _id: { $in: leadIds } }).select('_id projectId').lean(),
  ])
  const leadProjects = new Map(leads.map((lead) => [String(lead._id), lead.projectId]))
  const routes = new Map()
  for (const connection of connections) {
    const key = routeKey(connection.pageId, connection.formId)
    const existing = routes.get(key) || []
    existing.push(connection)
    routes.set(key, existing)
  }
  const operations = []
  for (const delivery of deliveries) {
    const candidates = [
      ...(routes.get(routeKey(delivery.pageId, delivery.formId)) || []),
      ...(routes.get(routeKey(delivery.pageId)) || []),
    ]
    const leadProjectId = delivery.leadId ? leadProjects.get(String(delivery.leadId)) : null
    const eligible = leadProjectId
      ? candidates.filter((connection) => String(connection.projectId) === String(leadProjectId))
      : []
    const projectIds = new Set(eligible.map((connection) => String(connection.projectId)))
    if (projectIds.size !== 1 || !eligible.length) continue
    const route = eligible[0]
    operations.push({
      updateOne: {
        filter: { _id: delivery._id, $or: [{ projectId: null }, { projectId: { $exists: false } }] },
        update: { $set: { projectId: route.projectId, connectionId: route._id, routingStatus: 'bound', routeBoundAt: new Date() } },
      },
    })
  }
  if (operations.length) await MetaLeadDelivery.bulkWrite(operations, { ordered: false })
  const resolvedIds = new Set(operations.map((operation) => String(operation.updateOne.filter._id)))
  const unresolvedIds = deliveries.filter((delivery) => !resolvedIds.has(String(delivery._id))).map((delivery) => delivery._id)
  if (unresolvedIds.length) {
    await MetaLeadDelivery.updateMany(
      { _id: { $in: unresolvedIds }, $or: [{ projectId: null }, { projectId: { $exists: false } }] },
      { $set: { routingStatus: 'quarantined', lastErrorCode: legacyErrorCode, lastError: 'Legacy delivery ownership could not be proven. Project-scoped recovery can safely bind it.' } },
    )
    console.warn(`Meta routing safety: ${unresolvedIds.length} legacy delivery record(s) remain quarantined until project recovery binds them.`)
  }
}

async function migrateMetaEncryption() {
  if (!process.env.META_TOKEN_ENCRYPTION_KEY) return
  const currentPrefix = new RegExp(`^v1\\.${currentEncryptionKeyId()}\\.`)
  const connections = await MetaConnection.find({ encryptedAccessToken: { $not: currentPrefix } }).select('+encryptedAccessToken')
  let reencryptedConnections = 0
  let decryptionFailures = 0
  for (const connection of connections) {
    try {
      const token = decryptTokenWithMetadata(connection.encryptedAccessToken)
      if (!token.needsReencryption) continue
      connection.encryptedAccessToken = encryptToken(token.plaintext)
      await connection.save()
      reencryptedConnections += 1
    } catch (error) {
      decryptionFailures += 1
      await MetaConnection.updateOne(
        { _id: connection._id },
        { $set: { status: 'error', lastErrorTransient: false, lastError: `Stored Meta token cannot be decrypted: ${String(error.message || error).slice(0, 800)}` } },
      )
    }
  }

  if (decryptionFailures) console.error(`Meta encryption migration: ${decryptionFailures} record(s) could not be decrypted. Keep the previous key configured or reconnect affected Pages.`)
  if (reencryptedConnections) console.log(`Meta encryption migration: ${reencryptedConnections} Page token(s) moved to the current key.`)

  const backgroundMigration = setImmediate(async () => {
    let reencryptedSnapshots = 0
    let snapshotFailures = 0
    try {
      await MetaLeadDelivery.updateMany(
        { status: { $in: ['completed', 'discarded'] }, encryptedLeadSnapshot: { $exists: true } },
        { $unset: { encryptedLeadSnapshot: 1 } },
      )
      const snapshotCursor = MetaLeadDelivery.find({ status: { $in: ['pending', 'processing', 'retry', 'failed'] }, encryptedLeadSnapshot: { $exists: true, $nin: ['', null], $not: currentPrefix } }).select('+encryptedLeadSnapshot').cursor()
      for await (const delivery of snapshotCursor) {
        try {
          const snapshot = decryptTokenWithMetadata(delivery.encryptedLeadSnapshot)
          if (!snapshot.needsReencryption) continue
          await MetaLeadDelivery.updateOne({ _id: delivery._id }, { $set: { encryptedLeadSnapshot: encryptToken(snapshot.plaintext) } })
          reencryptedSnapshots += 1
        } catch {
          snapshotFailures += 1
        }
      }
      if (reencryptedSnapshots) console.log(`Meta encryption migration: ${reencryptedSnapshots} pending lead snapshot(s) moved to the current key in the background.`)
      if (snapshotFailures) console.error(`Meta encryption migration: ${snapshotFailures} pending snapshot(s) could not be decrypted. Keep the previous key configured until recovery is complete.`)
    } catch (error) {
      console.error('Meta background snapshot migration failed:', error.message)
    }
  })
  backgroundMigration.unref?.()
}

async function connectDatabase() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is missing from the backend .env file')
  }

  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 8000,
  })
  await Promise.all([MetaPageOwnership.init(), MetaReconciliationJob.init()])
  await backfillMetaPageOwnership()
  await backfillLegacyMetaDeliveryRoutes()
  await migrateMetaEncryption()
  console.log(`MongoDB connected: ${mongoose.connection.name}`)
}

module.exports = { connectDatabase }
