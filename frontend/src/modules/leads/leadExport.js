import { crmDateKey } from '../dashboard/dailyLeadSummary.js'
import { isPipelineLead, isScheduledLead, resolveLeadPhone } from './workflow.js'

export function exportLeadLists(leads) {
  return {
    all: leads,
    new: leads.filter((lead) => lead.status === 'New' && !lead.followUpAt),
    followUps: leads.filter(isScheduledLead),
    pipeline: leads.filter(isPipelineLead),
    sales: leads.filter((lead) => lead.status === 'Sale Closed'),
    lost: leads.filter((lead) => ['Lost', 'Closed'].includes(lead.status)),
  }
}

export function leadDatePreset(preset, timezone, now = new Date()) {
  const today = crmDateKey(now, timezone)
  const offsetDay = (offset) => {
    const date = new Date(`${today}T12:00:00Z`)
    date.setUTCDate(date.getUTCDate() + offset)
    return date.toISOString().slice(0, 10)
  }
  if (preset === 'today') return { from: today, to: today }
  if (preset === 'yesterday') return { from: offsetDay(-1), to: offsetDay(-1) }
  if (preset === 'week') return { from: offsetDay(-6), to: today }
  if (preset === 'month') return { from: `${today.slice(0, 7)}-01`, to: today }
  return { from: '', to: '' }
}

export function filterExportLeads(leads, { from = '', to = '', project = '' }, timezone, dateField = 'createdAt') {
  if (from && to && from > to) return []
  return leads.filter((lead) => {
    if (project && lead.projectId !== project) return false
    if (!from && !to) return true
    const day = lead[dateField] ? crmDateKey(lead[dateField], timezone) : ''
    return Boolean(day) && (!from || day >= from) && (!to || day <= to)
  })
}

export function exportTimezone(timezone) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone || 'Asia/Karachi' }).format()
    return timezone || 'Asia/Karachi'
  } catch {
    return 'Asia/Karachi'
  }
}

export function formatLeadExportDate(value, timezone) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return ''
  const zone = exportTimezone(timezone)
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(value))
  return `${crmDateKey(value, zone)} ${time}`
}

function csvCell(value) {
  let text = String(value ?? '')
  // Treat spreadsheet formula prefixes (including international phone numbers) as text.
  if (/^[\s\uFEFF]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export function buildLeadCsv(leads, timezone) {
  const zone = exportTimezone(timezone)
  const columns = [
    ['Lead ID', (lead) => lead.id],
    [`Received (${zone})`, (lead) => formatLeadExportDate(lead.createdAt, zone)],
    ['Name', (lead) => lead.name],
    ['Phone', (lead) => resolveLeadPhone(lead)],
    ['Email', (lead) => lead.email],
    ['Project', (lead) => lead.projectName],
    ['Source', (lead) => lead.source],
    ['Status', (lead) => lead.status],
    ['Task', (lead) => lead.task],
    ['Budget', (lead) => lead.budget],
    ['Property type', (lead) => lead.propertyType],
    ['Rating', (lead) => lead.rating],
    [`Follow-up (${zone})`, (lead) => formatLeadExportDate(lead.followUpAt, zone)],
    ['Follow-up note', (lead) => lead.followUpNote],
    [`Last contact (${zone})`, (lead) => formatLeadExportDate(lead.lastContactAt, zone)],
    ['Last contact note', (lead) => lead.lastContactNote],
    ['Message', (lead) => lead.message],
  ]
  const rows = [columns.map(([label]) => label), ...leads.map((lead) => columns.map(([, getValue]) => getValue(lead)))]
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

export function downloadLeadCsv(leads, { timezone, from, to, list = 'all' }) {
  if (!leads.length) return
  const blob = new Blob([buildLeadCsv(leads, timezone)], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `crm-leads_${list}_${from || 'all'}_to_${to || 'all'}.csv`
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
