const express = require('express')
const { requireAdmin } = require('../auth/auth.middleware')
const { getPublicSettings, getSettings, updateSettings } = require('./setting.controller')

const router = express.Router()
router.get('/public', getPublicSettings)
router.use(requireAdmin)
router.get('/', getSettings)
router.put('/', updateSettings)

module.exports = router
