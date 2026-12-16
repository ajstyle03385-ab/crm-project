const Lead = require('../../models/Lead.model')

let lastPhoneRepairReport = {
  ranAt: null,
  customFieldsChecked: 0,
  customFieldsRepaired: 0,
  metaMissingCount: 0,
  metaConnectionsCount: 0,
  metaGraphRepaired: 0,
  observedFieldNames: [],
  observedCustomFieldKeys: [],
  observedFormQuestions: [],
  errors: [],
}

function getLastPhoneRepairReport() {
  return lastPhoneRepairReport
}

function normalizeEasternDigits(value) {
  return String(value || '')
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06F0))
}

function normalizeFieldName(value) {
  return normalizeEasternDigits(value).toLowerCase().replace(/[^a-z0-9]/g, '')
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
  'contactinfo',
  'contactdetails',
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
  'whatsap',
  'watsapp',
  'whatspp',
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
  'whatsap',
  'watsapp',
  'whatspp',
  'mobile',
  'contact',
  'number',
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
  'call',
  'sms',
  'gsm',
  'sim',
  'nmbr',
  'nbr',
]

const excludedExactMetadataKeys = new Set([
  'metaleadid',
  'leadgenid',
  'metapageid',
  'pageid',
  'metaformid',
  'formid',
  'metaadid',
  'adid',
  'metacreatedat',
  'createdtime',
  'metarecoverysource',
  'projectid',
  'projectslug',
  'id',
  'date',
  'time',
  'pageurl',
  'useragent',
  'remoteip',
  'poweredby',
  'formname',
  'turnstiletoken',
  'cfturnstileresponse',
])

const nonPhoneValueKeys = new Set([
  ...excludedExactMetadataKeys,
  'name', 'fullname', 'yourname', 'firstname', 'lastname',
  'email', 'emailaddress', 'unverifiedemail',
  'budget', 'estimatedbudget', 'yourbudget', 'plannedbudget', 'budgetrange', 'whatisyourbudgetrange',
  'propertytype', 'property', 'villa', 'villasize', 'plotsize', 'unittype', 'city', 'jobtitle',
  'source', 'task', 'status', 'followupat', 'followupnote', 'assignedto',
])

