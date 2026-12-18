import { formatPkr } from './adTracking.js'

// Turns the qualifying answers into a simple priority for the sales team.
// Hot: ready to buy within ~3 months with a budget above the lowest band.
// Cold: only exploring. Everything else: Warm.
// A written-in ("Other") answer has index -1 and counts as unknown, so it never makes a lead Hot.
// belowPrice: the visitor's budget is under the cheapest unit, so they cannot buy one.
export function scoreLead({ budgetIndex, timelineIndex, timelineCount = 4, belowPrice = false }) {
  if (timelineIndex === timelineCount - 1 || belowPrice) return 'Cold'
  if (timelineIndex < 0) return 'Warm'
  if (timelineIndex <= 1 && budgetIndex >= 1) return 'Hot'
  return 'Warm'
}

export const qualityLabel = { Hot: '🔥 Hot', Warm: 'Warm', Cold: 'Cold' }

export const optionValue = (option) => (typeof option === 'string' ? option : option.value)
// True when the answer was typed by the visitor instead of picked from the list.
export const isCustomAnswer = (question, interest, answer) => Boolean(answer) && !optionsFor(question, interest).some((option) => optionValue(option) === answer)

export function optionsFor(question, interest) {
  if (question.options) return question.options
  return question.byInterest?.[interest] || question.byInterest?.default || []
}

// Normalises a phone number so the team gets a number they can actually call.
// Pakistani mobiles become 03XXXXXXXXX; overseas numbers (+44…, 00971…) are kept in international form.
// Junk nobody can call: one repeated digit, a 0000000 tail, 1234567 runs, too few real digits.
function looksFake(digits) {
  return /^(\d)\1+$/.test(digits) || digits.replace(/^0+/, '').length < 7 || /(\d)\1{6,}$/.test(digits) || /(?:123456789|987654321)/.test(digits)
}

export function normalizePhone(raw) {
  const value = String(raw || '').trim()
  const digits = value.replace(/\D/g, '')
  if (looksFake(digits)) return null
  if (/^(?:0092|92)3(?:[0-4]\d|55)\d{7}$/.test(digits)) return `0${digits.replace(/^(?:0092|92)/, '')}`
  if (/^(?:0092|92)3\d{9}$/.test(digits)) return null
  // Pakistani mobiles start 030–034 (or 0355); other 03 prefixes do not exist.
  if (/^03(?:[0-4]\d|55)\d{7}$/.test(digits)) return digits
  if (/^3(?:[0-4]\d|55)\d{7}$/.test(digits)) return `0${digits}`
  if (/^0?3\d{9}$/.test(digits)) return null
  if (/^0(?:[1-9])\d{8,9}$/.test(digits) && !digits.startsWith('03')) return digits // PK landline with area code
  const international = value.startsWith('+') ? digits : digits.startsWith('00') ? digits.slice(2) : ''
  if (/^9[013-9](?:3[0-4]\d|355)\d{7}$/.test(international)) return null // e.g. +90 336… : a Pakistani number with the wrong country code
  if (international && /^[1-9]/.test(international) && !international.startsWith('92') && international.length >= 8 && international.length <= 15) return `+${international}`
  return null
}

// 03001234567 → "0300 1234567", shown back to the visitor so a typo is noticed.
export function displayPhone(phone) {
  return /^03\d{9}$/.test(phone || '') ? `${phone.slice(0, 4)} ${phone.slice(4)}` : phone || ''
}

// Names: emoji and symbols dropped; refused when no person could be called that.
const junkNames = new Set(['test', 'testing', 'tester', 'abc', 'abcd', 'abcde', 'asd', 'asdf', 'asdfg', 'qwe', 'qwer', 'qwerty', 'xyz', 'aaa', 'aaaa', 'no', 'none', 'na', 'nil', 'null', 'name', 'my name', 'your name', 'full name', 'fake', 'hello', 'hi', 'hey', 'ok', 'okay', 'user', 'sir', 'xxx', 'zzz', 'nothing', 'unknown'])

