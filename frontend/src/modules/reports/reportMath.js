// Small, testable helpers for the Reports page.

export function parseSaleAmount(value) {
  const normalized = String(value || '').toLowerCase().replace(/,/g, '').replace(/pkr|rs\.?/g, '').trim()
  const number = Number.parseFloat(normalized)
  if (!Number.isFinite(number)) return 0
  if (normalized.includes('crore') || /\bcr\b/.test(normalized) || /\dcr\b/.test(normalized)) return number * 10000000
  if (normalized.includes('lakh') || normalized.includes('lac')) return number * 100000
  if (normalized.includes('million') || /\bm\b/.test(normalized)) return number * 1000000
  return number
}

export function formatRevenue(value, currency = 'PKR') {
  if (value >= 10000000) return `${currency} ${(value / 10000000).toLocaleString(undefined, { maximumFractionDigits: 2 })} Cr`
  if (value >= 100000) return `${currency} ${(value / 100000).toLocaleString(undefined, { maximumFractionDigits: 2 })} Lac`
  return `${currency} ${Math.round(value).toLocaleString()}`
}

const dayKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const addDays = (key, days) => { const date = new Date(`${key}T12:00:00`); date.setDate(date.getDate() + days); return dayKey(date) }

// Date range for a quick preset, in the browser's local calendar.
export function reportPreset(key, today = new Date()) {
  const todayKey = dayKey(today)
  if (key === 'last7') return { from: addDays(todayKey, -6), to: todayKey }
  if (key === 'last30') return { from: addDays(todayKey, -29), to: todayKey }
  if (key === 'thisMonth') return { from: dayKey(new Date(today.getFullYear(), today.getMonth(), 1)), to: todayKey }
  if (key === 'lastMonth') return { from: dayKey(new Date(today.getFullYear(), today.getMonth() - 1, 1)), to: dayKey(new Date(today.getFullYear(), today.getMonth(), 0)) }
  if (key === 'thisYear') return { from: dayKey(new Date(today.getFullYear(), 0, 1)), to: todayKey }
  return { from: '', to: '' }
}

// The same number of days immediately before [from, to]; null when the range is open.
export function previousPeriod(from, to) {
  if (!from || !to || from > to) return null
  const days = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000) + 1
  return { from: addDays(from, -days), to: addDays(from, -1), days }
}

export function percentChange(current, previous) {
  if (!previous) return current ? null : 0
  return Math.round(((current - previous) / previous) * 100)
}

// Groups free-text reasons (case and spacing ignored) and returns the most common first.
export function topReasons(texts, limit = 6) {
  const groups = new Map()
  for (const text of texts) {
    const label = String(text || '').trim().replace(/\s+/g, ' ').replace(/[.。]+$/, '')
    if (!label) continue
    const key = label.toLowerCase()
    const group = groups.get(key) || { label, count: 0 }
    group.count += 1
    groups.set(key, group)
  }
  return [...groups.values()].sort((first, second) => second.count - first.count || first.label.localeCompare(second.label)).slice(0, limit)
}

// Similar Lost reasons, grouped by meaning (English + Roman Urdu keywords).
// Order matters: the first matching group wins.
const reasonGroups = [
  ['Bought somewhere else', /bought|purchased|already (?:bought|purchased|booked)|another (?:project|society|dealer|agent|agency)|other (?:project|society|dealer|agent)|kahin aur|kisi aur|dusr[ia] (?:jag[ah]|project|society)|le (?:li|lia|liya)|khareed (?:li|lia|liya)/i],
  ['Budget / price too high', /budget|price|expensive|costly|\brates?\b|afford|paise?|paisay|mehng[ai]|pais[ae] nahi|amount|too high|zyada/i],
  ['Wants installments / payment plan', /instal+ments?|qist|payment plan|down ?payment|finance|\bloan|\bbank\b/i],
  ['Location not suitable', /location|\barea\b|\bfar\b|distance|\bdoor\b|\bcity\b|shehar|jagah pasand|not near|close to/i],
  ['Wrong number / fake lead', /wrong number|galat number|fake|spam|not (?:his|her|my) number|number band|invalid number|not (?:a )?valid (?:number|no)|number (?:is )?(?:not valid|incorrect|does ?n[o']t exist)|not (?:found|registered|available|active) on whats ?a+pp?|not on whats ?a+pp?|whats ?a+pp? (?:par )?nahi|test lead|by mistake|ghalti/i],
  ['Not responding', /no (?:answer|response|reply)|not (?:responding|answering|picking|replying)|switch(?:ed)? off|powered off|band (?:hai|tha)|phone nahi uth|call nahi uth|unreachable|jawab nahi|reply nahi/i],
  ['Buying later / not now', /later|next (?:year|month)|future|abhi nahi|baad mein|bad me|after eid|\bwait|postpone|time chahiye|soch(?:na|en)?/i],
  ['Just asking / not a buyer', /just (?:asking|checking|info|inquiry)|information only|only info|sirf (?:pata|maloom|info)|timepass|student|not serious|investor nahi/i],
  ['Wants different property', /\bsize\b|marla|kanal|\bfloor\b|\bplot|\bshop|apartment|\bflat\b|\bhouse\b|villa|property type|different (?:unit|property)|corner/i],
  ['Family / partner decided no', /family|wife|husband|father|brother|partner|ghar wal|\babu\b|ammi|\bbhai\b/i],
  ['Not interested', /not interested|interest nahi|no interest|dilchaspi nahi|nahi chahiye/i],
]

export function lostReasonCategory(text) {
  const value = String(text || '')
  return reasonGroups.find(([, pattern]) => pattern.test(value))?.[0] || 'Other reasons'
}

export function groupLostReasons(texts, limit = 8) {
  const groups = new Map()
  let total = 0
  for (const text of texts) {
    const reason = String(text || '').trim().replace(/\s+/g, ' ')
    if (!reason) continue
    total += 1
    const label = lostReasonCategory(reason)
    const group = groups.get(label) || { label, count: 0, examples: [] }
    group.count += 1
    if (group.examples.length < 3 && !group.examples.some((example) => example.toLowerCase() === reason.toLowerCase())) group.examples.push(reason)
    groups.set(label, group)
  }
  return [...groups.values()]
    .map((group) => ({ ...group, share: total ? Math.round((group.count / total) * 100) : 0 }))
    .sort((first, second) => (first.label === 'Other reasons') - (second.label === 'Other reasons') || second.count - first.count)
    .slice(0, limit)
}
