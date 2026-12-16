// Ad attribution for landing pages: keeps the UTM / click IDs of the ad that brought the visitor
// for the whole visit, and sends them with the lead so the CRM knows which ad produced it.
export const trackedParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'ttclid', 'ad_id', 'adset_id', 'campaign_id']
const storageKey = 'crm-ad-attribution'

export function readAdParams(search = '', stored = {}) {
  const params = new URLSearchParams(search)
  const fresh = {}
  for (const key of trackedParams) {
    const value = params.get(key)
    if (value) fresh[key] = value.slice(0, 200)
  }
  // A new ad click replaces the previous attribution; otherwise keep what we had.
  return Object.keys(fresh).length ? fresh : { ...stored }
}

export function captureAdParams() {
  if (typeof window === 'undefined') return {}
  let stored = {}
  try { stored = JSON.parse(window.sessionStorage.getItem(storageKey) || '{}') || {} } catch { stored = {} }
  const result = readAdParams(window.location.search, stored)
  try { window.sessionStorage.setItem(storageKey, JSON.stringify(result)) } catch { /* private mode */ }
  return result
}

export function loadMetaPixel(pixelId) {
  if (!pixelId || typeof window === 'undefined' || window.fbq) return
  /* eslint-disable */
  !function (f, b, e, v, n, t, s) {
    if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }
    if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0
    t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s)
  }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js')
  /* eslint-enable */
  window.fbq('init', pixelId)
  window.fbq('track', 'PageView')
}

export function trackPixel(event, data) {
  if (typeof window !== 'undefined' && typeof window.fbq === 'function') window.fbq('track', event, data)
}

export function trackCustomPixel(event, data) {
  if (typeof window !== 'undefined' && typeof window.fbq === 'function') window.fbq('trackCustom', event, data)
}

// Relative worth of each lead grade, so Meta can learn which ads bring buyers rather than just form fills.
export const leadQualityValue = { Hot: 100, Warm: 30, Cold: 5 }

// Meta gets the standard Lead event (with a value by grade) plus a separate HotLead / WarmLead / ColdLead
// event. In Ads Manager a Custom Conversion on "HotLead" lets a campaign optimise for serious buyers only.
export function trackQualifiedLead({ funnelName, unitType, quality }) {
  const data = { content_name: funnelName, content_category: unitType, lead_quality: quality, value: leadQualityValue[quality] ?? 0, currency: 'PKR' }
  // "Just exploring" leads are not counted as a Lead, so ads are not rewarded for bringing them.
  if (quality !== 'Cold') trackPixel('Lead', data)
  trackCustomPixel(`${quality}Lead`, data)
}

// PKR amounts in the Lac / Crore style buyers in Pakistan expect.
export function formatPkr(amount) {
  if (!Number.isFinite(amount) || amount <= 0) return 'PKR 0'
  if (amount >= 10000000) return `PKR ${(amount / 10000000).toFixed(2).replace(/\.?0+$/, '')} Crore`
  if (amount >= 100000) return `PKR ${(amount / 100000).toFixed(1).replace(/\.0$/, '')} Lac`
  return `PKR ${Math.round(amount).toLocaleString('en-PK')}`
}

export function priceBreakdown({ rate, size, corner = false, downPaymentPercent = 30, cornerPremiumPercent = 10 }) {
  const area = Math.max(0, Number(size) || 0)
  const total = rate * area * (corner ? 1 + cornerPremiumPercent / 100 : 1)
  const down = total * downPaymentPercent / 100
  return { total, down, atPossession: total - down }
}