export function cleanName(raw) {
  const name = String(raw || '')
    .normalize('NFC')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}]/gu, '').replace(/\u200D|\uFE0F|\u20E3/g, '')
    .replace(/[^\p{L}\p{M}\s.'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.'-]+|[\s.'-]+$/g, '')
    .trim()
    .slice(0, 80)
  const letters = name.replace(/[^\p{L}]/gu, '')
  if (letters.length < 3 || /^(\p{L})\1+$/u.test(letters.toLowerCase()) || junkNames.has(name.toLowerCase())) return null
  return name
}

// A typed answer such as profession or city: emoji and symbols dropped; refused when it
// has under 3 letters or is filler like "abc", "no", "kuch nahi". Needs reading and writing,
// so a child or someone tapping by mistake cannot get past it.
const fillerAnswers = new Set([...junkNames, 'kuch nahi', 'kuch nai', 'nahi', 'nai', 'kuch', 'koi nahi', 'nothing', 'job', 'work', 'kaam', 'city', 'shehar', 'pakistan', 'jobless', 'none of your business'])

// Keyboard mashing such as "Afxgyfsy" or "Djxxgxx": too few vowels, letter pairs no
// English or Roman Urdu word uses, or long consonant runs. Urdu script is not checked.
const shortAnswers = new Set(['uk', 'us', 'usa', 'uae', 'ksa', 'dr', 'it', 'ca', 'cs'])

export function looksLikeGibberish(word) {
  const w = String(word || '').toLowerCase()
  if (!/^[a-z]+$/.test(w) || w.length < 4) return false
  const vowels = (w.match(/[aeiou]/g) || []).length
  if (vowels / w.length < 0.2) return true
  if (/(xx|qq|vv|ww|hh)/.test(w)) return true
  if (/x[bdfgjkmnqrsvwxz]|[bdfgjkmnqrvwz]x|q[^u]|j[bcdfgkmnpqstvwxz]|[bcdfgkmnpqstvwxz]j(?!h)/.test(w) && !/^(?:mujtaba|ajmal|najm|rajput|fajr)/.test(w)) return true
  if (/[bcdfgjklmnpqrstvwxz]{5,}/.test(w)) return true
  return false
}

export function cleanAnswer(raw) {
  const text = String(raw || '')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}]/gu, '').replace(/\u200D|\uFE0F|\u20E3/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s.,'&/-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  const letters = text.replace(/[^\p{L}]/gu, '')
  if (shortAnswers.has(text.toLowerCase().replace(/[^a-z]/g, ''))) return text
  if (letters.length < 3 || /^(\p{L})\1+$/u.test(letters.toLowerCase()) || fillerAnswers.has(text.toLowerCase())) return null
  // Short words in capitals are abbreviations (MBBS, PTCL, DGK), not mashing.
  if (text.split(/[\s.,'&/()-]+/).some((word) => !/^[A-Z]{2,5}$/.test(word) && looksLikeGibberish(word))) return null
  return text
}

// "2 – 3 Crore" → [20000000, 30000000]; "Up to 2 Crore" → [0, 20000000]; "4 Crore +" → [40000000, null]
export function parseBudgetBand(label) {
  const numbers = (String(label).match(/\d+(?:\.\d+)?/g) || []).map(Number)
  const unit = /lac|lakh/i.test(label) ? 100000 : 10000000
  if (!numbers.length) return [0, null]
  if (/up to|under|below|less than/i.test(label)) return [0, numbers[0] * unit]
  if (/\+/.test(label) || numbers.length === 1) return [numbers[0] * unit, null]
  return [numbers[0] * unit, numbers[1] * unit]
}

// The booking (down payment) the visitor would pay for their budget band, e.g. "60 Lac – 90 Lac".
export function bookingRange(label, percent = 30) {
  const [low, high] = parseBudgetBand(label)
  const short = (amount) => formatPkr(amount * percent / 100).replace(/^PKR /, '')
  if (!high) return `${short(low)}+`
  if (!low) return `up to ${short(high)}`
  return `${short(low)} – ${short(high)}`
}

// Unit total = official rate × floor-plan area (shops: ground floor + mezzanine).
export function unitTotals(unit) {
  return (unit?.sizes || []).map((size) => ({ ...size, total: unit.rate * size.sqft }))
}
