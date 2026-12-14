import { checkRequestSession, handleUnauthorized } from './session'
import { currentScript } from '../utils/versionReload'

// Tells the server which app build this tab runs (shown to admins on the Team page).
let appVersion
const appVersionHeader = () => (appVersion ||= currentScript() || 'dev')
const API_URL = import.meta.env.VITE_API_URL?.replace(/\/$/, '') || (/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) ? `${window.location.protocol}//${window.location.hostname}:5000/api` : `${window.location.origin}/api`)

// The server refuses an outdated build; load the new one (at most once a minute,
// so a stale cache can never cause a reload loop).
function showUpdateBanner() {
  if (document.getElementById('crm-update-banner')) return
  const banner = document.createElement('div')
  banner.id = 'crm-update-banner'
  banner.setAttribute('role', 'alert')
  banner.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:99999;display:flex;gap:12px;align-items:center;max-width:calc(100% - 24px);padding:12px 16px;border-radius:12px;background:#b42318;color:#fff;font:600 14px/1.4 system-ui,sans-serif;box-shadow:0 10px 30px rgb(0 0 0 / 25%)'
  banner.textContent = '🔄 Please refresh to get the new version of NGC CRM.'
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Refresh now'
  button.style.cssText = 'flex:none;padding:6px 12px;border:0;border-radius:8px;background:#fff;color:#b42318;font:inherit;cursor:pointer'
  button.onclick = () => window.location.reload()
  banner.append(button)
  document.body.append(banner)
}

function reloadForUpdate() {
  try {
    const last = Number(sessionStorage.getItem('crm-update-reload') || 0)
    if (Date.now() - last < 60 * 1000) { showUpdateBanner(); return }
    sessionStorage.setItem('crm-update-reload', String(Date.now()))
  } catch {
    // Without storage we still reload once.
  }
  window.location.reload()
}

const pendingReads = new Map()
function request(path, options = {}) {
  const isRead = !options.method || options.method === 'GET'
  if (!isRead) pendingReads.clear()
  if (isRead && !options.signal && pendingReads.has(path)) return pendingReads.get(path)
  const promise = sendRequest(path, options).finally(() => {
    if (!isRead) pendingReads.clear()
    else if (pendingReads.get(path) === promise) pendingReads.delete(path)
  })
  if (isRead && !options.signal) pendingReads.set(path, promise)
  return promise
}

async function sendRequest(path, { publicRequest = false, ...options } = {}) {
  // Public pages (ad funnels, inquiry forms) are used by visitors, never by a logged-in user:
  // a stale staff session on the same browser must not block or redirect them.
  if (!publicRequest) checkRequestSession(path)
  const response = await fetch(`${API_URL}${path}`, {
    credentials: 'include',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(publicRequest ? {} : { 'X-App-Version': appVersionHeader() }),
      ...options.headers,
    },
    ...options,
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && !publicRequest) handleUnauthorized(path)
    if (response.status === 426 && data.code === 'APP_UPDATE_REQUIRED') reloadForUpdate()
    const error = new Error(data.message || 'Request failed')
    error.code = data.code || ''
    error.details = data.details || null
    throw error
  }
  return data
}

