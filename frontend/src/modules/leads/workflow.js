export const finishedStatuses = ['Closed', 'Sale Closed', 'Lost']
export const retryStatuses = ['No Answer', 'Call Disconnected']
export const isFinishedLead = (lead) => finishedStatuses.includes(lead.status)
export const isScheduledLead = (lead) => !lead.archivedAt && !isFinishedLead(lead) && Boolean(lead.followUpAt) && Number.isFinite(new Date(lead.followUpAt).getTime())
export const isPipelineLead = (lead) => !lead.archivedAt && !isFinishedLead(lead) && lead.status !== 'New' && !lead.followUpAt
