import { useEffect, useMemo, useState } from 'react'
import { getSecurityEvents } from '../../../services/crmApi'

function deviceName(userAgent) {
  if (!userAgent || userAgent === 'Unavailable') return 'Unavailable'
  const browser = userAgent.includes('Edg/') ? 'Edge' : userAgent.includes('Chrome/') ? 'Chrome' : userAgent.includes('Firefox/') ? 'Firefox' : userAgent.includes('Safari/') ? 'Safari' : 'Browser'
  const device = /Mobile|Android|iPhone|iPad/i.test(userAgent) ? 'Mobile' : 'Desktop'
  return `${browser} · ${device}`
}

function SecurityPage() {
  const [data, setData] = useState({ events: [], summary: { successful24h: 0, failed24h: 0, totalShown: 0 } })
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getSecurityEvents().then(setData).catch((requestError) => setError(requestError.message)).finally(() => setLoading(false))
  }, [])

  const events = useMemo(() => data.events.filter((event) => filter === 'all' || event.event === filter || event.role === filter), [data.events, filter])
  if (loading) return <p className="text-sm text-stone-500">Loading security activity...</p>

  return <section>
    <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Access monitoring</p><h2 className="mt-1 text-3xl font-bold text-stone-950">Security Panel</h2><p className="mt-1 text-sm text-stone-500">Review recent admin and assistant login activity. Passwords and session tokens are never stored here.</p></div>
    {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
    <div className="mt-6 grid gap-4 sm:grid-cols-3">
      <article className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5"><p className="text-xs font-bold uppercase text-emerald-700">Successful · 24h</p><p className="mt-3 text-3xl font-black text-emerald-950">{data.summary.successful24h}</p></article>
      <article className="rounded-2xl border border-rose-200 bg-rose-50 p-5"><p className="text-xs font-bold uppercase text-rose-700">Failed · 24h</p><p className="mt-3 text-3xl font-black text-rose-950">{data.summary.failed24h}</p></article>
      <article className="rounded-2xl border border-stone-200 bg-white p-5"><p className="text-xs font-bold uppercase text-stone-500">Recent records</p><p className="mt-3 text-3xl font-black text-stone-950">{data.summary.totalShown}</p></article>
    </div>
    <div className="mt-6 flex flex-wrap gap-2">{[['all', 'All activity'], ['login_success', 'Successful'], ['login_failed', 'Failed'], ['admin', 'Admins'], ['assistant', 'Assistants']].map(([value, label]) => <button className={`rounded-xl px-4 py-2 text-xs font-bold ${filter === value ? 'bg-stone-950 text-white' : 'border border-stone-200 bg-white text-stone-600'}`} key={value} onClick={() => setFilter(value)} type="button">{label}</button>)}</div>
    <div className="mt-4 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400"><tr><th className="px-5 py-3">Status</th><th className="px-4 py-3">Account</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">IP address</th><th className="px-4 py-3">Device</th><th className="px-4 py-3">Time</th></tr></thead><tbody className="divide-y divide-stone-100">{events.map((event) => <tr key={event.id}><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${event.event === 'login_success' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{event.event === 'login_success' ? 'SUCCESS' : 'FAILED'}</span></td><td className="px-4 py-4 font-bold text-stone-900">{event.username}</td><td className="px-4 py-4 capitalize text-stone-600">{event.role}</td><td className="px-4 py-4 font-mono text-xs text-stone-600">{event.ipAddress}</td><td className="px-4 py-4 text-xs text-stone-600" title={event.userAgent}>{deviceName(event.userAgent)}</td><td className="px-4 py-4 text-xs text-stone-600">{new Date(event.createdAt).toLocaleString()}</td></tr>)}{events.length === 0 && <tr><td className="px-5 py-12 text-center text-stone-400" colSpan="6">No matching security events yet.</td></tr>}</tbody></table></div></div>
  </section>
}

export default SecurityPage
