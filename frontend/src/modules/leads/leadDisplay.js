// How a lead is shown in lists: a colour per status and the name's initials.
const statusTones = {
  New: 'blue',
  'No Answer': 'stone',
  'Call Disconnected': 'stone',
  'Already in Contact': 'violet',
  Contacted: 'sky',
  'Follow-up': 'gold',
  Qualified: 'teal',
  Negotiation: 'violet',
  'Sale Closed': 'emerald',
  Lost: 'rose',
  Closed: 'rose',
}

export const statusTone = (status) => statusTones[status] || 'stone'

export const leadInitials = (name = '') => String(name).trim().split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || '?'

// WhatsApp chat link for a Pakistani or international number; '' when the number is unusable.
export function whatsappLink(phone = '') {
  let digits = String(phone).replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.length === 11 && digits.startsWith('03')) digits = `92${digits.slice(1)}`
  else if (digits.length === 10 && digits.startsWith('3')) digits = `92${digits}`
  return digits.length >= 10 && digits.length <= 15 ? `https://wa.me/${digits}` : ''
}

let shortDate

// "5 min ago", "in 3 hours", "2 days ago"; older than a month shows the date.
export function timeAgo(value, now = Date.now()) {
  const time = new Date(value).getTime()
  if (!value || !Number.isFinite(time)) return ''
  const diff = now - time
  const minutes = Math.round(Math.abs(diff) / 60000)
  if (minutes < 1) return 'just now'
  const unit = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`
  let text
  if (minutes < 60) text = unit(minutes, 'min')
  else if (minutes < 60 * 24) text = unit(Math.round(minutes / 60), 'hour')
  else if (minutes < 60 * 24 * 30) text = unit(Math.round(minutes / 1440), 'day')
  else return (shortDate ||= new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })).format(time)
  return diff < 0 ? `in ${text}` : `${text} ago`
}

// Ad tracking values (UTMs, click IDs) the landing pages save with a lead.
// They are not the client's answers, so they are kept out of the form list
// and summarised as one "Ad source" line instead.
const trackingKeys = new Set(['utmsource', 'utmmedium', 'utmcampaign', 'utmcontent', 'utmterm', 'utmid', 'fbclid', 'gclid', 'ttclid', 'msclkid', 'wbraid', 'gbraid', 'fbp', 'fbc', 'adid', 'adsetid', 'campaignid', 'placement', 'sitesourcename', 'fillseconds'])
const normalKey = (key) => String(key).toLowerCase().replace(/[^a-z0-9]/g, '')

export function isTrackingField(key) {
  return trackingKeys.has(normalKey(key))
}

const metaPlatforms = { fb: 'Facebook', facebook: 'Facebook', ig: 'Instagram', instagram: 'Instagram', an: 'Audience Network', msg: 'Messenger', messenger: 'Messenger', th: 'Threads', threads: 'Threads', wa: 'WhatsApp' }

export function adSource(customFields = {}) {
  const fields = {}
  for (const [key, value] of Object.entries(customFields || {})) {
    if (isTrackingField(key) && String(value ?? '').trim()) fields[normalKey(key)] = String(value).trim()
  }
  const source = (fields.utmsource || '').toLowerCase()
  const platform = metaPlatforms[source] || (fields.gclid ? 'Google' : fields.ttclid ? 'TikTok' : fields.utmsource || (fields.fbclid ? 'Facebook / Instagram' : ''))
  const paid = /paid|cpc|cpm|ads?$/i.test(fields.utmmedium || '') || Boolean(fields.fbclid || fields.gclid || fields.ttclid)
  if (!platform) return null
  return {
    label: `${metaPlatforms[source] || fields.fbclid ? 'Meta ad' : paid ? 'Paid ad' : 'Link'} · ${platform}`,
    campaign: fields.utmcampaign || fields.campaignid || '',
    adSet: fields.utmterm || fields.adsetid || '',
    ad: fields.utmcontent || fields.adid || '',
  }
}
