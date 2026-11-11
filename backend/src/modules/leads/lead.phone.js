const Lead = require('../../models/Lead.model')

function normalizeFieldName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

const exactPhoneAliases = new Set([
  'phone',
  'phonenumber',
  'phoneno',
  'phonenum',
  'primaryphone',
  'clientphone',
  'customerphone',
  'userphone',
  'contact',
  'contactnumber',
  'contactno',
  'contactnum',
  'contactphone',
  'mobile',
  'mobilenumber',
  'mobileno',
  'mobilenum',
  'mobilephone',
  'whatsapp',
  'whatsappnumber',
  'whatsappno',
  'whatsappnum',
  'whatsappphone',
  'workphone',
  'workphonenumber',
  'homephone',
  'homephonenumber',
  'cell',
  'cellnumber',
  'cellno',
  'cellphone',
  'tel',
  'telephone',
  'telephonenumber',
  'telno',
  'telnum',
  'yourphone',
  'yourphonenumber',
  'yourcontact',
  'yourcontactnumber',
  'yourmobile',
  'yourmobilenumber',
  'yourwhatsapp',
  'yourwhatsappnumber',
  'yournumber',
  'number',
  'rabtanumber',
  'rabtano',
  'apnaphonenumber',
  'apnanumber',
])

const phoneKeySubstrings = [
  'phone',
  'whatsapp',
  'mobile',
  'contactno',
  'contactnum',
  'phoneno',
  'mobileno',
  'cell',
  'telephone',
  'telno',
  'telnum',
  'nolabeltel',
  'nolabelcontact',
  'nolabelnumber',
  'rabta',
]

const excludedPhoneKeySubstrings = [
  'calltime',
  'contacttime',
  'besttime',
  'preferredtime',
  'email',
  'pageid',
  'formid',
  'adid',
  'leadgenid',
  'metaleadid',
  'projectid',
  'projectslug',
]

const nonPhoneValueKeys = new Set([
  'name', 'fullname', 'yourname', 'firstname', 'lastname',
  'email', 'emailaddress', 'unverifiedemail',
  'projectslug', 'projectid',
  'budget', 'estimatedbudget',
  'propertytype', 'property', 'ourvillas', 'villatype', 'villadetails', 'villaselection', 'selectvilla', 'villa',
  'message', 'comments', 'requirements', 'description',
  'source', 'task', 'status', 'followupat', 'followupnote', 'assignedto',
  'date', 'time', 'pageurl', 'useragent', 'remoteip', 'poweredby',
  'formid', 'formname', 'metaleadid', 'leadgenid', 'metapageid', 'metaformid', 'metaadid', 'metacreatedat', 'metarecoverysource', 'pageid', 'adid', 'createdtime',
  'turnstiletoken', 'cfturnstileresponse',
])

const nonPhoneKeyMarkers = [
  'name', 'email', 'budget', 'price', 'amount', 'property', 'villa', 'plot', 'marla', 'kanal',
  'date', 'time', 'page', 'form', 'adid', 'leadgen', 'meta', 'project', 'ip', 'url', 'agent', 'turnstile',
]

function scalarToString(value) {
  if (value === undefined || value === null) return ''
  if (Array.isArray(value)) {
    return value
      .map((item) => scalarToString(item))
      .filter(Boolean)
      .join(', ')
  }
  if (typeof value === 'object') {
    if (value.value !== undefined) return scalarToString(value.value)
    return ''
  }
  return String(value).trim()
}

