import { useEffect } from 'react'
import { isIdle, touchSession } from '../services/session'

export default function useIdleSession(role, user, onExpired) {
  useEffect(() => {
    if (!user) return
    let expired = false
    const check = () => {
      if (!expired && isIdle(role)) { expired = true; onExpired() }
    }
    const activity = () => { check(); if (!expired) touchSession(role) }
    const invalid = (event) => { if (event.detail === role) check() }
    const visible = () => { if (!document.hidden) check() }
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart']
    events.forEach((name) => window.addEventListener(name, activity, { passive: true }))
    window.addEventListener('crm:session-expired', invalid)
    window.addEventListener('storage', check)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', visible)
    const timer = window.setInterval(check, 1000)
    check()
    return () => {
      events.forEach((name) => window.removeEventListener(name, activity))
      window.removeEventListener('crm:session-expired', invalid)
      window.removeEventListener('storage', check)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', visible)
      window.clearInterval(timer)
    }
  }, [role, user, onExpired])
}
