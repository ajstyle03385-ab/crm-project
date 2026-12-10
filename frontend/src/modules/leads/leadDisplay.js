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
