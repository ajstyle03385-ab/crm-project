const express = require('express')
const { requireAdmin } = require('../auth/auth.middleware')
const { archiveLead, assignLead, createLead, listArchivedLeads, listLeads, markWhatsAppContact, permanentlyDeleteLead, restoreLead, updateLeadStatus, updateLeadFollowUp, updateLeadActivity, updateLeadTask } = require('./lead.controller')
const { webhookLimiter } = require('../../middleware/security')

const router = express.Router()

router.post('/', webhookLimiter, createLead)
router.get('/', requireAdmin, listLeads)
router.get('/archived/list', requireAdmin, listArchivedLeads)
router.patch('/:id/status', requireAdmin, updateLeadStatus)
router.post('/:id/status', requireAdmin, updateLeadStatus)
router.patch('/:id/follow-up', requireAdmin, updateLeadFollowUp)
router.patch('/:id/activity', requireAdmin, updateLeadActivity)
router.patch('/:id/assign', requireAdmin, assignLead)
router.patch('/:id/whatsapp', requireAdmin, markWhatsAppContact)
router.patch('/:id/task', requireAdmin, updateLeadTask)
router.patch('/:id/archive', requireAdmin, archiveLead)
router.patch('/:id/restore', requireAdmin, restoreLead)
router.delete('/:id/permanent', requireAdmin, permanentlyDeleteLead)

module.exports = router
