const crypto = require('crypto')
const Project = require('../../models/Project.model')
const { serializeConnection } = require('./meta.controller')
const {
  MetaOAuthError,
  completeOAuthCallback,
  connectOAuthPage,
  createOAuthFlow,
  getOAuthFlow,
  oauthFrontendOrigin,
} = require('./meta.oauth')

function oauthErrorResponse(error, response, next) {
  if (error instanceof MetaOAuthError || (Number(error.status) >= 400 && Number(error.status) < 600)) {
    return response.status(error.status).json({ success: false, message: error.message, code: error.code })
  }
  return next(error)
}

async function startMetaOAuth(request, response, next) {
  try {
    const project = await Project.findOne({ _id: request.params.projectId, status: 'active' })
    if (!project) return response.status(404).json({ success: false, message: 'Project not found' })
    const flow = await createOAuthFlow({ projectId: project._id, adminId: request.admin.id })
    return response.json({ success: true, ...flow })
  } catch (error) { return oauthErrorResponse(error, response, next) }
}

function popupHtml(payload, nonce) {
  const safePayload = JSON.stringify({ type: 'meta-oauth-result', ...payload }).replace(/</g, '\\u003c')
  const targetOrigin = JSON.stringify(oauthFrontendOrigin()).replace(/</g, '\\u003c')
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Facebook connection</title></head><body style="font-family:system-ui;padding:32px;color:#1c1917"><h1 style="font-size:20px">Facebook connection</h1><p id="result">Finishing securely...</p><script nonce="${nonce}">const result=${safePayload};const targetOrigin=${targetOrigin};document.getElementById('result').textContent=result.status==='ready'?'Facebook login complete. Return to the CRM to select your Page.':result.message||'Facebook connection could not be completed.';if(window.opener&&targetOrigin)window.opener.postMessage(result,targetOrigin);setTimeout(()=>window.close(),800);</script></body></html>`
}

function popupSecurityHeaders(nonce) {
  return {
    'Cache-Control': 'no-store',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    'Content-Type': 'text/html; charset=utf-8',
    'Referrer-Policy': 'no-referrer',
  }
}

async function handleMetaOAuthCallback(request, response) {
  const nonce = crypto.randomBytes(18).toString('base64')
  response.set(popupSecurityHeaders(nonce))
  try {
    const flow = await completeOAuthCallback({
      state: request.query.state,
      code: request.query.code,
      deniedError: request.query.error || '',
    })
    return response.status(200).send(popupHtml({ status: 'ready', flowId: flow.id }, nonce))
  } catch (error) {
    console.error('Meta OAuth callback failed:', error.code || error.message)
    return response.status(200).send(popupHtml({ status: 'failed', flowId: error.flowId || '', message: error.message || 'Facebook connection failed' }, nonce))
  }
}

async function getMetaOAuthFlow(request, response, next) {
  try {
    const flow = await getOAuthFlow({ flowId: request.params.flowId, adminId: request.admin.id })
    return response.json({ success: true, flow })
  } catch (error) { return oauthErrorResponse(error, response, next) }
}

async function selectMetaOAuthPage(request, response, next) {
  try {
    const project = await Project.findOne({ _id: request.params.projectId, status: 'active' })
    if (!project) return response.status(404).json({ success: false, message: 'Project not found' })
    const flowId = String(request.body.flowId || '')
    const pageId = String(request.body.pageId || '')
    if (!flowId || !pageId) return response.status(400).json({ success: false, message: 'Facebook login attempt and Page selection are required' })
    const connection = await connectOAuthPage({ flowId, project, adminId: request.admin.id, pageId })
    const message = connection.leadAccessStatus === 'no_forms'
      ? 'Facebook Page connected, but lead access is not proven because Meta returned no forms. Grant Lead Access and send a test lead before going live.'
      : 'Facebook Page connected. All current and future Instant Forms will sync automatically.'
    return response.json({ success: true, message, connection: serializeConnection(connection) })
  } catch (error) { return oauthErrorResponse(error, response, next) }
}

module.exports = { getMetaOAuthFlow, handleMetaOAuthCallback, popupHtml, popupSecurityHeaders, selectMetaOAuthPage, startMetaOAuth }