function flattenIncomingPayload(body) {
  const entries = []
  if (!body || typeof body !== 'object') return entries

  const pushEntry = (key, rawValue) => {
    const k = String(key || '').trim()
    const v = scalarToString(rawValue)
    if (!k) return
    entries.push([k, v])
    const bracketMatch = k.match(/^(?:form_fields|fields|data)\[([^\]]+)\](?:\[value\])?$/i)
    if (bracketMatch?.[1]) {
      entries.push([bracketMatch[1], v])
    }
  }

  for (const [key, value] of Object.entries(body)) {
    if ((key === 'fields' || key === 'form_fields' || key === 'data') && value && typeof value === 'object') {
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item === 'object') {
            const itemValue = item.value !== undefined ? item.value : item.values
            if (item.title) pushEntry(item.title, itemValue)
            if (item.label) pushEntry(item.label, itemValue)
            if (item.name) pushEntry(item.name, itemValue)
            if (item.id) pushEntry(item.id, itemValue)
          }
        }
      } else {
        for (const [nestedKey, nestedValue] of Object.entries(value)) {
          if (nestedValue && typeof nestedValue === 'object' && !Array.isArray(nestedValue)) {
            const itemValue = nestedValue.value !== undefined ? nestedValue.value : nestedValue.values
            if (nestedValue.title) pushEntry(nestedValue.title, itemValue)
            if (nestedValue.label) pushEntry(nestedValue.label, itemValue)
            if (nestedValue.name) pushEntry(nestedValue.name, itemValue)
            pushEntry(nestedKey, itemValue)
          } else {
            pushEntry(nestedKey, nestedValue)
          }
        }
      }
      continue
    }
    pushEntry(key, value)
  }

  return entries
}

function isValidLeadPhone(value) {
  const text = String(value || '').trim()
  if (!/^[+0-9()\-\s]{7,20}$/.test(text)) return false
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const digits = text.replace(/\D/g, '')
  return digits.length >= 7 && digits.length <= 15
}

function sanitizeLeadPhone(rawValue) {
  const raw = scalarToString(rawValue)
  if (!raw) return ''
  const cleaned = raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/^(?:p|tel|phone|whatsapp|wa|mob|mobile|call)\s*:\s*/i, '')
    .replace(/(\d)[./](\d)/g, '$1-$2')
    .replace(/\s+/g, ' ')
    .trim()

  if (isValidLeadPhone(cleaned)) return cleaned

  const candidateMatches = cleaned.match(/\+?\d[\d()\-\s.]{5,18}\d/g) || []
  for (const match of candidateMatches) {
    const normalizedCandidate = match.replace(/(\d)\.(\d)/g, '$1-$2').replace(/\s+/g, ' ').trim()
    if (isValidLeadPhone(normalizedCandidate)) return normalizedCandidate
  }

  return cleaned
}

function extractPhoneFromBody(body) {
  const entries = flattenIncomingPayload(body)
  let rawFallback = ''
  let rawFallbackKey = ''

  for (const [key, value] of entries) {
    if (!value) continue
    const normalizedKey = normalizeFieldName(key)
    if (exactPhoneAliases.has(normalizedKey)) {
      const sanitized = sanitizeLeadPhone(value)
      if (isValidLeadPhone(sanitized)) return { phone: sanitized, matchedKey: key }
      if (!rawFallback) {
        rawFallback = sanitized
        rawFallbackKey = key
      }
    }
  }

  for (const [key, value] of entries) {
    if (!value) continue
    const normalizedKey = normalizeFieldName(key)
    if (excludedPhoneKeySubstrings.some((marker) => normalizedKey.includes(marker))) continue
    const hasPhoneKeyword = phoneKeySubstrings.some((marker) => normalizedKey.includes(marker))
      || /(?:فون|نمبر|واٹس|رابطہ|موبائل)/.test(key)
    if (hasPhoneKeyword) {
      const sanitized = sanitizeLeadPhone(value)
      if (isValidLeadPhone(sanitized)) return { phone: sanitized, matchedKey: key }
      if (!rawFallback) {
        rawFallback = sanitized
        rawFallbackKey = key
      }
    }
  }

  for (const [key, value] of entries) {
    if (!value) continue
    const normalizedKey = normalizeFieldName(key)
    if (nonPhoneValueKeys.has(normalizedKey)) continue
    if (nonPhoneKeySubstringsMatch(normalizedKey)) continue
    const strippedPrefix = value.replace(/^(?:p|tel|phone|whatsapp|wa|mob|mobile|call)\s*:\s*/i, '').trim()
    if (/[a-z]/i.test(strippedPrefix)) continue
    const sanitized = sanitizeLeadPhone(strippedPrefix)
    const digits = sanitized.replace(/\D/g, '')
    if (isValidLeadPhone(sanitized) && digits.length >= 10 && digits.length <= 15) {
      return { phone: sanitized, matchedKey: key }
    }
  }

  return { phone: rawFallback, matchedKey: rawFallbackKey }
}

