import { useEffect, useState } from 'react'
import { getLeadPage } from '../services/crmApi'

export default function useLeadPage(params, refreshKey = 0, fetchPage = getLeadPage) {
  const [search, setSearch] = useState(params.query || '')
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(params.query || ''), 250)
    return () => window.clearTimeout(timer)
  }, [params.query])
  const filtersKey = JSON.stringify({ ...params, query: search })
  const [position, setPosition] = useState({ key: filtersKey, page: 1 })
  const page = position.key === filtersKey ? position.page : 1
  const requestKey = `${filtersKey}:${page}`
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [settledKey, setSettledKey] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let pending = false
    const load = async () => {
      if (pending || document.hidden) return
      pending = true
      try {
        const data = await fetchPage({ pageSize: 50, ...JSON.parse(filtersKey), page }, { signal: controller.signal })
        if (!controller.signal.aborted) { setResult({ key: requestKey, data }); setError('') }
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message)
      } finally {
        pending = false
        if (!controller.signal.aborted) setSettledKey(requestKey)
      }
    }
    load()
    const interval = window.setInterval(load, 15000)
    window.addEventListener('focus', load)
    document.addEventListener('visibilitychange', load)
    return () => {
      controller.abort()
      window.clearInterval(interval)
      window.removeEventListener('focus', load)
      document.removeEventListener('visibilitychange', load)
    }
  }, [filtersKey, page, requestKey, refreshKey, revision, fetchPage])

  const data = result?.key === requestKey ? result.data : null
  return {
    leads: data?.leads || [], pagination: data?.pagination || { page, pages: 1, total: 0, pageSize: params.pageSize || 50 },
    loading: !data && settledKey !== requestKey, error,
    setPage: (page) => setPosition({ key: filtersKey, page }),
    refresh: () => setRevision((current) => current + 1),
  }
}
