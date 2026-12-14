const express = require('express')
const { requireAdmin } = require('../auth/auth.middleware')
const { listAdStatus } = require('./project.adStatus')
const { createProject, getProject, getProjectIntegration, listProjects, updateProject, deleteProject } = require('./project.controller')

const router = express.Router()

router.get('/', requireAdmin, listProjects)
router.get('/ad-status', requireAdmin, listAdStatus)
router.get('/:id/integration', requireAdmin, getProjectIntegration)
router.get('/:slug', getProject)
router.post('/', requireAdmin, createProject)
router.put('/:id', requireAdmin, updateProject)
router.delete('/:id', requireAdmin, deleteProject)

module.exports = router
