const express = require('express')
const { createLead, createPublicFormLead } = require('../leads/lead.controller')
const { webhookLimiter } = require('../../middleware/security')
const { verifyTurnstile } = require('../../middleware/turnstile')
const { requireAdmin } = require('../auth/auth.middleware')
const { getMetaConnection, receiveMetaWebhook, removeMetaConnection, saveMetaConnection, testMetaConnection, verifyMetaWebhook } = require('./meta.controller')

const router = express.Router()

router.post('/leads/:integrationToken', webhookLimiter, createLead)
router.post('/public/forms/:projectSlug', webhookLimiter, verifyTurnstile, createPublicFormLead)
router.get('/meta/webhook', verifyMetaWebhook)
router.post('/meta/webhook', webhookLimiter, receiveMetaWebhook)
router.get('/meta/projects/:projectId', requireAdmin, getMetaConnection)
router.put('/meta/projects/:projectId', requireAdmin, saveMetaConnection)
router.post('/meta/projects/:projectId/:connectionId/test', requireAdmin, testMetaConnection)
router.delete('/meta/projects/:projectId/:connectionId', requireAdmin, removeMetaConnection)

module.exports = router
