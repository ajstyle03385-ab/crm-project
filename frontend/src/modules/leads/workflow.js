export const finishedStatuses = ['Closed', 'Sale Closed', 'Lost']
export const retryStatuses = ['No Answer', 'Call Disconnected']
export const canCloseSale = (lead) => !lead.archivedAt && ['Contacted', 'Follow-up', 'Qualified', 'Negotiation'].includes(lead.status)
export const isFinishedLead = (lead) => finishedStatuses.includes(lead.status)
export const isScheduledLead = (lead) => !lead.archivedAt && lead.status !== 'New' && !isFinishedLead(lead) && Boolean(lead.followUpAt) && Number.isFinite(new Date(lead.followUpAt).getTime())
export const isPipelineLead = (lead) => !lead.archivedAt && !isFinishedLead(lead) && lead.status !== 'New' && !lead.followUpAt

export function resolveLeadPhone(lead) {
  if (!lead || typeof lead !== 'object') return ''
  const direct = String(lead.phone || '').trim()
  const directDigits = direct.replace(/\D/g, '')
  const budgetDigits = String(lead.budget || '').replace(/\D/g, '')
  const isBudgetDigits = Boolean(directDigits && (/^(?:1000050000|50000100000|100000250000)$/.test(directDigits) || (budgetDigits.length >= 7 && directDigits === budgetDigits)))
  if (direct && !isBudgetDigits) return direct
  const custom = lead.customFields
  if (!custom || typeof custom !== 'object') return ''
  for (const [key, value] of Object.entries(custom)) {
    const text = String(value ?? '').trim()
    if (!text || /^<test lead/i.test(text)) continue
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (/(?:phone|whatsapp|mobile|contact|cell|tel|number|rabta)/.test(normalized) && !/(?:time|email|page|form|adid|leadgen|project)/.test(normalized)) {
      return text.replace(/^(?:p|tel|phone|whatsapp)\s*:\s*/i, '').trim()
    }
  }
  for (const [key, value] of Object.entries(custom)) {
    const text = String(value ?? '').replace(/^(?:p|tel|phone|whatsapp)\s*:\s*/i, '').trim()
    if (!text || /[$€£¥₨%]|\d,\d{3}/.test(text)) continue
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (/(?:time|date|email|page|form|adid|leadgen|project|budget|price|amount|name|city|status|source|rating|villa|property|size|purpose|ready|job|profession)/.test(normalized)) continue
    const digits = text.replace(/\D/g, '')
    if (/^[+0-9()\-\s]{7,20}$/.test(text) && digits.length >= 10 && digits.length <= 15 && (/^(\+|00|03|92)/.test(text.replace(/[\s()-]/g, '')) || digits.length >= 11)) {
      return text
    }
  }
  return ''
}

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
