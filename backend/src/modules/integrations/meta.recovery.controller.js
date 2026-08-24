const mongoose = require('mongoose')
const MetaConnection = require('../../models/MetaConnection.model')
const MetaLeadDelivery = require('../../models/MetaLeadDelivery.model')
const MetaReconciliationJob = require('../../models/MetaReconciliationJob.model')
const Project = require('../../models/Project.model')
const { scheduleMetaDeliveryProcessing, triggerMetaDeliveryDrain } = require('./meta.controller')
const { activeJobKey, scheduleMetaReconciliation } = require('./meta.reconciliation')

function routingConditions(connections) {
  return connections.map((connection) => connection.formId
    ? { pageId: connection.pageId, formId: connection.formId }
    : { pageId: connection.pageId })
}

function serializeDelivery(delivery) {
  return {
    id: delivery.id,
    metaLeadId: delivery.metaLeadId,
    pageId: delivery.pageId,
    formId: delivery.formId,
    source: delivery.source,
    status: delivery.status,
    attempts: delivery.attempts,
    replayCount: delivery.replayCount,
    nextRetryAt: delivery.nextRetryAt,
    lastErrorCode: delivery.lastErrorCode,
    lastError: delivery.lastError,
    createdAt: delivery.createdAt,
    updatedAt: delivery.updatedAt,
    completedAt: delivery.completedAt,
  }
}

function serializeReconciliation(job) {
  return {
    id: job.id,
    connectionId: String(job.connectionId),
    trigger: job.trigger,
    status: job.status,
    attempts: job.attempts,
    formsScanned: job.formsScanned,
    leadsFound: job.leadsFound,
    deliveriesQueued: job.deliveriesQueued,
    truncated: job.truncated,
    lastErrorCode: job.lastErrorCode,
    lastError: job.lastError,
    createdAt: job.createdAt,
    completedAt: job.completedAt,
  }
}

async function getMetaRecovery(request, response, next) {
  try {
    if (!mongoose.isValidObjectId(request.params.projectId)) return response.status(404).json({ success: false, message: 'Project not found' })
    const match = { projectId: new mongoose.Types.ObjectId(request.params.projectId) }
    const [statusRows, deliveries, reconciliations] = await Promise.all([
      MetaLeadDelivery.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      MetaLeadDelivery.find({ projectId: request.params.projectId, status: { $in: ['failed', 'retry'] } }).sort({ updatedAt: -1 }).limit(30),
      MetaReconciliationJob.find({ projectId: request.params.projectId }).sort({ createdAt: -1 }).limit(10),
    ])
    const counts = { pending: 0, processing: 0, retry: 0, completed: 0, failed: 0, discarded: 0 }
    for (const row of statusRows) if (Object.hasOwn(counts, row._id)) counts[row._id] = row.count
    return response.json({ success: true, counts, deliveries: deliveries.map(serializeDelivery), reconciliations: reconciliations.map(serializeReconciliation) })
  } catch (error) { return next(error) }
}

