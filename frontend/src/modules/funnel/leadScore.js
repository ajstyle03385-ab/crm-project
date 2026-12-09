// Turns the qualifying answers into a simple priority for the sales team.
// Hot: ready to buy within ~3 months with a budget above the lowest band.
// Cold: only exploring. Everything else: Warm.
export function scoreLead({ budgetIndex, timelineIndex, timelineCount = 4 }) {
  if (timelineIndex === timelineCount - 1) return 'Cold'
  if (timelineIndex <= 1 && budgetIndex >= 1) return 'Hot'
  return 'Warm'
}

export const qualityLabel = { Hot: '🔥 Hot', Warm: 'Warm', Cold: 'Cold' }

export function optionsFor(question, interest) {
  if (question.options) return question.options
  return question.byInterest?.[interest] || question.byInterest?.default || []
}

// Normalises a phone number so the team gets a number they can actually call.
// Pakistani mobiles become 03XXXXXXXXX; overseas numbers (+44…, 00971…) are kept in international form.
export function normalizePhone(raw) {
  const value = String(raw || '').trim()
  const digits = value.replace(/\D/g, '')
  if (/^(?:0092|92)3\d{9}$/.test(digits)) return `0${digits.replace(/^(?:0092|92)/, '')}`
  if (/^03\d{9}$/.test(digits)) return digits
  if (/^3\d{9}$/.test(digits)) return `0${digits}`
  if (/^0(?:[1-9])\d{8,9}$/.test(digits) && !digits.startsWith('03')) return digits // PK landline with area code
  const international = value.startsWith('+') ? digits : digits.startsWith('00') ? digits.slice(2) : ''
  if (international && !international.startsWith('92') && international.length >= 8 && international.length <= 15) return `+${international}`
  return null
}

export function whatsappSummary({ funnelName, answers, contact }) {
  return [
    `Hi, I want the price list for ${funnelName}.`,
    answers.interest && `Looking for: ${answers.interest}`,
    answers.purpose && `Purpose: ${answers.purpose}`,
    answers.budget && `Budget: ${answers.budget}`,
    answers.timeline && `Buying: ${answers.timeline}`,
    contact?.name && `Name: ${contact.name}`,
    contact?.phone && `Phone: ${contact.phone}`,
  ].filter(Boolean).join('\n')
}
