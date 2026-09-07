import { useCallback, useRef } from 'react'
import { collectLeadArrivals } from '../modules/dashboard/dailyLeadSummary'

export default function useLeadArrivals(userId, role) {
  const sessionSeen = useRef(new Map())
  return useCallback((leads) => {
    if (!userId) return []
    const key = `crm-${role}-seen-leads:${userId}`
    let seenIds = sessionSeen.current.get(key) || null
    let previousVisit = null
    try {
      const stored = JSON.parse(localStorage.getItem(key) || 'null')
      if (Array.isArray(stored)) seenIds = [...new Set([...(seenIds || []), ...stored])]
      if (!seenIds) {
        const previous = JSON.parse(localStorage.getItem(`crm-${role}-daily-leads:${userId}`) || '{}')
        seenIds = role === 'assistant' && Array.isArray(previous?.leadIds) ? previous.leadIds : null
        previousVisit = previous?.lastVisit
      }
    } catch { /* Keep the session baseline if browser storage is unavailable. */ }
    const result = collectLeadArrivals(leads, { seenIds, previousVisit })
    sessionSeen.current.set(key, result.seenIds)
    try { localStorage.setItem(key, JSON.stringify(result.seenIds)) } catch { /* Session tracking still works. */ }
    return result.arrivals
  }, [role, userId])
}
