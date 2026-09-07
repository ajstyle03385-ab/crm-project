import { useCallback, useRef, useState } from 'react'
import { buildDailyLeadSummary, crmDateKey } from '../modules/dashboard/dailyLeadSummary'

export default function useDailyLeadSummary(userId, role) {
  const [summary, setSummary] = useState(null)
  const [alert, setAlert] = useState(null)
  const shownDay = useRef('')

  const recordVisit = useCallback((leads, timezone = 'Asia/Karachi') => {
    if (!userId || document.visibilityState !== 'visible' || !document.hasFocus()) return null
    const now = new Date()
    const day = crmDateKey(now, timezone)
    const storageKey = `crm-${role}-daily-leads:${userId}`
    const dayKey = `${storageKey}:${day}`
    let saved = {}
    try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {} } catch { /* Use this session if storage is unavailable. */ }
    let notification = null
    if (shownDay.current !== dayKey) {
      shownDay.current = dayKey
      notification = saved.summary?.day === day ? saved.summary : buildDailyLeadSummary(leads, { now, timezone, previousVisit: saved.lastVisit, knownLeadIds: role === 'assistant' ? saved.leadIds : null })
      if (saved.summary?.day !== day) setAlert(notification)
      saved.summary = notification
      setSummary(notification)
    }
    try { localStorage.setItem(storageKey, JSON.stringify({ ...saved, lastVisit: now.toISOString(), ...(role === 'assistant' ? { leadIds: leads.map((lead) => lead.id) } : {}) })) } catch { /* The in-app summary still works. */ }
    return notification
  }, [role, userId])

  return { summary, alert, dismissAlert: () => setAlert(null), recordVisit }
}
