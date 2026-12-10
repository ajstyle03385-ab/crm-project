import { useEffect, useRef, useState } from 'react'
import { playNotificationSound } from '../utils/notificationSound'

const API_BASE = import.meta.env.VITE_API_URL?.replace(/\/$/, '') || (/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) ? `${window.location.protocol}//${window.location.hostname}:5000/api` : `${window.location.origin}/api`)

export default function useLeadRealtimeNotification({ role, userId, onNotification, onNotificationClick }) {
  const [isConnected, setIsConnected] = useState(false)
  const onNotificationRef = useRef(onNotification)
  const onNotificationClickRef = useRef(onNotificationClick)

  useEffect(() => {
    onNotificationRef.current = onNotification
  }, [onNotification])

  useEffect(() => {
    onNotificationClickRef.current = onNotificationClick
  }, [onNotificationClick])

  // Listen to Service Worker message when user clicks a notification
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return undefined

    const handleMessage = (event) => {
      if (event.data?.type === 'NOTIFICATION_CLICKED') {
        if (onNotificationClickRef.current) {
          onNotificationClickRef.current(event.data)
        }
      }
    }

    navigator.serviceWorker.addEventListener('message', handleMessage)
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleMessage)
    }
  }, [])

  // Connect to SSE stream for zero-latency in-tab updates
  useEffect(() => {
    if (typeof window === 'undefined') return undefined

    let eventSource = null
    let reconnectTimeout = null
    let isCancelled = false

    function connect() {
      if (isCancelled) return

      try {
        const streamUrl = `${API_BASE}/notifications/stream?role=${encodeURIComponent(role || '')}&userId=${encodeURIComponent(userId || '')}`
        eventSource = new EventSource(streamUrl, { withCredentials: true })

        eventSource.onopen = () => {
          if (!isCancelled) setIsConnected(true)
        }

        eventSource.addEventListener('connected', () => {
          if (!isCancelled) setIsConnected(true)
        })

        // The server ends this stream when the password changed or the account was disabled:
        // ask the app to re-check the login now (it signs out if the login is no longer valid).
        eventSource.addEventListener('session-revoked', () => {
          window.dispatchEvent(new CustomEvent('crm:session-check', { detail: role }))
        })

        eventSource.addEventListener('notification', (event) => {
          try {
            const data = JSON.parse(event.data)
            // 1. Play chime audio sound
            playNotificationSound()

            // 2. Pass notification to active dashboard
            if (onNotificationRef.current) {
              onNotificationRef.current(data)
            }
          } catch (err) {
            console.warn('Error parsing incoming realtime notification:', err)
          }
        })

        eventSource.onerror = () => {
          if (!isCancelled) setIsConnected(false)
          if (eventSource) {
            eventSource.close()
            eventSource = null
          }
          // Retry after 5 seconds
          if (!isCancelled) {
            reconnectTimeout = setTimeout(connect, 5000)
          }
        }
      } catch (err) {
        console.warn('SSE connection error:', err)
        if (!isCancelled) {
          reconnectTimeout = setTimeout(connect, 5000)
        }
      }
    }

    connect()

    return () => {
      isCancelled = true
      if (reconnectTimeout) clearTimeout(reconnectTimeout)
      if (eventSource) eventSource.close()
    }
  }, [role, userId])

  return { isConnected }
}
