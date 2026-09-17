const express = require('express')
const {
  getPublicKeyHandler,
  streamNotificationsHandler,
  subscribeDeviceHandler,
  testPushHandler,
} = require('./notification.controller')

const router = express.Router()

router.get('/vapid-public-key', getPublicKeyHandler)
router.post('/subscribe-device', subscribeDeviceHandler)
router.post('/test-push', testPushHandler)
router.get('/stream', streamNotificationsHandler)

module.exports = router
