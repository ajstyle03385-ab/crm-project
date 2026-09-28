const express = require('express')
const { requireAdmin } = require('../auth/auth.middleware')
const { archiveLead, assignLead, createLead, listArchivedLeads, listLeads, permanentlyDeleteLead, restoreLead, updateLeadStatus, updateLeadFollowUp, updateLeadActivity, updateLeadTask } = require('./lead.controller')

const router = express.Router()
const { listLeadPage, leadListOptions, getLead } = require('./lead.query')

router.post('/', requireAdmin, createLead)
router.get('/', requireAdmin, listLeads)
router.get('/archived/list', requireAdmin, listArchivedLeads)
router.get('/page', requireAdmin, listLeadPage)
router.get('/options', requireAdmin, leadListOptions)
router.get('/:id/details', requireAdmin, getLead)
router.patch('/:id/status', requireAdmin, updateLeadStatus)
router.post('/:id/status', requireAdmin, updateLeadStatus)
router.patch('/:id/follow-up', requireAdmin, updateLeadFollowUp)
router.patch('/:id/activity', requireAdmin, updateLeadActivity)
router.patch('/:id/assign', requireAdmin, assignLead)
router.patch('/:id/task', requireAdmin, updateLeadTask)
router.patch('/:id/archive', requireAdmin, archiveLead)
router.patch('/:id/restore', requireAdmin, restoreLead)
router.delete('/:id/permanent', requireAdmin, permanentlyDeleteLead)

module.exports = router
