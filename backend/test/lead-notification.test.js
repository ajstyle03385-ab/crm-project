const test = require('node:test')
const assert = require('node:assert/strict')
const User = require('../src/models/User.model')
const Setting = require('../src/models/Setting.model')
const emailService = require('../src/modules/auth/email.service')
const { notifyNewLead, notifyLeadAssigned, buildLeadDetailsHtml } = require('../src/modules/leads/lead.notification')

test('buildLeadDetailsHtml formats lead properties into table rows', () => {
  const lead = {
    name: 'Muhammad Farhan',
    phone: '03001234567',
    email: 'farhan@example.com',
    projectName: 'Grand City Villas',
    propertyType: '5 Marla Villa',
    budget: '1.5 Crore',
    source: 'Meta Ads',
    message: 'Interested in booking installment plan',
    createdAt: new Date('2026-09-05T12:00:00Z'),
  }

  const html = buildLeadDetailsHtml(lead)
  assert.ok(html.includes('Muhammad Farhan'))
  assert.ok(html.includes('03001234567'))
  assert.ok(html.includes('farhan@example.com'))
  assert.ok(html.includes('Grand City Villas'))
  assert.ok(html.includes('5 Marla Villa'))
  assert.ok(html.includes('1.5 Crore'))
  assert.ok(html.includes('Meta Ads'))
  assert.ok(html.includes('Interested in booking installment plan'))
})

test('notifyNewLead sends email to assistant with email and to admin', async () => {
  const sentEmails = []
  const originalSendEmail = emailService.sendEmail
  const originalUserFindById = User.findById
  const originalUserFindOne = User.findOne

  emailService.sendEmail = async (params) => {
    sentEmails.push(params)
    return { id: 'email-123' }
  }

  User.findById = async (id) => {
    if (id === 'assistant-1') {
      return { id: 'assistant-1', name: 'Sara Ahmed', username: 'sara', email: 'sara@example.com' }
    }
    return null
  }

  User.findOne = async () => null

  const originalAdminEmail = process.env.ADMIN_EMAIL
  process.env.ADMIN_EMAIL = 'admin@nexora.com'

  try {
    const lead = {
      name: 'Usman Ali',
      phone: '03211234567',
      email: 'usman@example.com',
      projectName: 'DHA Phase 9',
      source: 'Website',
      createdAt: new Date(),
    }

    const settings = {
      notifyNewLead: true,
      notifyAdminNewLead: true,
    }

    await notifyNewLead({ lead, assistantId: 'assistant-1', settings })

    assert.equal(sentEmails.length, 2)
    // 1. Assistant email
    const assistantEmail = sentEmails.find((e) => e.to === 'sara@example.com')
    assert.ok(assistantEmail, 'Assistant email should be sent')
    assert.ok(assistantEmail.subject.includes('Usman Ali'))
    assert.ok(assistantEmail.html.includes('Sara Ahmed'))

    // 2. Admin email
    const adminEmail = sentEmails.find((e) => e.to === 'admin@nexora.com')
    assert.ok(adminEmail, 'Admin email should be sent')
    assert.ok(adminEmail.subject.includes('Usman Ali'))
    assert.ok(adminEmail.html.includes('Sara Ahmed (@sara)'))
  } finally {
    emailService.sendEmail = originalSendEmail
    User.findById = originalUserFindById
    User.findOne = originalUserFindOne
    process.env.ADMIN_EMAIL = originalAdminEmail
  }
})

test('notifyLeadAssigned sends assignment email to assistant', async () => {
  const originalSettings = Setting.findOne
  Setting.findOne = async () => ({ notifyNewLead: true })
  const sentEmails = []
  const originalSendEmail = emailService.sendEmail
  const originalUserFindById = User.findById

  emailService.sendEmail = async (params) => {
    sentEmails.push(params)
    return { id: 'email-456' }
  }

  User.findById = async (id) => {
    if (id === 'assistant-2') {
      return { id: 'assistant-2', name: 'Bilal Tariq', username: 'bilal', email: 'bilal@example.com' }
    }
    return null
  }

  try {
    const lead = {
      name: 'Ayesha Khan',
      phone: '03331234567',
      projectName: 'Bahria Town Heights',
      createdAt: new Date(),
    }

    await notifyLeadAssigned({ lead, assistantId: 'assistant-2' })

    assert.equal(sentEmails.length, 1)
    assert.equal(sentEmails[0].to, 'bilal@example.com')
    assert.ok(sentEmails[0].subject.includes('Lead Assigned: Ayesha Khan'))
    assert.ok(sentEmails[0].html.includes('Bilal Tariq'))
  } finally {
    emailService.sendEmail = originalSendEmail
    User.findById = originalUserFindById
    Setting.findOne = originalSettings
  }
})
