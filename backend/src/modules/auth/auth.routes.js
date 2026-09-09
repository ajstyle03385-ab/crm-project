const express = require('express')
const {
  updateAccount,
  changePassword,
  login,
  logout,
  me,
  requestPasswordReset,
  resetPassword,
  completeAccountSetup,
} = require('./auth.controller')
const { requireAdmin } = require('./auth.middleware')
const { loginLimiter } = require('../../middleware/security')

const router = express.Router()

router.post('/admin/login', loginLimiter, login)
router.get('/me', requireAdmin, me)
router.patch('/admin/account', requireAdmin, loginLimiter, updateAccount)
router.post('/logout', logout)
router.post('/admin/change-password', loginLimiter, changePassword)
router.post('/admin/forgot-password', loginLimiter, requestPasswordReset)
router.post('/admin/reset-password', loginLimiter, resetPassword)
router.post('/admin/complete-setup', requireAdmin, completeAccountSetup)

module.exports = router
