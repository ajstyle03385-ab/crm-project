const express = require('express')
const { requireAdmin } = require('../auth/auth.middleware')
const { createAssistant, deleteAssistant, listAssistants, updateAssistant, unassignAllAssistantLeads } = require('./user.controller')

const router = express.Router()
router.use(requireAdmin)
router.get('/', listAssistants)
router.post('/refresh-old-versions', require('./user.refresh').refreshOldVersions)
router.get('/:id/performance', require('./user.performance').assistantPerformance)
router.post('/', createAssistant)
router.patch('/:id', updateAssistant)
router.post('/:id/unassign-leads', unassignAllAssistantLeads)
router.delete('/:id', deleteAssistant)

module.exports = router
