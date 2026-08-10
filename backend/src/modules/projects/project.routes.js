const express = require('express')
const { requireAdmin } = require('../auth/auth.middleware')
const { createProject, getProject, getProjectIntegration, listProjects, updateProject, deleteProject } = require('./project.controller')

const router = express.Router()

router.get('/', requireAdmin, listProjects)
router.get('/:id/integration', requireAdmin, getProjectIntegration)
router.get('/:slug', getProject)
router.post('/', requireAdmin, createProject)
router.put('/:id', requireAdmin, updateProject)
router.delete('/:id', requireAdmin, deleteProject)

module.exports = router