export const getProjects = () => request('/projects')
export const getProjectAdStatus = () => request('/projects/ad-status')
export const getProject = (slug) => request(`/projects/${slug}`)
export const getPublicProject = (slug) => request(`/projects/${encodeURIComponent(slug)}`, { publicRequest: true })
export const getProjectIntegration = (projectId) => request(`/projects/${projectId}/integration`)
export const getMetaConnection = (projectId) => request(`/integrations/meta/projects/${projectId}`)
export const saveMetaConnection = (projectId, connection) => request(`/integrations/meta/projects/${projectId}`, { method: 'PUT', body: JSON.stringify(connection) })
export const removeMetaConnection = (projectId, connectionId) => request(`/integrations/meta/projects/${projectId}/${connectionId}`, { method: 'DELETE' })
export const testMetaConnection = (projectId, connectionId) => request(`/integrations/meta/projects/${projectId}/${connectionId}/test`, { method: 'POST' })
export const startMetaOAuth = (projectId) => request(`/integrations/meta/projects/${projectId}/oauth/start`, { method: 'POST' })
export const getMetaOAuthFlow = (flowId) => request(`/integrations/meta/oauth/flows/${flowId}`)
export const connectMetaOAuthPage = (projectId, flowId, pageId) => request(`/integrations/meta/projects/${projectId}/oauth/connect`, { method: 'POST', body: JSON.stringify({ flowId, pageId }) })
export const getMetaRecovery = (projectId) => request(`/integrations/meta/projects/${projectId}/recovery`)
export const replayMetaDelivery = (projectId, deliveryId) => request(`/integrations/meta/projects/${projectId}/deliveries/${deliveryId}/replay`, { method: 'POST' })
export const startMetaReconciliation = (projectId, connectionId) => request(`/integrations/meta/projects/${projectId}/${connectionId}/reconcile`, { method: 'POST' })
export const createProject = (project) => request('/projects', {
  method: 'POST',
  body: JSON.stringify(project),
})
export const updateProject = (projectId, project) => request(`/projects/${projectId}`, {
  method: 'PUT',
  body: JSON.stringify(project),
})
export const deleteProject = (projectId) => request(`/projects/${projectId}`, {
  method: 'DELETE',
})
export const getLeads = ({ compact = true } = {}) => request(`/leads?compact=${compact}`)
export const getLead = (id, options) => request(`/leads/${id}/details`, options)
export const getLeadPage = (params, options) => request(`/leads/page?${new URLSearchParams(params)}`, options)
export const getLeadListOptions = () => request('/leads/options')
export const getFollowUpSummary = (params, options) => request(`/leads/follow-ups/summary?${new URLSearchParams(params)}`, options)
export async function getLeadsForExport(params) {
  const leads = []
  let page = 1
  let pages = 1
  do {
    const result = await getLeadPage({ ...params, page, pageSize: 100 })
    leads.push(...result.leads)
    pages = result.pagination.pages
    page += 1
  } while (page <= pages)
  return [...new Map(leads.map((lead) => [lead.id, lead])).values()]
}
export const createLead = (lead) => request('/leads', {
  method: 'POST',
  body: JSON.stringify(lead),
})
export const createPublicLead = (projectSlug, lead, turnstileToken) => request(`/integrations/public/forms/${encodeURIComponent(projectSlug)}`, {
  method: 'POST',
  body: JSON.stringify({ ...lead, turnstileToken }),
  publicRequest: true,
})
export const updateLeadStatus = (leadId, status) => request(`/leads/${leadId}/status`, {
  method: 'POST',
  body: JSON.stringify({ status }),
})
export const updateLeadFollowUp = (leadId, followUp) => request(`/leads/${leadId}/follow-up`, {
  method: 'PATCH',
  body: JSON.stringify(followUp),
})
export const updateLeadActivity = (leadId, activity) => request(`/leads/${leadId}/activity`, {
  method: 'PATCH',
  body: JSON.stringify(activity),
})
export const getAssistants = ({ activity = false } = {}) => request(activity ? '/users' : '/users?view=options')
export const refreshOldAppVersions = () => request('/users/refresh-old-versions', { method: 'POST' })
export const getAssistantPerformance = (id) => request(`/users/${id}/performance`)
export const unassignAssistantLeads = (assistantId) => request(`/users/${assistantId}/unassign-leads`, { method: 'POST' })
export const createAssistant = (assistant) => request('/users', {
  method: 'POST',
  body: JSON.stringify(assistant),
})
export const updateAssistant = (assistantId, update) => request(`/users/${assistantId}`, {
  method: 'PATCH',
  body: JSON.stringify(update),
})
export const deleteAssistant = (assistantId) => request(`/users/${assistantId}`, {
  method: 'DELETE',
})
export const assignLead = (leadId, assignedTo) => request(`/leads/${leadId}/assign`, {
  method: 'PATCH',
  body: JSON.stringify({ assignedTo }),
})
export const getAssignedLeads = () => request('/assistant/leads')
export const getAssignedLeadIndex = () => request('/assistant/leads/index')
export const getStaleAssignedLeads = (page = 1, options) => request(`/assistant/leads/stale?page=${encodeURIComponent(page)}`, options)
export const getAssignedLeadPage = (params, options) => request('/assistant/leads/page', { ...options, method: 'POST', body: JSON.stringify(params) })
export const getAssignedLead = (id, options) => request(`/assistant/leads/${id}/details`, options)
export const bulkUpdateAssignedStatus = (payload) => request('/assistant/leads/bulk-status', { method: 'PATCH', body: JSON.stringify(payload) })
export const bulkUpdateLeadStatus = (payload) => request('/leads/bulk-status', { method: 'PATCH', body: JSON.stringify(payload) })
export const getAssistantProjects = () => request('/assistant/projects')
export const createAssistantLead = (lead) => request('/assistant/leads', { method: 'POST', body: JSON.stringify(lead) })
export const updateAssignedLeadActivity = (leadId, activity) => request(`/assistant/leads/${leadId}/activity`, {
  method: 'PATCH',
  body: JSON.stringify(activity),
})
export const updateAssignedLeadTask = (leadId, task) => request(`/assistant/leads/${leadId}/task`, {
  method: 'PATCH',
  body: JSON.stringify({ task }),
})
export const getSettings = () => request('/settings')
export const getPublicSettings = () => request('/settings/public', { publicRequest: true })
export const saveSettings = (settings) => request('/settings', {
  method: 'PUT',
  body: JSON.stringify(settings),
})
export const getAssistantSettings = () => request('/assistant/settings')
export const getSecurityEvents = () => request('/security/events')
export const archiveLead = (leadId, archiveReason) => request(`/leads/${leadId}/archive`, {
  method: 'PATCH',
  body: JSON.stringify({ archiveReason }),
})
export const getArchivedLeads = () => request('/leads/archived/list')
export const restoreLead = (leadId) => request(`/leads/${leadId}/restore`, { method: 'PATCH' })
export const permanentlyDeleteLead = (leadId) => request(`/leads/${leadId}/permanent`, { method: 'DELETE' })
