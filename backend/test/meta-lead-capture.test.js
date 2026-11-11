const test = require('node:test')
const assert = require('node:assert/strict')
const Lead = require('../src/models/Lead.model')
const Setting = require('../src/models/Setting.model')
const User = require('../src/models/User.model')
const Project = require('../src/models/Project.model')
const { createLead } = require('../src/modules/leads/lead.controller')
const { extractPhoneFromBody, resolveLeadPhone, sanitizeLeadPhone } = require('../src/modules/leads/lead.phone')

// Capture tests have no eligible agents. Stub the database lease now acquired
// for every automatic-assignment request; locking itself has dedicated tests.
test.beforeEach((t) => {
  t.mock.method(Setting, 'findOneAndUpdate', () => ({
    select: async () => ({ _id: 'test-settings' }),
  }))
  t.mock.method(Setting, 'updateOne', async () => ({ matchedCount: 1 }))
})

function responseRecorder() {
  return {
    statusCode: 200,
    payload: null,
    status(code) { this.statusCode = code; return this },
    json(payload) { this.payload = payload; return this },
  }
}

test('captures a Meta lead with one contact method and preserves Page/Form/Ad IDs', async () => {
  const originals = { leadFindOne: Lead.findOne, leadCreate: Lead.create, projectDistinct: Project.distinct, settingFindOne: Setting.findOne, userFind: User.find }
  let createdLead
  Lead.findOne = async () => null
  Lead.create = async (lead) => { createdLead = lead; return { id: 'crm-lead-1' } }
  Setting.findOne = async () => null
  Project.distinct = async () => []
  User.find = () => ({ select() { return this }, async sort() { return [] } })
  const request = {
    body: { full_name: 'Test Person', phone_number: '+923001234567', metaLeadId: 'meta-1', metaPageId: 'page-1', metaFormId: 'form-1', metaAdId: 'ad-1', metaCreatedAt: '2026-08-24T10:00:00+0000', metaRecoverySource: 'reconciliation' },
    params: {},
    integrationProject: { id: 'project-1', _id: 'project-1', name: 'AJ Style', slug: 'aj-style' },
    externalIntegration: true,
    leadSource: 'Meta Lead Ads',
    is: () => false,
  }
  const response = responseRecorder()
  try {
    await createLead(request, response, (error) => { throw error })
    assert.equal(response.statusCode, 200)
    assert.equal(createdLead.name, 'Test Person')
    assert.equal(createdLead.email, '')
    assert.equal(createdLead.metaPageId, 'page-1')
    assert.equal(createdLead.metaFormId, 'form-1')
    assert.equal(createdLead.metaAdId, 'ad-1')
    assert.equal(createdLead.metaCreatedAt.toISOString(), '2026-08-24T10:00:00.000Z')
    assert.equal(createdLead.metaRecoverySource, 'reconciliation')
  } finally {
    Lead.findOne = originals.leadFindOne
    Lead.create = originals.leadCreate
    Setting.findOne = originals.settingFindOne
    Project.distinct = originals.projectDistinct
    User.find = originals.userFind
  }
})

test('keeps distinct Meta Lead IDs even when contact details are identical', async () => {
  const originals = { leadFindOne: Lead.findOne, leadCreate: Lead.create, projectDistinct: Project.distinct, settingFindOne: Setting.findOne, userFind: User.find }
  const createdLeads = []
  const duplicateChecks = []
  Lead.findOne = async (filter) => { duplicateChecks.push(filter); return null }
  Lead.create = async (lead) => { createdLeads.push(lead); return { id: `crm-lead-${createdLeads.length}` } }
  Setting.findOne = async () => null
  Project.distinct = async () => []
  User.find = () => ({ select() { return this }, async sort() { return [] } })
  const requestFor = (metaLeadId) => ({
    body: { full_name: 'Same Person', email: 'same@example.com', phone_number: '+923001234567', metaLeadId },
    params: {},
    integrationProject: { id: 'project-1', _id: 'project-1', name: 'AJ Style', slug: 'aj-style' },
    externalIntegration: true,
    leadSource: 'Meta Lead Ads',
    is: () => false,
  })
  try {
    await createLead(requestFor('meta-distinct-1'), responseRecorder(), (error) => { throw error })
    await createLead(requestFor('meta-distinct-2'), responseRecorder(), (error) => { throw error })
    assert.equal(createdLeads.length, 2)
    assert.deepEqual(createdLeads.map((lead) => lead.metaLeadId), ['meta-distinct-1', 'meta-distinct-2'])
    assert.deepEqual(duplicateChecks, [{ metaLeadId: 'meta-distinct-1' }, { metaLeadId: 'meta-distinct-2' }])
  } finally {
    Lead.findOne = originals.leadFindOne
    Lead.create = originals.leadCreate
    Setting.findOne = originals.settingFindOne
    Project.distinct = originals.projectDistinct
    User.find = originals.userFind
  }
})