async function replayMetaDelivery(request, response, next) {
  try {
    if (!mongoose.isValidObjectId(request.params.projectId)) return response.status(404).json({ success: false, message: 'Project not found' })
    const activeProject = await Project.exists({ _id: request.params.projectId, status: 'active' })
    if (!activeProject) return response.status(409).json({ success: false, message: 'Reactivate this CRM project before replaying Meta leads.' })
    if (!mongoose.isValidObjectId(request.params.deliveryId)) return response.status(404).json({ success: false, message: 'Meta delivery not found' })
    const delivery = await MetaLeadDelivery.findById(request.params.deliveryId)
    if (!delivery) return response.status(404).json({ success: false, message: 'Meta delivery not found' })
    if (String(delivery.projectId || '') !== String(request.params.projectId)) return response.status(404).json({ success: false, message: 'Meta delivery does not belong to this CRM project' })
    const connection = await MetaConnection.findOne({
      projectId: request.params.projectId,
      pageId: delivery.pageId,
      status: 'active',
      $or: [{ formId: delivery.formId }, { formId: '' }],
    }).select('_id')
    if (!connection) return response.status(409).json({ success: false, message: 'Reconnect this Facebook Page to the same project before replaying the lead.' })
    if (delivery.status === 'completed') return response.status(409).json({ success: false, message: 'This Meta lead is already synced' })
    if (delivery.status === 'discarded') return response.status(409).json({ success: false, message: 'This Meta lead was permanently deleted and cannot be replayed.' })
    if (['pending', 'processing'].includes(delivery.status)) return response.status(409).json({ success: false, message: 'This Meta lead is already queued or processing' })
    const replayedAt = new Date()
    const queuedDelivery = await MetaLeadDelivery.findOneAndUpdate(
      {
        _id: delivery._id,
        projectId: request.params.projectId,
        status: { $in: ['failed', 'retry'] },
      },
      {
        $set: {
          status: 'retry',
          attempts: 0,
          nextRetryAt: replayedAt,
          lastErrorCode: '',
          lastError: 'Manual replay requested by an administrator',
          lastReplayAt: replayedAt,
          connectionId: connection._id,
          routingStatus: 'bound',
          routeBoundAt: delivery.routeBoundAt || replayedAt,
        },
        $inc: { replayCount: 1 },
      },
      { returnDocument: 'after' },
    )
    if (!queuedDelivery) {
      const currentDelivery = await MetaLeadDelivery.findById(delivery._id)
      if (!currentDelivery || String(currentDelivery.projectId || '') !== String(request.params.projectId)) {
        return response.status(404).json({ success: false, message: 'Meta delivery not found' })
      }
      if (currentDelivery.status === 'discarded') {
        return response.status(409).json({ success: false, message: 'This Meta lead was permanently deleted and cannot be replayed.' })
      }
      return response.status(409).json({ success: false, message: 'This Meta lead changed while replay was being queued. Refresh recovery status and try again.' })
    }
    response.status(202).json({ success: true, message: 'Meta lead queued for safe replay', delivery: serializeDelivery(queuedDelivery) })
    scheduleMetaDeliveryProcessing(1, [{ connectionId: connection._id, pageId: queuedDelivery.pageId, formId: queuedDelivery.formId }])
    return response
  } catch (error) { return next(error) }
}

async function startMetaReconciliation(request, response, next) {
  try {
    if (!mongoose.isValidObjectId(request.params.projectId)) return response.status(404).json({ success: false, message: 'Project not found' })
    if (!mongoose.isValidObjectId(request.params.connectionId)) return response.status(404).json({ success: false, message: 'Meta connection not found' })
    const activeProject = await Project.exists({ _id: request.params.projectId, status: 'active' })
    if (!activeProject) return response.status(409).json({ success: false, message: 'Reactivate this CRM project before starting Meta recovery.' })
    const connection = await MetaConnection.findOne({ _id: request.params.connectionId, projectId: request.params.projectId, status: 'active' })
    if (!connection) return response.status(404).json({ success: false, message: 'Active Meta connection not found' })
    let job = await MetaReconciliationJob.findOne({ connectionId: connection._id, status: { $in: ['queued', 'processing', 'retry'] } }).sort({ createdAt: -1 })
    if (!job) {
      try {
        job = await MetaReconciliationJob.create({ projectId: connection.projectId, connectionId: connection._id, trigger: 'manual', activeKey: activeJobKey(connection._id) })
      } catch (error) {
        if (error.code !== 11000) throw error
        job = await MetaReconciliationJob.findOne({ connectionId: connection._id, status: { $in: ['queued', 'processing', 'retry'] } }).sort({ createdAt: -1 })
      }
    }
    const intervalHours = Number(process.env.META_AUTO_RECONCILE_INTERVAL_HOURS ?? 6)
    if (intervalHours > 0) await MetaConnection.updateOne({ _id: connection._id }, { $set: { nextReconciliationAt: new Date(Date.now() + Math.min(Math.max(intervalHours, 1), 168) * 60 * 60 * 1000) } })
    response.status(202).json({ success: true, message: 'Missed-lead recovery queued. New records will remain duplicate-safe.', reconciliation: serializeReconciliation(job) })
    scheduleMetaReconciliation(job.id, triggerMetaDeliveryDrain)
    return response
  } catch (error) { return next(error) }
}

module.exports = { getMetaRecovery, replayMetaDelivery, routingConditions, startMetaReconciliation }
