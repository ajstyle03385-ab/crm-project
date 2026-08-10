import { useEffect, useMemo, useState } from 'react'
import { getAssistants, getLeads, getProjects } from '../../../services/crmApi'
import { useBranding } from '../../../context/BrandingContext'

const statuses = ['New', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost']

function parseSaleAmount(value) {
  const normalized = String(value || '').toLowerCase().replace(/,/g, '').replace(/pkr|rs\.?/g, '').trim()
  const number = Number.parseFloat(normalized)
  if (!Number.isFinite(number)) return 0
  if (normalized.includes('crore') || /\bcr\b/.test(normalized)) return number * 10000000
  if (normalized.includes('lakh') || normalized.includes('lac')) return number * 100000
  if (normalized.includes('million') || /\bm\b/.test(normalized)) return number * 1000000
  return number
}

function formatRevenue(value, currency) {
  if (value >= 10000000) return `${currency} ${(value / 10000000).toLocaleString(undefined, { maximumFractionDigits: 2 })} Cr`
  if (value >= 100000) return `${currency} ${(value / 100000).toLocaleString(undefined, { maximumFractionDigits: 2 })} Lac`
  return `${currency} ${value.toLocaleString()}`
}

function MetricCard({ label, value, detail, tone = 'amber' }) {
  const tones = {
    amber: 'bg-amber-50 text-amber-800',
    blue: 'bg-blue-50 text-blue-800',
    rose: 'bg-rose-50 text-rose-800',
    emerald: 'bg-emerald-50 text-emerald-800',
    stone: 'bg-stone-100 text-stone-700',
  }
  return (
    <article className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <span className={`inline-flex rounded-lg px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${tones[tone]}`}>{label}</span>
      <p className="mt-4 break-words text-3xl font-black leading-tight text-stone-950">{value}</p>
      <p className="mt-1 text-xs text-stone-500">{detail}</p>
    </article>
  )
}

function HorizontalBars({ items, emptyText }) {
  const maximum = Math.max(...items.map((item) => item.value), 1)
  if (items.every((item) => item.value === 0)) return <p className="py-10 text-center text-sm text-stone-400">{emptyText}</p>
  return (
    <div className="mt-5 space-y-4">
      {items.map((item) => (
        <div key={item.label}>
          <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
            <span className="truncate font-semibold text-stone-600">{item.label}</span>
            <span className="font-bold text-stone-950">{item.value}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-stone-100">
            <div className={`h-full rounded-full ${item.color || 'bg-amber-400'}`} style={{ width: `${(item.value / maximum) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

function TrendChart({ items }) {
  const width = 720
  const height = 240
  const padding = 34
  const maximum = Math.max(...items.flatMap((item) => [item.leads, item.closed]), 1)
  const x = (index) => padding + (index * (width - padding * 2)) / Math.max(items.length - 1, 1)
  const y = (value) => height - padding - (value / maximum) * (height - padding * 2)
  const points = (field) => items.map((item, index) => `${x(index)},${y(item[field])}`).join(' ')
  return <div className="mt-5 overflow-x-auto"><svg aria-label="Monthly leads and sales trend" className="min-w-[620px]" role="img" viewBox={`0 0 ${width} ${height}`}>
    {[0, 0.25, 0.5, 0.75, 1].map((step) => <line key={step} stroke="#e7e5e4" strokeWidth="1" x1={padding} x2={width - padding} y1={y(maximum * step)} y2={y(maximum * step)} />)}
    <polyline fill="none" points={points('leads')} stroke="#f59e0b" strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" />
    <polyline fill="none" points={points('closed')} stroke="#059669" strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" />
    {items.map((item, index) => <g key={item.label}><circle cx={x(index)} cy={y(item.leads)} fill="#f59e0b" r="5"><title>{`${item.label}: ${item.leads} leads`}</title></circle><circle cx={x(index)} cy={y(item.closed)} fill="#059669" r="5"><title>{`${item.label}: ${item.closed} sales`}</title></circle><text fill="#78716c" fontSize="11" textAnchor="middle" x={x(index)} y={height - 8}>{item.label}</text></g>)}
  </svg></div>
}

function ReportsPage() {
  const { branding } = useBranding()
  const [leads, setLeads] = useState([])
  const [projects, setProjects] = useState([])
  const [assistants, setAssistants] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState({ from: '', to: '', project: '', source: '', status: '', rating: '' })

  useEffect(() => {
    Promise.all([getLeads(), getProjects(), getAssistants()])
      .then(([leadResult, projectResult, assistantResult]) => {
        setLeads(leadResult.leads)
        setProjects(projectResult.projects)
        setAssistants(assistantResult.users)
      })
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false))
  }, [])

  const filteredLeads = useMemo(() => leads.filter((lead) => {
    const received = new Date(lead.createdAt)
    if (filters.from && received < new Date(`${filters.from}T00:00:00`)) return false
    if (filters.to && received > new Date(`${filters.to}T23:59:59`)) return false
    if (filters.project && lead.projectId !== filters.project) return false
    if (filters.source && lead.source !== filters.source) return false
    if (filters.status && lead.status !== filters.status) return false
    if (filters.rating && Number(lead.rating || 0) !== Number(filters.rating)) return false
    return true
  }), [filters, leads])

  const now = new Date()
  const scheduled = filteredLeads.filter((lead) => lead.followUpAt)
  const overdue = scheduled.filter((lead) => new Date(lead.followUpAt) < now && !['Closed', 'Sale Closed', 'Lost'].includes(lead.status))
  const pipeline = filteredLeads.filter((lead) => !lead.followUpAt && !['Sale Closed', 'Lost'].includes(lead.status))
  const closed = filteredLeads.filter((lead) => lead.status === 'Sale Closed')
  const totalRevenue = closed.reduce((total, lead) => total + parseSaleAmount(lead.saleAmount), 0)
  const rated = filteredLeads.filter((lead) => lead.rating > 0)
  const averageRating = rated.length ? (rated.reduce((total, lead) => total + lead.rating, 0) / rated.length).toFixed(1) : '0.0'
  const sources = [...new Set(leads.map((lead) => lead.source).filter(Boolean))]
  const assistantNames = Object.fromEntries(assistants.map((assistant) => [assistant.id, assistant.name]))
  const trendData = Array.from({ length: 6 }, (_, index) => {
    const month = new Date()
    month.setDate(1)
    month.setHours(0, 0, 0, 0)
    month.setMonth(month.getMonth() - (5 - index))
    const nextMonth = new Date(month)
    nextMonth.setMonth(nextMonth.getMonth() + 1)
    const monthly = filteredLeads.filter((lead) => { const created = new Date(lead.createdAt); return created >= month && created < nextMonth })
    return { label: month.toLocaleDateString(undefined, { month: 'short' }), leads: monthly.length, closed: monthly.filter((lead) => lead.status === 'Sale Closed').length }
  })

  const statusData = statuses.map((status, index) => ({
    label: status,
    value: filteredLeads.filter((lead) => lead.status === status).length,
    color: ['bg-amber-400', 'bg-yellow-600', 'bg-blue-500', 'bg-stone-500', 'bg-orange-600', 'bg-emerald-600', 'bg-rose-600'][index],
  }))
  const sourceData = sources.map((source) => ({ label: source, value: filteredLeads.filter((lead) => lead.source === source).length, color: 'bg-blue-500' }))
  const projectRows = projects.map((project) => {
    const projectLeads = filteredLeads.filter((lead) => lead.projectId === project.id)
    return {
      id: project.id,
      name: project.name,
      total: projectLeads.length,
      pipeline: projectLeads.filter((lead) => !lead.followUpAt && !['Sale Closed', 'Lost'].includes(lead.status)).length,
      followUps: projectLeads.filter((lead) => lead.followUpAt).length,
      closed: projectLeads.filter((lead) => lead.status === 'Sale Closed').length,
    }
  }).filter((project) => project.total > 0).sort((first, second) => second.total - first.total)
  const assistantActivity = Object.values(filteredLeads.flatMap((lead) => lead.interactionHistory || []).reduce((summary, activity) => {
    const name = activity.updatedByName || 'Admin'
    if (!summary[name]) summary[name] = { name, updates: 0, closed: 0, followUps: 0 }
    summary[name].updates += 1
    if (activity.status === 'Sale Closed') summary[name].closed += 1
    if (activity.status === 'Follow-up') summary[name].followUps += 1
    return summary
  }, {})).sort((first, second) => second.updates - first.updates)
  const assistantWorkload = assistants.map((assistant) => {
    const assignedLeads = filteredLeads.filter((lead) => lead.assignedTo === assistant.id)
    const statusCounts = statuses.reduce((counts, status) => {
      counts[status] = assignedLeads.filter((lead) => lead.status === status).length
      return counts
    }, {})
    return {
      id: assistant.id,
      name: assistant.name,
      active: assistant.isActive,
      total: assignedLeads.length,
      followUps: assignedLeads.filter((lead) => lead.followUpAt).length,
      pipeline: assignedLeads.filter((lead) => !lead.followUpAt && !['Sale Closed', 'Lost'].includes(lead.status)).length,
      closed: statusCounts['Sale Closed'],
      progress: statuses.filter((status) => statusCounts[status] > 0).map((status) => `${status}: ${statusCounts[status]}`).join(' · ') || 'No assigned leads',
    }
  }).sort((first, second) => second.total - first.total)

  const updateFilter = (field, value) => setFilters((current) => ({ ...current, [field]: value }))
  const resetFilters = () => setFilters({ from: '', to: '', project: '', source: '', status: '', rating: '' })

  if (loading) return <p className="text-sm text-stone-500">Preparing live reports...</p>

  return (
    <section className="print:bg-white">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Live CRM intelligence</p>
          <h2 className="mt-1 text-3xl font-bold tracking-tight text-stone-950">Lead Performance Report</h2>
          <p className="mt-1 text-sm text-stone-500">Real-time performance across projects, sources and follow-up activity.</p>
        </div>
        <button className="print:hidden rounded-xl bg-stone-950 px-5 py-3 text-sm font-bold text-white transition hover:bg-amber-400 hover:text-stone-950" onClick={() => window.print()} type="button">Print / Save PDF</button>
      </div>

      {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}

      <div className="print:hidden mt-6 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-6">
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">From<input className="mt-2 w-full rounded-lg border border-stone-200 px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('from', event.target.value)} type="date" value={filters.from} /></label>
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">To<input className="mt-2 w-full rounded-lg border border-stone-200 px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('to', event.target.value)} type="date" value={filters.to} /></label>
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Project<select className="mt-2 w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('project', event.target.value)} value={filters.project}><option value="">All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Source<select className="mt-2 w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('source', event.target.value)} value={filters.source}><option value="">All sources</option>{sources.map((source) => <option key={source}>{source}</option>)}</select></label>
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Status<select className="mt-2 w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('status', event.target.value)} value={filters.status}><option value="">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Rating<select className="mt-2 w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('rating', event.target.value)} value={filters.rating}><option value="">All ratings</option>{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} stars</option>)}</select></label>
        <button className="text-left text-xs font-bold text-amber-700 xl:col-start-6" onClick={resetFilters} type="button">Reset filters</button>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard detail="Matching selected filters" label="Total leads" value={filteredLeads.length} />
        <MetricCard detail="With a next contact date" label="Follow-ups" tone="blue" value={scheduled.length} />
        <MetricCard detail="No follow-up scheduled" label="Pipeline" tone="stone" value={pipeline.length} />
        <MetricCard detail="Past the scheduled time" label="Overdue" tone="rose" value={overdue.length} />
        <MetricCard detail="Successfully converted" label="Sales closed" tone="emerald" value={closed.length} />
        <MetricCard detail="Final sale amount total" label="Revenue" tone="emerald" value={formatRevenue(totalRevenue, branding.currency)} />
        <MetricCard detail={`${rated.length} rated leads`} label="Avg. rating" tone="emerald" value={`${averageRating}/5`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <article className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h3 className="text-lg font-bold text-stone-950">Lead status distribution</h3>
          <p className="mt-1 text-xs text-stone-500">Where filtered leads currently stand.</p>
          <HorizontalBars emptyText="No status data for these filters." items={statusData} />
        </article>
        <article className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h3 className="text-lg font-bold text-stone-950">Lead sources</h3>
          <p className="mt-1 text-xs text-stone-500">Compare website CRM and connected sources.</p>
          <HorizontalBars emptyText="No source data for these filters." items={sourceData} />
        </article>
      </div>

      <article className="mt-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-bold text-stone-950">Six-month performance trend</h3><p className="mt-1 text-xs text-stone-500">Monthly incoming leads versus sales closed, based on the selected filters.</p></div><div className="flex gap-4 text-xs font-bold"><span className="flex items-center gap-2 text-amber-700"><i className="h-2.5 w-2.5 rounded-full bg-amber-500" />Leads</span><span className="flex items-center gap-2 text-emerald-700"><i className="h-2.5 w-2.5 rounded-full bg-emerald-600" />Sales closed</span></div></div>
        <TrendChart items={trendData} />
      </article>

      <article className="mt-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="border-b border-stone-100 p-5">
          <h3 className="text-lg font-bold text-stone-950">Project performance</h3>
          <p className="mt-1 text-xs text-stone-500">Lead workload and outcomes grouped by project.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400"><tr><th className="px-5 py-3">Project</th><th className="px-4 py-3">Total leads</th><th className="px-4 py-3">Pipeline</th><th className="px-4 py-3">Follow-ups</th><th className="px-4 py-3">Closed</th><th className="px-4 py-3">Close rate</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {projectRows.map((project) => <tr key={project.id}><td className="px-5 py-4 font-bold text-stone-900">{project.name}</td><td className="px-4 py-4">{project.total}</td><td className="px-4 py-4">{project.pipeline}</td><td className="px-4 py-4">{project.followUps}</td><td className="px-4 py-4 font-bold text-rose-600">{project.closed}</td><td className="px-4 py-4">{Math.round((project.closed / project.total) * 100)}%</td></tr>)}
              {projectRows.length === 0 && <tr><td className="px-5 py-10 text-center text-stone-400" colSpan="6">No project data matches these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </article>

      <article className="mt-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="border-b border-stone-100 p-5"><h3 className="text-lg font-bold text-stone-950">Assistant workload &amp; lead progress</h3><p className="mt-1 text-xs text-stone-500">See who owns each workload and the current progress of their assigned leads.</p></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400"><tr><th className="px-5 py-3">Assistant</th><th className="px-4 py-3">Assigned</th><th className="px-4 py-3">Pipeline</th><th className="px-4 py-3">Follow-ups</th><th className="px-4 py-3">Closed</th><th className="px-4 py-3">Status progress</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {assistantWorkload.map((assistant) => <tr key={assistant.id}><td className="px-5 py-4"><p className="font-bold text-stone-900">{assistant.name}</p><p className={`mt-0.5 text-[10px] font-bold ${assistant.active ? 'text-emerald-600' : 'text-rose-600'}`}>{assistant.active ? 'Active' : 'Inactive'}</p></td><td className="px-4 py-4 text-lg font-black text-stone-950">{assistant.total}</td><td className="px-4 py-4">{assistant.pipeline}</td><td className="px-4 py-4 font-bold text-blue-700">{assistant.followUps}</td><td className="px-4 py-4 font-bold text-rose-600">{assistant.closed}</td><td className="px-4 py-4 text-xs leading-5 text-stone-600">{assistant.progress}</td></tr>)}
              {assistantWorkload.length === 0 && <tr><td className="px-5 py-10 text-center text-stone-400" colSpan="6">No assistant accounts available.</td></tr>}
            </tbody>
          </table>
        </div>
      </article>

      <article className="mt-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="border-b border-stone-100 p-5"><h3 className="text-lg font-bold text-stone-950">Assistant activity report</h3><p className="mt-1 text-xs text-stone-500">Every saved lead update is attributed to the assistant who performed it.</p></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400"><tr><th className="px-5 py-3">User</th><th className="px-4 py-3">Lead updates</th><th className="px-4 py-3">Follow-up updates</th><th className="px-4 py-3">Sales closed</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {assistantActivity.map((activity) => <tr key={activity.name}><td className="px-5 py-4 font-bold text-stone-900">{activity.name}</td><td className="px-4 py-4">{activity.updates}</td><td className="px-4 py-4">{activity.followUps}</td><td className="px-4 py-4 font-bold text-rose-600">{activity.closed}</td></tr>)}
              {assistantActivity.length === 0 && <tr><td className="px-5 py-10 text-center text-stone-400" colSpan="4">No assistant activity recorded yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </article>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <article className="rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
          <h3 className="text-lg font-bold text-stone-950">Overdue follow-ups</h3>
          <div className="mt-4 space-y-3">
            {overdue.slice(0, 8).map((lead) => <div className="flex items-start justify-between gap-4 rounded-xl bg-rose-50 p-3" key={lead.id}><div><p className="text-sm font-bold text-stone-900">{lead.name}</p><p className="mt-0.5 text-xs text-rose-700">{lead.projectName} · {lead.phone}</p><p className="mt-1 text-[10px] font-bold text-stone-500">Assigned: {assistantNames[lead.assignedTo] || 'Unassigned'}</p></div><span className="text-right text-[10px] font-bold text-rose-600">{new Date(lead.followUpAt).toLocaleString()}</span></div>)}
            {overdue.length === 0 && <p className="py-8 text-center text-sm text-stone-400">No overdue follow-ups.</p>}
          </div>
        </article>
        <article className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h3 className="text-lg font-bold text-stone-950">Recently closed</h3>
          <div className="mt-4 space-y-3">
            {closed.slice(0, 8).map((lead) => <div className="rounded-xl bg-emerald-50 p-3" key={lead.id}><div className="flex items-center justify-between gap-3"><p className="text-sm font-bold text-stone-900">{lead.name}</p><span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[9px] font-bold text-white">Sale Closed</span></div><p className="mt-1 text-xs text-stone-500">{lead.projectName} · {lead.saleProperty}</p><p className="mt-2 text-sm font-bold text-emerald-800">{lead.saleAmount || 'Amount not specified'}</p><p className="mt-1 text-[10px] text-stone-600">Closed by: {lead.saleClosedByName || 'Admin'} · Commission: {lead.saleCommission || '0%'} · Payment: {lead.salePaymentStatus || 'Not specified'}</p></div>)}
            {closed.length === 0 && <p className="py-8 text-center text-sm text-stone-400">No closed sales for these filters.</p>}
          </div>
        </article>
      </div>
    </section>
  )
}

export default ReportsPage
