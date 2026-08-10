const express = require('express')
const { requireAdmin } = require('../auth/auth.middleware')
const { listSecurityEvents } = require('./security.controller')

const router = express.Router()
router.use(requireAdmin)
router.get('/events', listSecurityEvents)

module.exports = router
