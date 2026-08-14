const express = require('express')
const { createLead } = require('../leads/lead.controller')
const { webhookLimiter } = require('../../middleware/security')
const { requireAdmin } = require('../auth/auth.middleware')
const { getMetaConnection, receiveMetaWebhook, removeMetaConnection, saveMetaConnection, verifyMetaWebhook } = require('./meta.controller')

const router = express.Router()

router.post('/leads/:integrationToken', webhookLimiter, createLead)
router.get('/meta/webhook', verifyMetaWebhook)
router.post('/meta/webhook', webhookLimiter, receiveMetaWebhook)
router.get('/meta/projects/:projectId', requireAdmin, getMetaConnection)
router.put('/meta/projects/:projectId', requireAdmin, saveMetaConnection)
router.delete('/meta/projects/:projectId/:connectionId', requireAdmin, removeMetaConnection)

module.exports = router
