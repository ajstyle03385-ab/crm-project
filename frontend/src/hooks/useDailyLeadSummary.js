import { useCallback, useRef, useState } from 'react'
import { recordDailyLeadVisit } from '../modules/dashboard/dailyLeadSummary'

export default function useDailyLeadSummary(userId, role) {
  const [summary, setSummary] = useState(null)
  const [alert, setAlert] = useState(null)
  const sessionVisits = useRef(new Map())

  const recordVisit = useCallback((leads, timezone = 'Asia/Karachi') => {
    if (!userId || document.visibilityState !== 'visible' || !document.hasFocus()) return null
    const now = new Date()
    const storageKey = `crm-${role}-daily-leads:${userId}`
    let saved = sessionVisits.current.get(storageKey) || {}
    try { saved = JSON.parse(localStorage.getItem(storageKey) || 'null') || saved } catch { /* Use this session if storage is unavailable. */ }
    const visit = recordDailyLeadVisit(leads, { saved, now, timezone, role })
    if (visit.notification) {
      setAlert(visit.notification)
      setSummary(visit.notification)
    } else if (saved.summary?.day !== visit.saved.summary.day) {
      setAlert(null)
      setSummary(null)
    }
    sessionVisits.current.set(storageKey, visit.saved)
    try { localStorage.setItem(storageKey, JSON.stringify(visit.saved)) } catch { /* The in-app summary still works. */ }
    return visit.notification
  }, [role, userId])

  return { summary, alert, dismissAlert: () => setAlert(null), recordVisit }
}
