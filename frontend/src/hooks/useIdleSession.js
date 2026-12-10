import { useEffect } from 'react'
import { isIdle, touchSession } from '../services/session'

const VERIFY_INTERVAL_MS = 15_000

// Signs the user out when idle too long, and also when their login stopped being valid on the server
// (password changed, account disabled or deleted): checked when told so by the live stream and
// whenever the tab comes back into view.
export default function useIdleSession(role, user, onExpired, verify) {
  useEffect(() => {
    if (!user) return
    let expired = false
    let lastVerified = Date.now()
    const expire = () => { if (!expired) { expired = true; onExpired() } }
    const check = () => {
      if (!expired && isIdle(role)) expire()
    }
    const verifyLogin = (force = false) => {
      if (expired || !verify || (!force && Date.now() - lastVerified < VERIFY_INTERVAL_MS)) return
      lastVerified = Date.now()
      verify().catch((error) => { if (error?.status === 401) expire() })
    }
    const sessionCheck = (event) => { if (event.detail === role) verifyLogin(true) }
    const focused = () => { check(); verifyLogin() }
    const activity = () => { check(); if (!expired) touchSession(role) }
    const invalid = (event) => { if (event.detail === role) check() }
    const visible = () => { if (!document.hidden) { check(); verifyLogin() } }
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart']
    events.forEach((name) => window.addEventListener(name, activity, { passive: true }))
    window.addEventListener('crm:session-expired', invalid)
    window.addEventListener('storage', check)
    window.addEventListener('focus', focused)
    window.addEventListener('crm:session-check', sessionCheck)
    document.addEventListener('visibilitychange', visible)
    const timer = window.setInterval(check, 1000)
    check()
    return () => {
      events.forEach((name) => window.removeEventListener(name, activity))
      window.removeEventListener('crm:session-expired', invalid)
      window.removeEventListener('storage', check)
      window.removeEventListener('focus', focused)
      window.removeEventListener('crm:session-check', sessionCheck)
      document.removeEventListener('visibilitychange', visible)
      window.clearInterval(timer)
    }
  }, [role, user, onExpired, verify])
}
