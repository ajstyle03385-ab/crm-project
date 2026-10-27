export const finishedStatuses = ['Closed', 'Sale Closed', 'Lost']
export const retryStatuses = ['No Answer', 'Call Disconnected']
export const canCloseSale = (lead) => !lead.archivedAt && ['Contacted', 'Follow-up', 'Qualified', 'Negotiation'].includes(lead.status)
export const isFinishedLead = (lead) => finishedStatuses.includes(lead.status)
export const isScheduledLead = (lead) => !lead.archivedAt && lead.status !== 'New' && !isFinishedLead(lead) && Boolean(lead.followUpAt) && Number.isFinite(new Date(lead.followUpAt).getTime())
export const isPipelineLead = (lead) => !lead.archivedAt && !isFinishedLead(lead) && lead.status !== 'New' && !lead.followUpAt

export function leadQueueLabel(lead) {
  if (lead.archivedAt) return 'Archived'
  if (lead.status === 'Sale Closed') return 'Sales closed'
  if (['Lost', 'Closed'].includes(lead.status)) return 'Lost / Closed'
  if (isScheduledLead(lead)) return 'Follow-ups'
  return lead.status === 'New' ? 'New' : 'Pipeline'
}

// Assignment alone does not make a new inquiry an updated lead.
export const isLeadActivity = (lead) => !lead.archivedAt && Boolean(
  (lead.status && lead.status !== 'New') || lead.lastContactAt || lead.lastContactNote?.trim() || lead.interactionHistory?.length || lead.followUpAt || lead.taskUpdatedAt,
)

export function filterLeadActivity(leads, { status = '', assistant = '', query = '' } = {}) {
  const search = query.trim().toLowerCase()
  const phoneSearch = search.replace(/\D/g, '')
  return leads.filter((lead) => {
    if (!isLeadActivity(lead)) return false
    if (status === 'Lost / Closed' ? !['Lost', 'Closed'].includes(lead.status) : status && lead.status !== status) return false
    if (assistant === 'unassigned' ? Boolean(lead.assignedTo) : assistant && lead.assignedTo !== assistant) return false
    if (search && !String(lead.name || '').toLowerCase().includes(search) && !String(lead.phone || '').toLowerCase().includes(search)
      && !(phoneSearch && /^[+\d\s().-]+$/.test(search) && String(lead.phone || '').replace(/\D/g, '').includes(phoneSearch))) return false
    return true
  }).sort((a, b) => (Date.parse(b.updatedAt || b.lastContactAt || b.createdAt) || 0) - (Date.parse(a.updatedAt || a.lastContactAt || a.createdAt) || 0))
}