const nonPhoneKeySubstrings = [
  'budget',
  'price',
  'amount',
  'payment',
  'installment',
  'income',
  'salary',
  'cost',
  'villasize',
  'whichvilla',
  'typeofproperty',
  'propertytype',
  'plotsize',
  'purpose',
  'readyto',
  'profession',
  'jobtitle',
  'investmentdecision',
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
    if (value.values !== undefined) return scalarToString(value.values)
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
    if ((key === 'fields' || key === 'form_fields' || key === 'data' || key === 'field_data') && value && typeof value === 'object') {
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
  const text = normalizeEasternDigits(value).trim()
  if (!/^[+0-9()\-\s]{7,20}$/.test(text)) return false
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const digits = text.replace(/\D/g, '')
  return digits.length >= 7 && digits.length <= 15
}

// Typed-in junk such as +00000000, 03000000000 or 1234567890 that nobody can call.
function isFakePhone(value) {
  const text = normalizeEasternDigits(scalarToString(value)).trim()
  const digits = text.replace(/\D/g, '')
  if (!digits) return false
  if (/^(\d)\1+$/.test(digits)) return true
  if (digits.replace(/^0+/, '').length < 7) return true
  if (text.startsWith('+') && digits.startsWith('0')) return true
  if (/(\d)\1{6,}$/.test(digits)) return true
  if (/(?:0123456789|1234567890|123456789|987654321)/.test(digits)) return true
  // Pakistani mobiles start 030–034 (or 0355); 035x–039x numbers do not exist.
  const local = digits.replace(/^(?:0092|92)(?=3\d{9}$)/, '0')
  if (/^03\d{9}$/.test(local) && !/^03(?:[0-4]|55)/.test(local)) return true
  // A Pakistani mobile typed after +90, +91, +93… (those countries' mobiles never start with 3).
  if (text.startsWith('+') && /^9[013-9](?:3[0-4]\d|355)\d{7}$/.test(digits)) return true
  return false
}

function sanitizeLeadPhone(rawValue) {
  const raw = normalizeEasternDigits(scalarToString(rawValue))
  if (!raw) return ''
  if (/[$€£¥₨%]|\d,\d{3}|\b(?:lac|lakh|crore|cr|million|pkr|usd|rs)\b/i.test(raw)) return ''
  const cleaned = raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/^(?:p|tel|phone|whatsapp|wa|mob|mobile|call|ph|no|number)\s*[:#-]*\s*/i, '')
    .replace(/(\d)[./](\d)/g, '$1-$2')
    .replace(/\s+/g, ' ')
    .trim()

  if (isValidLeadPhone(cleaned)) return cleaned

  const candidateMatches = cleaned.match(/\+?\d[\d()\-\s.]{5,18}\d/g) || []
  for (const match of candidateMatches) {
    const normalizedCandidate = match.replace(/(\d)[./](\d)/g, '$1-$2').replace(/\s+/g, ' ').trim()
    if (isValidLeadPhone(normalizedCandidate)) return normalizedCandidate
  }

  const digitsOnly = cleaned.replace(/\D/g, '')
  if (digitsOnly.length >= 10 && digitsOnly.length <= 15 && !/[a-z]/i.test(cleaned)) {
    const prefixed = cleaned.trim().startsWith('+') ? `+${digitsOnly}` : digitsOnly
    if (isValidLeadPhone(prefixed)) return prefixed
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
    const strippedNoLabel = normalizedKey.replace(/^nolabel/, '')
    if (exactPhoneAliases.has(normalizedKey) || (strippedNoLabel && exactPhoneAliases.has(strippedNoLabel))) {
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
    if (excludedExactMetadataKeys.has(normalizedKey)) continue
    if (normalizedKey.includes('email') && String(value).includes('@') && !/\d{7,}/.test(normalizeEasternDigits(value))) continue
    if (/(?:calltime|contacttime|besttime|preferredtime)/.test(normalizedKey) && !/\d{7,}/.test(normalizeEasternDigits(value).replace(/\D/g, ''))) continue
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
    if (nonPhoneKeySubstrings.some((marker) => normalizedKey.includes(marker))) continue
    if (/(?:بجٹ|ولا|پیشہ|مقصد|تیار)/.test(key)) continue
    if (String(value).includes('@') && !/\d{10,}/.test(normalizeEasternDigits(value).replace(/\D/g, ''))) continue
    const sanitized = sanitizeLeadPhone(value)
    const digits = sanitized.replace(/\D/g, '')
    if (isValidLeadPhone(sanitized) && digits.length >= 10 && digits.length <= 15) {
      return { phone: sanitized, matchedKey: key }
    }
  }

  return { phone: rawFallback, matchedKey: rawFallbackKey }
}

function isBudgetDerivedPhone(phone, budget, customFields) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return false
  if (/^(?:1000050000|50000100000|100000250000)$/.test(digits)) return true
  const budgetDigits = String(budget || '').replace(/\D/g, '')
  if (budgetDigits.length >= 7 && digits === budgetDigits) return true
  if (customFields && typeof customFields === 'object') {
    for (const [k, v] of Object.entries(customFields)) {
      if (/budget|price|amount|بجٹ/i.test(k)) {
        const cfDigits = String(v || '').replace(/\D/g, '')
        if (cfDigits.length >= 7 && digits === cfDigits) return true
      }
    }
  }
  return false
}

function resolveLeadPhone(lead) {
  if (!lead || typeof lead !== 'object') return ''
  const direct = String(lead.phone || '').trim()
  if (direct && !isBudgetDerivedPhone(direct, lead.budget, lead.customFields)) return direct
  if (lead.customFields && typeof lead.customFields === 'object') {
    const { phone } = extractPhoneFromBody(lead.customFields)
    if (phone && isValidLeadPhone(phone) && !isBudgetDerivedPhone(phone, lead.budget, lead.customFields)) return phone
    const unverified = String(lead.customFields['Unverified phone'] || '').trim()
    if (unverified && /\d{5,}/.test(unverified) && !/^<test lead/i.test(unverified)) return unverified
  }
  const messageText = String(lead.message || '').trim()
  if (messageText) {
    const sanitized = sanitizeLeadPhone(messageText)
    const digits = sanitized.replace(/\D/g, '')
    if (isValidLeadPhone(sanitized) && digits.length >= 10 && digits.length <= 15 && /^(?:\+?92|0092|03)/.test(sanitized.replace(/[\s()-]/g, ''))) {
      return sanitized
    }
  }
  return ''
}

function formatMetaAnswerValue(value) {
  const text = scalarToString(value)
  if (!text) return ''
  return /https?:\/\/|@/i.test(text) ? text : text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
}

function extractBudgetFromBody(body) {
  const entries = flattenIncomingPayload(body)
  for (const [key, value] of entries) {
    if (!value) continue
    const norm = normalizeFieldName(key)
    if (['budget', 'estimatedbudget', 'yourbudget', 'plannedbudget', 'budgetrange', 'whatisyourbudgetrange'].includes(norm)) {
      return formatMetaAnswerValue(value)
    }
  }
  for (const [key, value] of entries) {
    if (!value) continue
    const norm = normalizeFieldName(key)
    if (norm.includes('budget') || key.includes('بجٹ')) {
      return formatMetaAnswerValue(value)
    }
  }
  return ''
}

function extractPropertyTypeFromBody(body) {
  const entries = flattenIncomingPayload(body)
  const exactAliases = new Set([
    'propertytype', 'property', 'ourvillas', 'sbdvillas', 'villatype',
    'villadetails', 'villaselection', 'selectvilla', 'villa', 'plotsize', 'unittype',
    'whichvillayouintressted', 'whichvillasizeareyouinterestedin', 'whichvillawouldyouliketopurchase',
    'whattypeofpropertyareyouinterestedin',
  ])
  for (const [key, value] of entries) {
    if (!value) continue
    const norm = normalizeFieldName(key)
    if (exactAliases.has(norm)) {
      return formatMetaAnswerValue(value)
    }
  }
  for (const [key, value] of entries) {
    if (!value) continue
    const norm = normalizeFieldName(key)
    if (
      norm.includes('villasize')
      || norm.includes('whichvilla')
      || norm.includes('typeofproperty')
      || norm.includes('propertytype')
      || norm.includes('plotsize')
      || key.includes('کون_سا_ولا')
      || key.includes('کون سا ولا')
    ) {
      return formatMetaAnswerValue(value)
    }
  }
  return ''
}

function maskDiagnosticValue(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  if (/^<test lead/i.test(text)) return text
  const digits = text.replace(/\D/g, '')
  if (digits.length >= 5) {
    return text.replace(/\d/g, 'X')
  }
  return `[len:${text.length}]`
}

async function repairMissingLeadPhones() {
  const report = {
    ranAt: new Date().toISOString(),
    customFieldsChecked: 0,
    customFieldsRepaired: 0,
    budgetOrPropertyBackfilled: 0,
    metaMissingCount: 0,
    metaConnectionsCount: 0,
    metaGraphRepaired: 0,
    observedFieldNames: [],
    observedCustomFieldKeys: [],
    observedFormQuestions: [],
    missingByProjectAndForm: [],
    pageForms: [],
    errors: [],
  }
  const fieldNamesSet = new Set()
  const customKeysSet = new Set()
  const formQuestionsMap = new Map()
  const missingGroupMap = new Map()

  try {
    const possibleFalsePhones = await Lead.find({
      phone: { $nin: ['', null] },
    }).select('_id phone budget customFields').limit(500).lean()

    if (possibleFalsePhones.length) {
      const clearOps = []
      for (const lead of possibleFalsePhones) {
        if (isBudgetDerivedPhone(lead.phone, lead.budget, lead.customFields)) {
          clearOps.push({
            updateOne: {
              filter: { _id: lead._id },
              update: { $set: { phone: '' } },
            },
          })
        }
      }
      if (clearOps.length) {
        await Lead.bulkWrite(clearOps, { ordered: false })
      }
    }

    const budgetPropertyCandidates = await Lead.find({
      customFields: { $exists: true, $ne: null },
      $or: [
        { budget: '' }, { budget: null }, { budget: { $exists: false } },
        { propertyType: '' }, { propertyType: null }, { propertyType: { $exists: false } },
      ],
    }).select('_id budget propertyType customFields').limit(500).lean()

    if (budgetPropertyCandidates.length) {
      const bpOps = []
      for (const lead of budgetPropertyCandidates) {
        if (!lead.customFields || typeof lead.customFields !== 'object') continue
        const setUpdate = {}
        if (!String(lead.budget || '').trim()) {
          const extractedBudget = extractBudgetFromBody(lead.customFields)
          if (extractedBudget) setUpdate.budget = extractedBudget
        }
        if (!String(lead.propertyType || '').trim()) {
          const extractedProp = extractPropertyTypeFromBody(lead.customFields)
          if (extractedProp) setUpdate.propertyType = extractedProp
        }
        if (Object.keys(setUpdate).length > 0) {
          bpOps.push({
            updateOne: {
              filter: { _id: lead._id },
              update: { $set: setUpdate },
            },
          })
        }
      }
      if (bpOps.length) {
        await Lead.bulkWrite(bpOps, { ordered: false })
        report.budgetOrPropertyBackfilled = bpOps.length
      }
    }

    const candidates = await Lead.find({
      $or: [{ phone: '' }, { phone: null }, { phone: { $exists: false } }],
    }).select('_id phone customFields propertyType budget message').limit(500).lean()

    report.customFieldsChecked = candidates.length
    if (candidates.length) {
      const operations = []
      for (const candidate of candidates) {
        if (candidate.customFields && typeof candidate.customFields === 'object') {
          for (const k of Object.keys(candidate.customFields)) customKeysSet.add(k)
        }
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
        report.customFieldsRepaired = operations.length
      }
    }

    const metaMissing = await Lead.find({
      metaLeadId: { $nin: [null, ''] },
      $or: [{ phone: '' }, { phone: null }, { phone: { $exists: false } }],
    }).select('_id metaLeadId metaPageId metaFormId projectId projectName customFields budget propertyType').limit(200).lean()

    report.metaMissingCount = metaMissing.length

    for (const lead of metaMissing) {
      const groupKey = `${lead.projectName || lead.projectId || 'unknown'}::${lead.metaFormId || 'none'}`
      const existing = missingGroupMap.get(groupKey) || {
        projectName: lead.projectName || String(lead.projectId || ''),
        metaFormId: lead.metaFormId || '',
        metaPageId: lead.metaPageId || '',
        count: 0,
        phoneLikeValues: [],
      }
      existing.count += 1
      const cf = lead.customFields || {}
      for (const [k, v] of Object.entries(cf)) {
        if (/phone|whatsapp|mobile|contact|number|tel|rabta/i.test(k) && v) {
          const masked = `${k}: ${maskDiagnosticValue(v)}`
          if (!existing.phoneLikeValues.includes(masked) && existing.phoneLikeValues.length < 5) {
            existing.phoneLikeValues.push(masked)
          }
        }
      }
      missingGroupMap.set(groupKey, existing)
    }

    if (metaMissing.length) {
      const MetaConnection = require('../../models/MetaConnection.model')
      const { decryptToken } = require('../integrations/meta.crypto')
      const { graphRequest } = require('../integrations/meta.graph')

      const connections = await MetaConnection.find({}).select('+encryptedAccessToken').lean()
      report.metaConnectionsCount = connections.length

      for (const conn of connections) {
        if (!conn.encryptedAccessToken || !conn.pageId) continue
        try {
          const token = decryptToken(conn.encryptedAccessToken)
          const formsRes = await graphRequest(`${encodeURIComponent(conn.pageId)}/leadgen_forms?fields=id,name,status,created_time,questions&limit=25`, token)
          report.pageForms.push({
            projectId: String(conn.projectId || ''),
            pageId: conn.pageId,
            pageName: conn.pageName || '',
            status: conn.status,
            forms: (formsRes?.data || []).map((f) => ({
              id: f.id,
              name: f.name,
              status: f.status,
              createdTime: f.created_time,
              hasPhoneQuestion: Array.isArray(f.questions) && f.questions.some((q) => q.type === 'PHONE' || /phone|mobile|whatsapp|contact|number/i.test(String(q.key || '') + ' ' + String(q.label || ''))),
              questions: (f.questions || []).map((q) => ({ key: q.key, type: q.type, label: q.label })),
            })),
          })
        } catch (connErr) {
          report.errors.push(`Page ${conn.pageId} forms error: ${connErr.message}`)
        }
      }

      const checkedFormIds = new Set()

      for (const lead of metaMissing) {
        try {
          const connection = connections.find((item) => item.status === 'active' && String(item.projectId) === String(lead.projectId) && (!lead.metaPageId || item.pageId === lead.metaPageId))
            || connections.find((item) => String(item.projectId) === String(lead.projectId))
            || connections.find((item) => lead.metaPageId && item.pageId === lead.metaPageId)
          if (!connection?.encryptedAccessToken) {
            report.errors.push(`No MetaConnection for project ${lead.projectName || lead.projectId} (page ${lead.metaPageId || 'unknown'})`)
            continue
          }
          const accessToken = decryptToken(connection.encryptedAccessToken)

          if (lead.metaFormId && !checkedFormIds.has(lead.metaFormId)) {
            checkedFormIds.add(lead.metaFormId)
            try {
              const formInfo = await graphRequest(`${encodeURIComponent(lead.metaFormId)}?fields=id,name,questions`, accessToken)
              formQuestionsMap.set(lead.metaFormId, {
                formId: lead.metaFormId,
                formName: formInfo?.name || '',
                questions: (formInfo?.questions || []).map((q) => ({ key: q.key, type: q.type, label: q.label })),
              })
            } catch (formErr) {
              report.errors.push(`Form ${lead.metaFormId} inspect error: ${formErr.message}`)
            }
          }

          const metaLead = await graphRequest(`${encodeURIComponent(lead.metaLeadId)}?fields=id,created_time,ad_id,form_id,field_data`, accessToken)
          const payload = {}
          for (const field of metaLead?.field_data || []) {
            if (field?.name) fieldNamesSet.add(field.name)
            const rawValues = field.values !== undefined ? field.values : field.value
            const value = Array.isArray(rawValues)
              ? rawValues.map((item) => (item === undefined || item === null ? '' : String(item).trim())).filter(Boolean).join(', ')
              : rawValues
            if (value !== undefined && value !== null && (String(value).trim() !== '' || !(field.name in payload))) {
              payload[field.name] = value
            }
          }

          const { phone: extractedPhone } = extractPhoneFromBody(payload)
          const extraCustom = { ...(lead.customFields || {}) }
          let customChanged = false
          for (const [k, v] of Object.entries(payload)) {
            const norm = normalizeFieldName(k)
            if (['name', 'fullname', 'email', 'emailaddress'].includes(norm)) continue
            if (/^<test lead/i.test(String(v || '').trim()) && ['phone', 'phonenumber'].includes(norm)) continue
            if (v !== undefined && v !== null && String(v).trim() !== '' && !(k in extraCustom)) {
              extraCustom[k] = v
              customChanged = true
            }
          }

          const updateFields = {}
          if (extractedPhone && isValidLeadPhone(extractedPhone)) {
            updateFields.phone = extractedPhone
          }
          if (!String(lead.budget || '').trim()) {
            const extractedBudget = extractBudgetFromBody(payload)
            if (extractedBudget) updateFields.budget = extractedBudget
          }
          if (!String(lead.propertyType || '').trim()) {
            const extractedProp = extractPropertyTypeFromBody(payload)
            if (extractedProp) updateFields.propertyType = extractedProp
          }
          if (customChanged) {
            updateFields.customFields = extraCustom
          }
          if (Object.keys(updateFields).length > 0) {
            await Lead.updateOne(
              { _id: lead._id },
              { $set: updateFields },
            )
            if (updateFields.phone) report.metaGraphRepaired += 1
          }
        } catch (err) {
          if (report.errors.length < 10) {
            report.errors.push(`Lead ${lead.metaLeadId}: ${err.message}`)
          }
        }
      }
    }
  } catch (error) {
    console.error('Lead phone repair warning:', error.message)
    report.errors.push(error.message)
  }

  report.observedFieldNames = [...fieldNamesSet]
  report.observedCustomFieldKeys = [...customKeysSet]
  report.observedFormQuestions = [...formQuestionsMap.values()]
  report.missingByProjectAndForm = [...missingGroupMap.values()]
  lastPhoneRepairReport = report
  return report.customFieldsRepaired + report.metaGraphRepaired
}

module.exports = {
  exactPhoneAliases,
  extractBudgetFromBody,
  extractPhoneFromBody,
  extractPropertyTypeFromBody,
  flattenIncomingPayload,
  getLastPhoneRepairReport,
  isFakePhone,
  isValidLeadPhone,
  normalizeEasternDigits,
  normalizeFieldName,
  repairMissingLeadPhones,
  resolveLeadPhone,
  sanitizeLeadPhone,
}
