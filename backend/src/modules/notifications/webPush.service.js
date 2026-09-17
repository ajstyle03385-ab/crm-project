const webpush = require('web-push')
const mongoose = require('mongoose')
const Setting = require('../../models/Setting.model')
const DeviceSubscription = require('../../models/DeviceSubscription.model')

let vapidConfigured = false
let cachedPublicKey = ''

async function ensureVapidConfig() {
  if (vapidConfigured) return cachedPublicKey

  let publicKey = process.env.VAPID_PUBLIC_KEY || ''
  let privateKey = process.env.VAPID_PRIVATE_KEY || ''

  if (!publicKey || !privateKey) {
    if (mongoose.connection.readyState !== 1) return ''
    let setting = await Setting.findOne({ key: 'crm' }).select('+vapidPrivateKey').catch(() => null)
    if (setting?.vapidPublicKey && setting?.vapidPrivateKey) {
      publicKey = setting.vapidPublicKey
      privateKey = setting.vapidPrivateKey
    } else {
      const generated = webpush.generateVAPIDKeys()
      publicKey = generated.publicKey
      privateKey = generated.privateKey

      await Setting.findOneAndUpdate(
        { key: 'crm' },
        { $set: { vapidPublicKey: publicKey, vapidPrivateKey: privateKey } },
        { upsert: true, new: true },
      ).catch((err) => console.error('Failed to save VAPID keys:', err.message))
    }
  }

  const subject = process.env.VAPID_SUBJECT || 'mailto:notifications@crm.local'
  webpush.setVapidDetails(subject, publicKey, privateKey)
  cachedPublicKey = publicKey
  vapidConfigured = true
  return cachedPublicKey
}

async function getVapidPublicKey() {
  return ensureVapidConfig()
}

async function sendPushNotification(subscriptionDoc, payload) {
  try {
    await ensureVapidConfig()
    const pushSubscription = {
      endpoint: subscriptionDoc.endpoint,
      keys: {
        p256dh: subscriptionDoc.keys.p256dh,
        auth: subscriptionDoc.keys.auth,
      },
    }

    const payloadString = typeof payload === 'string' ? payload : JSON.stringify(payload)
    await webpush.sendNotification(pushSubscription, payloadString)

    await DeviceSubscription.updateOne(
      { _id: subscriptionDoc._id },
      { $set: { lastNotifiedAt: new Date(), isActive: true } },
    ).catch(() => {})
    return true
  } catch (error) {
    if (error.statusCode === 410 || error.statusCode === 404) {
      // Subscription has expired or been unsubscribed by user
      await DeviceSubscription.deleteOne({ _id: subscriptionDoc._id }).catch(() => {})
    } else {
      console.error(`WebPush delivery error for device ${subscriptionDoc.deviceId}:`, error.message)
    }
    return false
  }
}

async function sendPushToRole(role, payload) {
  try {
    if (mongoose.connection.readyState !== 1) return []
    const roles = Array.isArray(role) ? role : [role]
    const subscriptions = await DeviceSubscription.find({ role: { $in: roles }, isActive: true })
    const results = await Promise.allSettled(subscriptions.map((sub) => sendPushNotification(sub, payload)))
    return results
  } catch (error) {
    console.error(`Failed to send push to role ${role}:`, error.message)
    return []
  }
}

async function sendPushToUser(userId, payload) {
  try {
    if (!userId || mongoose.connection.readyState !== 1) return []
    const subscriptions = await DeviceSubscription.find({ userId: String(userId), isActive: true })
    const results = await Promise.allSettled(subscriptions.map((sub) => sendPushNotification(sub, payload)))
    return results
  } catch (error) {
    console.error(`Failed to send push to user ${userId}:`, error.message)
    return []
  }
}

async function sendPushToDevice(deviceId, payload) {
  try {
    if (!deviceId || mongoose.connection.readyState !== 1) return false
    const subscription = await DeviceSubscription.findOne({ deviceId, isActive: true })
    if (!subscription) return false
    return sendPushNotification(subscription, payload)
  } catch (error) {
    console.error(`Failed to send push to device ${deviceId}:`, error.message)
    return false
  }
}

module.exports = {
  ensureVapidConfig,
  getVapidPublicKey,
  sendPushNotification,
  sendPushToDevice,
  sendPushToRole,
  sendPushToUser,
}
