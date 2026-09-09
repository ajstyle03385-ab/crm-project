const express = require('express')
const { updateLeadActivity, updateLeadTask } = require('../leads/lead.controller')
const { requireAssistant } = require('./assistant.middleware')
const { getAssistantSettings, listAssignedLeads, login, logout, me, requireAssignedLead } = require('./assistant.controller')
const { loginLimiter } = require('../../middleware/security')
const { listLeadProjects, createAssistantLead } = require('./assistant-leads.controller')

const router = express.Router()
router.post('/login', loginLimiter, login)
router.get('/me', requireAssistant, me)
router.post('/logout', requireAssistant, logout)
router.get('/leads', requireAssistant, listAssignedLeads)
router.post('/leads', requireAssistant, createAssistantLead)
router.get('/projects', requireAssistant, listLeadProjects)
router.get('/settings', requireAssistant, getAssistantSettings)
router.patch('/leads/:id/activity', requireAssistant, requireAssignedLead, updateLeadActivity)
router.patch('/leads/:id/task', requireAssistant, requireAssignedLead, updateLeadTask)

module.exports = router