test('does not lose an email-contactable Meta lead because its test phone is invalid', async () => {
  const originals = { leadFindOne: Lead.findOne, leadCreate: Lead.create, projectDistinct: Project.distinct, settingFindOne: Setting.findOne, userFind: User.find }
  let createdLead
  Lead.findOne = async () => null
  Lead.create = async (lead) => { createdLead = lead; return { id: 'crm-test-lead' } }
  Setting.findOne = async () => null
  Project.distinct = async () => []
  User.find = () => ({ select() { return this }, async sort() { return [] } })
  const request = {
    body: { full_name: 'Meta Test Lead', email: 'test@example.com', phone_number: '<test lead phone>', metaLeadId: 'meta-test-invalid-phone' },
    params: {},
    integrationProject: { id: 'project-1', _id: 'project-1', name: 'AJ Style', slug: 'aj-style' },
    externalIntegration: true,
    leadSource: 'Meta Lead Ads',
    is: () => false,
  }
  try {
    const response = responseRecorder()
    await createLead(request, response, (error) => { throw error })
    assert.equal(response.statusCode, 200)
    assert.equal(createdLead.phone, '')
    assert.equal(createdLead.email, 'test@example.com')
    assert.equal(createdLead.customFields['Unverified phone'], '<test lead phone>')
  } finally {
    Lead.findOne = originals.leadFindOne
    Lead.create = originals.leadCreate
    Setting.findOne = originals.settingFindOne
    Project.distinct = originals.projectDistinct
    User.find = originals.userFind
  }
})

test('captures a Meta lead even when Meta sends no name or contact method', async () => {
  const originals = { leadFindOne: Lead.findOne, leadCreate: Lead.create, projectDistinct: Project.distinct, settingFindOne: Setting.findOne, userFind: User.find }
  let createdLead
  Lead.findOne = async () => null
  Lead.create = async (lead) => { createdLead = lead; return { id: 'crm-any-meta-lead' } }
  Setting.findOne = async () => null
  Project.distinct = async () => []
  User.find = () => ({ select() { return this }, async sort() { return [] } })
  const request = {
    body: { metaLeadId: '1482728043695917', metaPageId: 'page-1', metaFormId: 'form-1', budget: '50 lac', property_type: 'Villa' },
    params: {},
    integrationProject: { id: 'project-1', _id: 'project-1', name: 'AJ Style', slug: 'aj-style' },
    externalIntegration: true,
    leadSource: 'Meta Lead Ads',
    is: () => false,
  }
  try {
    const response = responseRecorder()
    await createLead(request, response, (error) => { throw error })
    assert.equal(response.statusCode, 200)
    assert.equal(createdLead.name, 'Meta Lead 1482728043695917')
    assert.equal(createdLead.phone, '')
    assert.equal(createdLead.email, '')
    assert.equal(createdLead.budget, '50 lac')
    assert.equal(createdLead.propertyType, 'Villa')
  } finally {
    Lead.findOne = originals.leadFindOne
    Lead.create = originals.leadCreate
    Setting.findOne = originals.settingFindOne
    Project.distinct = originals.projectDistinct
    User.find = originals.userFind
  }
})

test('keeps non-Meta form submissions strict about email and phone', async () => {
  const response = responseRecorder()
  await createLead({ body: { name: 'Test Person', phone: '+923001234567' }, params: {}, is: () => false }, response, (error) => { throw error })
  assert.equal(response.statusCode, 400)
  assert.match(response.payload.message, /Name, email, phone/)
})

test('extracts SBD Villas phone numbers across Meta, Elementor, WhatsApp, and prefixed formats', async () => {
  assert.equal(sanitizeLeadPhone('p:+923001234567'), '+923001234567')
  assert.equal(sanitizeLeadPhone('\u202A+92 321 9876543\u202C'), '+92 321 9876543')
  assert.equal(extractPhoneFromBody({ phone: '', whatsapp_number: '0300-1122334' }).phone, '0300-1122334')
  assert.equal(extractPhoneFromBody({ 'No Label phone': '0333 4455667', 'No Label name': 'SBD Client' }).phone, '0333 4455667')
  assert.equal(extractPhoneFromBody({ what_is_your_phone_number: 'p:+923451234567' }).phone, '+923451234567')
  assert.equal(extractPhoneFromBody({ fields: { phone: { value: '0301-7654321' } } }).phone, '0301-7654321')
  assert.equal(resolveLeadPhone({ phone: '', customFields: { 'No Label field_2': '+92 300 5556677' } }), '+92 300 5556677')

  const originals = { leadFindOne: Lead.findOne, leadCreate: Lead.create, projectDistinct: Project.distinct, settingFindOne: Setting.findOne, userFind: User.find }
  let createdLead
  Lead.findOne = async () => null
  Lead.create = async (lead) => { createdLead = lead; return { id: 'sbd-villas-lead-1' } }
  Setting.findOne = async () => null
  Project.distinct = async () => []
  User.find = () => ({ select() { return this }, async sort() { return [] } })
  const request = {
    body: {
      'No Label name': 'SBD Villas Buyer',
      phone: '',
      'No Label whatsapp_number': '\u200ep:+92 300 9988776\u200e',
    },
    params: {},
    integrationProject: { id: 'project-sbd', _id: 'project-sbd', name: 'SBD Villas', slug: 'sbd-villas' },
    externalIntegration: true,
    leadSource: 'Connected Website',
    is: () => false,
  }
  try {
    const response = responseRecorder()
    await createLead(request, response, (error) => { throw error })
    assert.equal(response.statusCode, 200)
    assert.equal(createdLead.name, 'SBD Villas Buyer')
    assert.equal(createdLead.projectName, 'SBD Villas')
    assert.equal(createdLead.phone, '+92 300 9988776')
  } finally {
    Lead.findOne = originals.leadFindOne
    Lead.create = originals.leadCreate
    Setting.findOne = originals.settingFindOne
    Project.distinct = originals.projectDistinct
    User.find = originals.userFind
  }
})
