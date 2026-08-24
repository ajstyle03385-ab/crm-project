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

function popupHtml(payload) {
  const safePayload = JSON.stringify({ type: 'meta-oauth-result', ...payload }).replace(/</g, '\\u003c')
  const targetOrigin = JSON.stringify(oauthFrontendOrigin()).replace(/</g, '\\u003c')
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Facebook connection</title></head><body style="font-family:system-ui;padding:32px;color:#1c1917"><h1 style="font-size:20px">Facebook connection</h1><p id="result">Finishing securely...</p><script>const result=${safePayload};const targetOrigin=${targetOrigin};document.getElementById('result').textContent=result.status==='ready'?'Facebook login complete. Return to the CRM to select your Page.':result.message||'Facebook connection could not be completed.';if(window.opener&&targetOrigin)window.opener.postMessage(result,targetOrigin);setTimeout(()=>window.close(),800);</script></body></html>`
}

async function handleMetaOAuthCallback(request, response) {
  response.set({ 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8' })
  try {
    const flow = await completeOAuthCallback({
      state: request.query.state,
      code: request.query.code,
      deniedError: request.query.error || '',
    })
    return response.status(200).send(popupHtml({ status: 'ready', flowId: flow.id }))
  } catch (error) {
    console.error('Meta OAuth callback failed:', error.code || error.message)
    return response.status(200).send(popupHtml({ status: 'failed', flowId: error.flowId || '', message: error.message || 'Facebook connection failed' }))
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
    return response.json({ success: true, message: 'Facebook Page connected. All current and future Instant Forms will sync automatically.', connection: serializeConnection(connection) })
  } catch (error) { return oauthErrorResponse(error, response, next) }
}

module.exports = { getMetaOAuthFlow, handleMetaOAuthCallback, selectMetaOAuthPage, startMetaOAuth }
