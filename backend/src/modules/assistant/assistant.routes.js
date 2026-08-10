const express = require('express')
const { markWhatsAppContact, updateLeadActivity, updateLeadTask } = require('../leads/lead.controller')
const { requireAssistant } = require('./assistant.middleware')
const { getAssistantSettings, listAssignedLeads, login, logout, me, requireAssignedLead } = require('./assistant.controller')
const { loginLimiter } = require('../../middleware/security')

const router = express.Router()
router.post('/login', loginLimiter, login)
router.get('/me', requireAssistant, me)
router.post('/logout', requireAssistant, logout)
router.get('/leads', requireAssistant, listAssignedLeads)
router.get('/settings', requireAssistant, getAssistantSettings)
router.patch('/leads/:id/activity', requireAssistant, requireAssignedLead, updateLeadActivity)
router.patch('/leads/:id/task', requireAssistant, requireAssignedLead, updateLeadTask)
router.patch('/leads/:id/whatsapp', requireAssistant, requireAssignedLead, markWhatsAppContact)

module.exports = router
