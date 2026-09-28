const dateFormatters = new Map()

export function crmDateKey(value, timezone = 'Asia/Karachi') {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  let formatter = dateFormatters.get(timezone)
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
    } catch {
      formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' })
    }
    if (dateFormatters.size >= 8) dateFormatters.delete(dateFormatters.keys().next().value)
    dateFormatters.set(timezone, formatter)
  }
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value: part }) => [type, part]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function buildDailyLeadSummary(leads, { now = new Date(), timezone, previousVisit = null, knownLeadIds = null } = {}) {
  const until = new Date(now).toISOString()
  const day = crmDateKey(until, timezone)
  const previous = previousVisit ? new Date(previousVisit).getTime() : NaN
  const from = Number.isFinite(previous) && previous <= new Date(until).getTime() ? new Date(previous).toISOString() : ''
  const known = from && Array.isArray(knownLeadIds) ? new Set(knownLeadIds) : null
  const arrivals = leads.filter((lead) => {
    const received = new Date(lead.createdAt).getTime()
    return Number.isFinite(received) && received <= new Date(until).getTime()
      && (known ? !known.has(lead.id) : from ? received > previous : crmDateKey(lead.createdAt, timezone) === day)
  })
  const count = arrivals.length
  const params = new URLSearchParams(from ? { receivedFrom: from, receivedTo: until } : { date: day, timezone: timezone || 'Asia/Karachi', receivedTo: until })
  return {
    id: `daily-leads-${day}`,
    type: 'daily-leads',
    day,
    title: `${count} new lead${count === 1 ? '' : 's'} ${from ? 'since your last visit' : 'today'}`,
    message: from ? 'Leads received while you were away, across all sources.' : 'Leads received today, across all sources.',
    url: `/leads?${params}`,
    count,
    range: { from, until, day: from ? '' : day, timezone: timezone || 'Asia/Karachi', ...(known ? { leadIds: arrivals.map((lead) => lead.id) } : {}) },
  }
}

export function matchesLeadSummary(lead, range) {
  if (!range) return true
  if (Array.isArray(range.leadIds)) return range.leadIds.includes(lead.id)
  const received = new Date(lead.createdAt).getTime()
  if (!Number.isFinite(received)) return false
  return (!range.from || received > new Date(range.from).getTime())
    && (!range.until || received <= new Date(range.until).getTime())
    && (!range.day || crmDateKey(lead.createdAt, range.timezone) === range.day)
}

export function recordDailyLeadVisit(leads, { saved = {}, now = new Date(), timezone = 'Asia/Karachi', role } = {}) {
  const day = crmDateKey(now, timezone)
  const alreadyNotified = saved.summary?.day === day
  const summary = alreadyNotified ? saved.summary : buildDailyLeadSummary(leads, {
    now, timezone, previousVisit: saved.lastVisit, knownLeadIds: role === 'assistant' ? saved.leadIds : null,
  })
  return {
    // A stored summary is history, not a new notification on every page load.
    notification: !alreadyNotified && summary.count > 0 ? summary : null,
    saved: {
      ...saved,
      summary,
      lastVisit: new Date(now).toISOString(),
      ...(role === 'assistant' ? { leadIds: leads.map((lead) => lead.id) } : {}),
    },
  }
}

export function collectLeadArrivals(leads, { seenIds = null, previousVisit = null } = {}) {
  const known = Array.isArray(seenIds) ? new Set(seenIds) : null
  const previous = previousVisit ? new Date(previousVisit).getTime() : NaN
  const arrivals = leads.filter((lead) => known ? !known.has(lead.id) : Number.isFinite(previous) && new Date(lead.createdAt).getTime() > previous)
  return { arrivals, seenIds: [...new Set([...(seenIds || []), ...leads.map((lead) => lead.id)])] }
}
