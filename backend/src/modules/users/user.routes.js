const express = require('express')
const { requireAdmin } = require('../auth/auth.middleware')
const { createAssistant, deleteAssistant, listAssistants, updateAssistant } = require('./user.controller')

const router = express.Router()
router.use(requireAdmin)
router.get('/', listAssistants)
router.post('/', createAssistant)
router.patch('/:id', updateAssistant)
router.delete('/:id', deleteAssistant)

module.exports = router
