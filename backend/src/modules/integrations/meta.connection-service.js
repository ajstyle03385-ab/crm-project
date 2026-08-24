const MetaConnection = require('../../models/MetaConnection.model')
const { encryptToken } = require('./meta.crypto')

async function findRoutingConflict(projectId, pageId, formId) {
  const routingScope = formId
    ? { $or: [{ formId }, { formId: '' }] }
    : {}
  return MetaConnection.findOne({
    pageId,
    projectId: { $ne: projectId },
    ...routingScope,
  })
}

async function saveValidatedMetaConnection({ project, pageAccessToken, validation, connectionMethod }) {
  const conflict = await findRoutingConflict(project._id, validation.pageId, validation.formId)
  if (conflict) {
    const error = new Error('This Facebook Page routing is already assigned to another CRM project.')
    error.status = 409
    error.code = 'META_PAGE_ROUTING_CONFLICT'
    throw error
  }

  return MetaConnection.findOneAndUpdate(
    { pageId: validation.pageId, formId: validation.formId },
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
      status: 'active',
      lastCheckedAt: validation.checkedAt,
      lastError: '',
    },
    { upsert: true, new: true, runValidators: true },
  )
}

module.exports = { saveValidatedMetaConnection }
