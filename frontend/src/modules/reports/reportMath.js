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