function nonPhoneKeySubstringsMatch(normalizedKey) {
  return nonPhoneKeyMarkers.some((marker) => normalizedKey.includes(marker))
}

function resolveLeadPhone(lead) {
  if (!lead || typeof lead !== 'object') return ''
  const direct = String(lead.phone || '').trim()
  if (direct) return direct
  if (lead.customFields && typeof lead.customFields === 'object') {
    const { phone } = extractPhoneFromBody(lead.customFields)
    if (phone && isValidLeadPhone(phone)) return phone
    const unverified = String(lead.customFields['Unverified phone'] || '').trim()
    if (unverified && /\d{5,}/.test(unverified)) return unverified
  }
  return ''
}

async function repairMissingLeadPhones() {
  let updatedCount = 0
  try {
    const candidates = await Lead.find({
      $or: [{ phone: '' }, { phone: null }, { phone: { $exists: false } }],
      customFields: { $exists: true, $ne: {} },
    }).select('_id phone customFields').lean()

    if (candidates.length) {
      const operations = []
      for (const candidate of candidates) {
        const recovered = resolveLeadPhone(candidate)
        if (recovered && isValidLeadPhone(recovered)) {
          operations.push({
            updateOne: {
              filter: { _id: candidate._id, $or: [{ phone: '' }, { phone: null }, { phone: { $exists: false } }] },
              update: { $set: { phone: recovered } },
            },
          })
        }
      }
      if (operations.length) {
        await Lead.bulkWrite(operations, { ordered: false })
        updatedCount += operations.length
      }
    }

    const metaMissing = await Lead.find({
      metaLeadId: { $nin: [null, ''] },
      $or: [{ phone: '' }, { phone: null }, { phone: { $exists: false } }],
    }).select('_id metaLeadId metaPageId metaFormId projectId customFields').limit(200).lean()

    if (metaMissing.length) {
      const MetaConnection = require('../../models/MetaConnection.model')
      const { decryptToken } = require('../integrations/meta.crypto')
      const { graphRequest } = require('../integrations/meta.graph')

      const projectIds = [...new Set(metaMissing.map((lead) => String(lead.projectId || '')).filter(Boolean))]
      const connections = await MetaConnection.find({ projectId: { $in: projectIds }, status: 'active' }).select('+encryptedAccessToken').lean()

      for (const lead of metaMissing) {
        try {
          const connection = connections.find((item) => String(item.projectId) === String(lead.projectId) && (!lead.metaPageId || item.pageId === lead.metaPageId))
            || connections.find((item) => String(item.projectId) === String(lead.projectId))
          if (!connection?.encryptedAccessToken) continue
          const accessToken = decryptToken(connection.encryptedAccessToken)
          const metaLead = await graphRequest(`${encodeURIComponent(lead.metaLeadId)}?fields=id,created_time,ad_id,form_id,field_data`, accessToken)
          const payload = {}
          for (const field of metaLead?.field_data || []) {
            const rawValues = field.values !== undefined ? field.values : field.value
            const value = Array.isArray(rawValues)
              ? rawValues.map((item) => (item === undefined || item === null ? '' : String(item).trim())).filter(Boolean).join(', ')
              : rawValues
            if (value !== undefined && value !== null && (String(value).trim() !== '' || !(field.name in payload))) {
              payload[field.name] = value
            }
          }
          const { phone: extractedPhone } = extractPhoneFromBody(payload)
          if (extractedPhone && isValidLeadPhone(extractedPhone)) {
            await Lead.updateOne(
              { _id: lead._id, $or: [{ phone: '' }, { phone: null }, { phone: { $exists: false } }] },
              { $set: { phone: extractedPhone } },
            )
            updatedCount += 1
          }
        } catch {
          // Continue repairing remaining leads if one Graph call fails.
        }
      }
    }

    return updatedCount
  } catch (error) {
    console.error('Lead phone repair warning:', error.message)
    return updatedCount
  }
}

module.exports = {
  exactPhoneAliases,
  extractPhoneFromBody,
  flattenIncomingPayload,
  isValidLeadPhone,
  normalizeFieldName,
  repairMissingLeadPhones,
  resolveLeadPhone,
  sanitizeLeadPhone,
}
