/* Service Worker for Real-Time & Web Push Lead Notifications */

self.addEventListener('install', (event) => {
  self.skipWaiting()
})

// Bump when a deploy must reach tabs that are already open.
const SW_VERSION = '2026-12-11-reload'

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Tabs still run by the previous worker are on an old app version: reload them.
    // A first-time install controls no tabs yet, so nothing reloads then.
    const oldTabs = await self.clients.matchAll({ type: 'window' })
    await self.clients.claim()
    await Promise.all(oldTabs.map((client) => client.navigate(client.url).catch(() => null)))
  })())
})

self.addEventListener('message', (event) => {
  if (event.data === 'sw-version') event.source?.postMessage({ type: 'sw-version', version: SW_VERSION })
})

// Handle Web Push messages received when browser tab is closed or in background
self.addEventListener('push', (event) => {
  let data = {}
  try {
    if (event.data) {
      data = event.data.json()
    }
  } catch {
    data = {
      title: '🔥 New CRM Lead',
      body: event.data ? event.data.text() : 'A new lead inquiry was received.',
    }
  }

  const title = data.title || '🔥 New Lead Received'
  const body = data.body || 'A new lead has arrived in the CRM.'
  const url = data.url || '/'
  const tag = data.tag || `crm-lead-${Date.now()}`

  const options = {
    body,
    icon: data.icon || '/nawaz-logo.png',
    badge: data.badge || '/nawaz-logo.png',
    tag,
    renotify: true,
    requireInteraction: true,
    vibrate: data.vibrate || [300, 100, 300, 100, 300],
    data: {
      url,
      lead: data.lead,
      timestamp: data.timestamp || Date.now(),
    },
    actions: [
      { action: 'open', title: 'Open Dashboard' },
    ],
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

// Handle notification clicks: focuses the CRM or opens a new tab and navigates to the dashboard
self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const targetUrl = event.notification.data?.url || '/'
  const leadData = event.notification.data?.lead || null

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // If a tab is already open with the CRM, focus it and notify it to open the lead
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'NOTIFICATION_CLICKED',
            url: targetUrl,
            lead: leadData,
          })
          if ('navigate' in client && targetUrl) {
            client.navigate(targetUrl)
          }
          return client.focus()
        }
      }
      // Otherwise open a new window
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
      return null
    }),
  )
})
