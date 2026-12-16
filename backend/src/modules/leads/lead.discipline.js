// Rules that stop assistants from ignoring leads or closing them off cheaply.

const finishedStatuses = ['Sale Closed', 'Lost', 'Closed']
const MIN_NOTE = 15
const MIN_LOST_REASON = 20
const MAX_FOLLOW_UP_DAYS = 30
const weakReasons = new Set(['ok', 'okay', 'no', 'na', 'nahi', 'nahin', 'not interested', 'no answer', 'lost', 'closed', 'n/a', 'none', 'nothing', 'xyz', 'abc', 'test'])

const meaningfulLength = (text) => String(text || '').replace(/[^\p{L}\p{N}]/gu, '').length

function isWeakReason(text) {
  const cleaned = String(text || '').trim().toLowerCase().replace(/[^\p{L}\p{N}\s/]/gu, '').replace(/\s+/g, ' ')
  if (weakReasons.has(cleaned)) return true
  if (meaningfulLength(text) < MIN_LOST_REASON) return true
  return /^(.)\1+$/.test(cleaned.replace(/\s/g, ''))
}

// Returns an error message for an assistant update that breaks the rules, or ''.
function checkAssistantUpdate({ status, contactNote, closeReason, followUpAt, existingFollowUpAt, now = new Date() }) {
  if (status !== 'Sale Closed' && meaningfulLength(contactNote) < MIN_NOTE) {
    return `Write a proper note of what happened (at least ${MIN_NOTE} letters)`
  }
  if (status === 'Lost' && isWeakReason(contactNote)) {
    return `Write the real reason this lead was lost (at least ${MIN_LOST_REASON} letters, e.g. "Bought a shop in another project")`
  }
  if (status === 'Closed' && isWeakReason(closeReason)) {
    return `Write the real reason this lead was closed (at least ${MIN_LOST_REASON} letters)`
  }
  const unchanged = existingFollowUpAt && followUpAt && +new Date(existingFollowUpAt) === +followUpAt
  if (followUpAt && !unchanged && +followUpAt > +now + MAX_FOLLOW_UP_DAYS * 86400000) {
    return `A follow-up can be at most ${MAX_FOLLOW_UP_DAYS} days ahead`
  }
  return ''
}

// True when a new follow-up date pushes an existing one later.
const isReschedule = (existingFollowUpAt, followUpAt) => Boolean(existingFollowUpAt && followUpAt && +followUpAt > +new Date(existingFollowUpAt))

// Open leads of one assistant with no real work for `days` days and no future follow-up.
function staleLeadFilter({ assistantId, days, now = new Date() }) {
  const cutoff = new Date(+now - days * 86400000)
  return {
    assignedTo: assistantId,
    archivedAt: null,
    status: { $nin: finishedStatuses },
    $and: [
      { $or: [{ followUpAt: null }, { followUpAt: { $lt: now } }] },
      { $or: [{ lastContactAt: null }, { lastContactAt: { $lt: cutoff } }] },
      { $or: [{ assignedAt: { $lt: cutoff } }, { assignedAt: null, createdAt: { $lt: cutoff } }] },
    ],
  }
}

const lockSettings = (settings, now = new Date()) => {
  const until = settings?.staleLockPausedUntil ? new Date(settings.staleLockPausedUntil) : null
  const pausedUntil = until && until > now ? until : null
  return {
    enabled: settings?.staleLockEnabled !== false,
    days: Math.min(60, Math.max(1, Math.trunc(Number(settings?.staleLockDays)) || 7)),
    pausedUntil,
  }
}

// Admins may pause the lock for up to 30 days; anything else clears the pause.
function readPauseUntil(value, now = new Date()) {
  if (value === null || value === '' || value === undefined) return null
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date <= now) return null
  const max = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
  return date > max ? max : date
}

module.exports = { MAX_FOLLOW_UP_DAYS, MIN_LOST_REASON, MIN_NOTE, checkAssistantUpdate, isReschedule, isWeakReason, lockSettings, readPauseUntil, staleLeadFilter }
