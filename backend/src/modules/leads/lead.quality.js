// Signs that a lead is probably not a serious buyer. Nothing is blocked: the lead is
// only marked, so assistants call the strong leads first.
const FAST_FILL_SECONDS = 20
const normal = (key) => String(key).toLowerCase().replace(/[^a-z0-9]/g, '')

function weakLeadReasons(customFields = {}) {
  const fields = {}
  for (const [key, value] of Object.entries(customFields || {})) fields[normal(key)] = String(value ?? '').trim()
  const reasons = []
  if (fields.utmsource?.toLowerCase() === 'an') reasons.push('Came from an Audience Network ad (apps and games)')
  if (fields.leadquality === 'Cold') reasons.push('Cold: budget below the price or just exploring')
  const seconds = Number(fields.fillseconds)
  if (Number.isFinite(seconds) && seconds > 0 && seconds < FAST_FILL_SECONDS) reasons.push(`Whole form filled in ${Math.round(seconds)} seconds`)
  return reasons
}

const REPEAT_REASON = 'Sent the form more than once'

module.exports = { FAST_FILL_SECONDS, REPEAT_REASON, weakLeadReasons }
