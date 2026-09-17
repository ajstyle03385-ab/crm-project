/* Web Push Client & Device Subscription Manager */
import { playNotificationSound } from './notificationSound'

const API_BASE = import.meta.env.VITE_API_URL?.replace(/\/$/, '') || (/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) ? `${window.location.protocol}//${window.location.hostname}:5000/api` : `${window.location.origin}/api`)

function urlB64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

export function getOrCreateDeviceId() {
  if (typeof window === 'undefined') return ''
  let deviceId = localStorage.getItem('crm_device_id')
  if (!deviceId) {
    deviceId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `device-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
    localStorage.setItem('crm_device_id', deviceId)
  }
  return deviceId
}

export function getDeviceLabel() {
  if (typeof navigator === 'undefined') return 'Web Browser'
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  const isAndroid = /Android/i.test(navigator.userAgent)
  const isWindows = /Windows/i.test(navigator.userAgent)
  const isMac = /Macintosh/i.test(navigator.userAgent)

  let os = 'Device'
  if (isAndroid) os = 'Android'
  else if (isWindows) os = 'Windows PC'
  else if (isMac) os = 'Mac'
  else if (isMobile) os = 'Mobile'

  const browser = navigator.userAgent.includes('Chrome') ? 'Chrome' : (navigator.userAgent.includes('Firefox') ? 'Firefox' : 'Browser')
  return `${os} · ${browser}`
}

export async function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null
  try {
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
    return registration
  } catch (err) {
    console.warn('Service Worker registration failed:', err)
    return null
  }
}

export function isDeviceNotificationSupported() {
  if (typeof window === 'undefined') return false
  return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window
}

export function isDeviceRemembered() {
  if (typeof window === 'undefined') return false
  return localStorage.getItem('crm_device_remembered') === 'true' && Notification.permission === 'granted'
}

/**
 * Subscribes this device to Web Push notifications.
 * Remembers the device in the backend database.
 */
export async function rememberAndSubscribeDevice({ role = 'admin', userId = '' } = {}) {
  if (!isDeviceNotificationSupported()) {
    throw new Error('Browser push notifications are not supported on this browser/device.')
  }

  // 1. Request Notification Permission
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error('Notification permission was denied. Please allow notifications in Chrome settings.')
  }

  // 2. Ensure Service Worker is registered
  const registration = await registerServiceWorker()
  if (!registration) {
    throw new Error('Failed to register Service Worker.')
  }

  // 3. Get VAPID Public Key from Backend
  const keyResponse = await fetch(`${API_BASE}/notifications/vapid-public-key`, {
    credentials: 'include',
  })
  const keyData = await keyResponse.json()
  if (!keyData.success || !keyData.publicKey) {
    throw new Error(keyData.message || 'Failed to retrieve notification public key from server.')
  }

  // 4. Subscribe to Push Manager
  const convertedVapidKey = urlB64ToUint8Array(keyData.publicKey)
  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: convertedVapidKey,
    })
  }

  // 5. Save device subscription in CRM Backend
  const deviceId = getOrCreateDeviceId()
  const rawSubscription = JSON.parse(JSON.stringify(subscription))
  const subscribeResponse = await fetch(`${API_BASE}/notifications/subscribe-device`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId,
      endpoint: rawSubscription.endpoint,
      keys: rawSubscription.keys,
      role,
      userId,
      deviceLabel: getDeviceLabel(),
    }),
  })

  const subscribeResult = await subscribeResponse.json()
  if (!subscribeResult.success) {
    throw new Error(subscribeResult.message || 'Failed to register device on server.')
  }

  localStorage.setItem('crm_device_remembered', 'true')
  return {
    success: true,
    deviceId,
    deviceLabel: getDeviceLabel(),
  }
}

/**
 * Triggers a test push notification from backend to this device
 */
export async function sendTestPushNotification() {
  playNotificationSound()
  const deviceId = getOrCreateDeviceId()
  const response = await fetch(`${API_BASE}/notifications/test-push`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId }),
  })
  const data = await response.json()
  return data
}
