const jwt = require('jsonwebtoken')
const DeviceSubscription = require('../../models/DeviceSubscription.model')
const User = require('../../models/User.model')
const { getAdminById } = require('../auth/admin.store')
const { getVapidPublicKey, sendPushToDevice } = require('./webPush.service')
const { addSseClient } = require('./notification.hub')

function parseAuthToken(token) {
  if (!token) return null
  try {
    return jwt.verify(token, process.env.JWT_SECRET)
  } catch {
    return null
  }
}

// Only a valid login cookie identifies the caller; never trusts role/userId sent by the client.
async function resolveAuthenticatedCaller(request) {
  const adminToken = request.cookies?.crm_admin_token
  if (adminToken) {
    const payload = parseAuthToken(adminToken)
    if (payload?.sub) {
      const admin = await getAdminById(payload.sub).catch(() => null)
      if (admin && admin.tokenVersion === payload.tokenVersion) {
        return { role: admin.role || 'admin', userId: admin.id, tokenVersion: admin.tokenVersion }
      }
    }
  }

  const assistantToken = request.cookies?.crm_assistant_token
  if (assistantToken) {
    const payload = parseAuthToken(assistantToken)
    if (payload?.sub) {
      const assistant = await User.findOne({ _id: payload.sub, role: 'agent', isActive: true }).catch(() => null)
      if (assistant && assistant.tokenVersion === payload.tokenVersion) {
        return { role: 'assistant', userId: assistant.id, tokenVersion: assistant.tokenVersion }
      }
    }
  }
  return null
}

async function getPublicKeyHandler(_request, response) {
  try {
    const publicKey = await getVapidPublicKey()
    return response.json({ success: true, publicKey })
  } catch (error) {
    return response.status(500).json({ success: false, message: error.message })
  }
}

async function subscribeDeviceHandler(request, response) {
  try {
    const { deviceId, endpoint, keys, deviceLabel } = request.body || {}
    if (!deviceId || !endpoint || !keys?.p256dh || !keys?.auth) {
      return response.status(400).json({ success: false, message: 'Valid deviceId, endpoint, and keys are required' })
    }

    // Devices receive lead names and numbers by push: only a signed-in user can register one, as themself.
    const caller = await resolveAuthenticatedCaller(request)
    if (!caller) return response.status(401).json({ success: false, message: 'Please sign in before enabling notifications on this device' })
    const { role, userId } = caller

    const userAgent = request.headers['user-agent'] || ''

    const subscription = await DeviceSubscription.findOneAndUpdate(
      { $or: [{ endpoint }, { deviceId }] },
      {
        deviceId,
        endpoint,
        keys: {
          p256dh: keys.p256dh,
          auth: keys.auth,
        },
        role,
        userId: String(userId),
        deviceLabel: deviceLabel || (userAgent.includes('Mobile') ? 'Mobile Chrome' : 'Desktop Chrome'),
        userAgent,
        isActive: true,
      },
      { upsert: true, new: true, runValidators: true },
    )

    return response.json({
      success: true,
      message: 'This device has been remembered for notifications',
      device: {
        id: subscription.id,
        deviceId: subscription.deviceId,
        role: subscription.role,
        deviceLabel: subscription.deviceLabel,
      },
    })
  } catch (error) {
    return response.status(500).json({ success: false, message: error.message })
  }
}

async function testPushHandler(request, response) {
  try {
    const { deviceId } = request.body || {}
    if (!deviceId) {
      return response.status(400).json({ success: false, message: 'deviceId is required' })
    }

    const testPayload = {
      type: 'test_notification',
      title: '🔔 Test Notification Successful!',
      body: 'Your device is remembered. You will receive notifications for new leads, follow-ups, and overdue leads!',
      url: '/',
      tag: 'test-push-notification',
      icon: '/nawaz-logo.png',
      badge: '/nawaz-logo.png',
      timestamp: Date.now(),
    }

    const sent = await sendPushToDevice(deviceId, testPayload)
    if (!sent) {
      return response.status(404).json({ success: false, message: 'Unable to send push to this device. Please re-enable notifications.' })
    }

    return response.json({ success: true, message: 'Test notification sent successfully to your device' })
  } catch (error) {
    return response.status(500).json({ success: false, message: error.message })
  }
}

async function streamNotificationsHandler(request, response) {
  // The live stream carries lead names and phone numbers: it requires a valid login.
  const caller = await resolveAuthenticatedCaller(request)
  if (!caller) {
    return response.status(401).json({ success: false, message: 'Authentication required for notification stream' })
  }

  addSseClient({ ...caller, response })
}

module.exports = {
  getPublicKeyHandler,
  streamNotificationsHandler,
  subscribeDeviceHandler,
  testPushHandler,
}
