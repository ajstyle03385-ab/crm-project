const MetaConnection = require('../../models/MetaConnection.model')
const MetaPageOwnership = require('../../models/MetaPageOwnership.model')
const { encryptToken } = require('./meta.crypto')

function routingConflictError() {
  const error = new Error('This Facebook Page routing is already assigned to another CRM project.')
  error.status = 409
  error.code = 'META_PAGE_ROUTING_CONFLICT'
  return error
}

async function findRoutingConflict(projectId, pageId) {
  return MetaConnection.findOne({
    pageId,
    projectId: { $ne: projectId },
  })
}

async function saveValidatedMetaConnection({ project, pageAccessToken, validation, connectionMethod }) {
  const conflict = await findRoutingConflict(project._id, validation.pageId)
  if (conflict) throw routingConflictError()

  let newOwnershipId = null
  try {
    const ownershipResult = await MetaPageOwnership.findOneAndUpdate(
      { pageId: validation.pageId, projectId: project._id },
      { $setOnInsert: { pageId: validation.pageId, projectId: project._id, firstConnectedAt: new Date() } },
      { upsert: true, returnDocument: 'after', runValidators: true, includeResultMetadata: true },
    )
    if (ownershipResult?.lastErrorObject?.updatedExisting === false || ownershipResult?.lastErrorObject?.upserted) {
      newOwnershipId = ownershipResult.value?._id || ownershipResult.lastErrorObject.upserted
    }
  } catch (error) {
    if (error.code !== 11000) throw error
    const ownership = await MetaPageOwnership.findOne({ pageId: validation.pageId })
    if (!ownership || String(ownership.projectId) !== String(project._id)) throw routingConflictError()
  }

  try {
    return await MetaConnection.findOneAndUpdate(
      { pageId: validation.pageId, formId: validation.formId, projectId: project._id },
      {
        projectId: project._id,
        pageId: validation.pageId,
        pageName: validation.pageName,
        formId: validation.formId,
        formName: validation.formName || '',
        encryptedAccessToken: encryptToken(pageAccessToken),
        connectionMethod,
        metaAppId: validation.metaAppId,
        tokenType: validation.tokenType,
        permissions: validation.permissions,
        tokenExpiresAt: validation.tokenExpiresAt,
        dataAccessExpiresAt: validation.dataAccessExpiresAt,
        subscriptionStatus: validation.subscriptionStatus,
        leadAccessStatus: validation.leadAccessStatus,
        status: 'active',
        lastCheckedAt: validation.checkedAt,
        lastError: '',
        lastErrorTransient: false,
        lastDeliveryError: '',
        lastDeliveryErrorAt: null,
      },
      { upsert: true, new: true, runValidators: true },
    )
  } catch (error) {
    if (newOwnershipId) {
      await MetaPageOwnership.deleteOne({
        _id: newOwnershipId,
        pageId: validation.pageId,
        projectId: project._id,
      }).catch((cleanupError) => console.error('Unable to release a failed Meta Page ownership claim:', cleanupError.message))
    }
    if (error.code === 11000) throw routingConflictError()
    throw error
  }
}

async function releaseMetaPageOwnershipIfUnused({ pageId, projectId }) {
  const remaining = await MetaConnection.exists({ pageId, projectId })
  if (!remaining) await MetaPageOwnership.deleteOne({ pageId, projectId })
}

module.exports = { releaseMetaPageOwnershipIfUnused, saveValidatedMetaConnection }
