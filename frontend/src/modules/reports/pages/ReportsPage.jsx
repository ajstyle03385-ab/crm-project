import { isScheduledLead, isPipelineLead, resolveLeadPhone } from '../../leads/workflow'
import { useEffect, useMemo, useState } from 'react'
import { getAssistants, getLeads, getProjects } from '../../../services/crmApi'
import { useBranding } from '../../../context/BrandingContext'
import {
  buildAssistantResponseAndWork,
  evaluateLeadResponse,
} from '../leadResponseMetrics'

const statuses = ['New', 'No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost']

const badgeTones = {
  emerald: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  blue: 'bg-blue-100 text-blue-800 border-blue-200',
  amber: 'bg-amber-100 text-amber-800 border-amber-200',
  rose: 'bg-rose-100 text-rose-800 border-rose-200',
  stone: 'bg-stone-100 text-stone-700 border-stone-200',
}

// 'Lost' and 'Closed' (closed without a sale) are shown together as Lost / Closed across the CRM.
const isLostLead = (lead) => ['Lost', 'Closed'].includes(lead.status)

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
  const [filters, setFilters] = useState({ from: '', to: '', project: '', source: '', status: '', rating: '', assistant: '' })

  useEffect(() => {
    Promise.all([getLeads({ compact: false }), getProjects(), getAssistants({ activity: true })])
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
    if (filters.assistant) {
      if (filters.assistant === 'unassigned' && lead.assignedTo) return false
      if (filters.assistant !== 'unassigned' && lead.assignedTo !== filters.assistant) return false
    }
    return true
  }), [filters, leads])

  const now = new Date()
  const scheduled = filteredLeads.filter(isScheduledLead)
  const overdue = scheduled.filter((lead) => new Date(lead.followUpAt) < now && !['Closed', 'Sale Closed', 'Lost'].includes(lead.status))
  const pipeline = filteredLeads.filter(isPipelineLead)
  const closed = filteredLeads.filter((lead) => lead.status === 'Sale Closed')
  const lost = filteredLeads.filter(isLostLead)
  const totalRevenue = closed.reduce((total, lead) => total + parseSaleAmount(lead.saleAmount), 0)
  const rated = filteredLeads.filter((lead) => lead.rating > 0)
  const averageRating = rated.length ? (rated.reduce((total, lead) => total + lead.rating, 0) / rated.length).toFixed(1) : '0.0'
  const sources = [...new Set(leads.map((lead) => lead.source).filter(Boolean))]
  const assistantNames = Object.fromEntries(assistants.map((assistant) => [assistant.id, assistant.name]))

  const leadEvaluations = useMemo(() => (
    filteredLeads.map((lead) => ({
      lead,
      evaluation: evaluateLeadResponse(lead),
    }))
  ), [filteredLeads])

  const overallResponseSummary = useMemo(() => {
    const respondedItems = leadEvaluations.filter((item) => item.evaluation.hasResponded)
    const fast = leadEvaluations.filter((item) => item.evaluation.category === 'fast').length
    const onTime = leadEvaluations.filter((item) => item.evaluation.category === 'on_time').length
    const late = leadEvaluations.filter((item) => item.evaluation.category === 'late').length
    const unrespondedLate = leadEvaluations.filter((item) => item.evaluation.category === 'unresponded_late').length
    const scoredCount = fast + onTime + late + unrespondedLate
    const responseScore = scoredCount > 0 ? Math.round(((fast * 100) + (onTime * 75) + (late * 35)) / scoredCount) : 0
    const rate = filteredLeads.length ? Math.round((respondedItems.length / filteredLeads.length) * 100) : 0
    return {
      respondedCount: respondedItems.length,
      untouchedCount: filteredLeads.length - respondedItems.length,
      responseScore,
      rate,
      tone: responseScore >= 75 ? 'emerald' : responseScore >= 50 ? 'blue' : 'rose',
    }
  }, [filteredLeads.length, leadEvaluations])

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
      pipeline: projectLeads.filter(isPipelineLead).length,
      followUps: projectLeads.filter(isScheduledLead).length,
      closed: projectLeads.filter((lead) => lead.status === 'Sale Closed').length,
      lost: projectLeads.filter(isLostLead).length,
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

  const assistantWorkload = useMemo(() => (
    assistants
      .filter((assistant) => !filters.assistant || filters.assistant === assistant.id)
      .map((assistant) => buildAssistantResponseAndWork(assistant, filteredLeads, statuses))
      .sort((first, second) => second.overallScore - first.overallScore || second.total - first.total)
  ), [assistants, filters.assistant, filteredLeads])

  const updateFilter = (field, value) => setFilters((current) => ({ ...current, [field]: value }))
  const resetFilters = () => {
    setFilters({ from: '', to: '', project: '', source: '', status: '', rating: '', assistant: '' })
  }

  if (loading) return <p className="text-sm text-stone-500">Preparing live reports...</p>

  return (
    <section className="print:bg-white">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Live CRM intelligence</p>
          <h2 className="mt-1 text-3xl font-bold tracking-tight text-stone-950">Lead &amp; User Performance Report</h2>
          <p className="mt-1 text-sm text-stone-500">Percentage-based user response rating, lead work score, project outcomes and sales.</p>
        </div>
        <button className="print:hidden rounded-xl bg-stone-950 px-5 py-3 text-sm font-bold text-white transition hover:bg-amber-400 hover:text-stone-950" onClick={() => window.print()} type="button">Print / Save PDF</button>
      </div>

      {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}

      <div className="print:hidden mt-6 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-7">
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">From<input className="mt-2 w-full rounded-lg border border-stone-200 px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('from', event.target.value)} type="date" value={filters.from} /></label>
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">To<input className="mt-2 w-full rounded-lg border border-stone-200 px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('to', event.target.value)} type="date" value={filters.to} /></label>
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">User / Assistant<select className="mt-2 w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('assistant', event.target.value)} value={filters.assistant}><option value="">All users</option><option value="unassigned">Unassigned</option>{assistants.map((assistant) => <option key={assistant.id} value={assistant.id}>{assistant.name}</option>)}</select></label>
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Project<select className="mt-2 w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('project', event.target.value)} value={filters.project}><option value="">All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Source<select className="mt-2 w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('source', event.target.value)} value={filters.source}><option value="">All sources</option>{sources.map((source) => <option key={source}>{source}</option>)}</select></label>
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Status<select className="mt-2 w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('status', event.target.value)} value={filters.status}><option value="">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
        <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Rating<select className="mt-2 w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-amber-500" onChange={(event) => updateFilter('rating', event.target.value)} value={filters.rating}><option value="">All ratings</option>{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} stars</option>)}</select></label>
        <button className="text-left text-xs font-bold text-amber-700 xl:col-start-7" onClick={resetFilters} type="button">Reset filters</button>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard detail="Matching selected filters" label="Total leads" value={filteredLeads.length} />
        <MetricCard
          detail={overallResponseSummary.responseScore >= 75 ? 'Fast response (Jaldi)' : overallResponseSummary.responseScore >= 50 ? 'On-time response' : 'Slow / late response'}
          label="Response rating"
          tone={overallResponseSummary.tone}
          value={`${overallResponseSummary.responseScore}%`}
        />
        <MetricCard
          detail={`${overallResponseSummary.respondedCount} worked · ${overallResponseSummary.untouchedCount} pending`}
          label="Leads worked"
          tone={overallResponseSummary.rate >= 75 ? 'emerald' : overallResponseSummary.rate >= 50 ? 'blue' : 'rose'}
          value={`${overallResponseSummary.rate}%`}
        />
        <MetricCard detail="Past the scheduled time" label="Overdue follow-ups" tone="rose" value={overdue.length} />
        <MetricCard detail="With a next contact date" label="Follow-ups" tone="blue" value={scheduled.length} />
        <MetricCard detail="No follow-up scheduled" label="Pipeline" tone="stone" value={pipeline.length} />
        <MetricCard detail="Successfully converted" label="Sales closed" tone="emerald" value={closed.length} />
        <MetricCard detail={`${filteredLeads.length ? Math.round((lost.length / filteredLeads.length) * 100) : 0}% of leads · Lost / Closed without a sale`} label="Lost leads" tone="rose" value={lost.length} />
        <MetricCard detail={`${rated.length} rated leads · ${averageRating}/5 avg`} label="Revenue" tone="emerald" value={formatRevenue(totalRevenue, branding.currency)} />
      </div>

      <article className="mt-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="border-b border-stone-100 p-5">
          <h3 className="text-lg font-bold text-stone-950" id="user-response-report-caption">User response &amp; work rating (%)</h3>
          <p className="mt-1 text-xs text-stone-500">Simple percentage score showing how fast each user responds (Jaldi vs Late) and what % of their leads they have worked.</p>
        </div>
        <div aria-labelledby="user-response-report-caption" className="overflow-x-auto" role="region" tabIndex={0}>
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400">
              <tr>
                <th className="px-5 py-3" scope="col">User</th>
                <th className="px-4 py-3" scope="col">Leads</th>
                <th className="px-4 py-3" scope="col">Response (%)</th>
                <th className="px-4 py-3" scope="col">Lead Work (%)</th>
                <th className="px-4 py-3" scope="col">Overall Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {assistantWorkload.map((assistant) => (
                <tr className="transition hover:bg-stone-50/70" key={assistant.id}>
                  <th className="px-5 py-3.5 font-normal" scope="row">
                    <p className="font-bold text-stone-950">{assistant.name}</p>
                    <p className="text-[11px] text-stone-400">@{assistant.username}</p>
                  </th>
                  <td className="px-4 py-3.5 text-xs text-stone-600">
                    <span className="font-bold text-stone-950">{assistant.total}</span> assigned · <span className="font-semibold text-emerald-700">{assistant.responded} worked</span> · <span className={assistant.untouched > 0 ? 'font-semibold text-rose-600' : 'text-stone-400'}>{assistant.untouched} new</span>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-black text-stone-950">{assistant.responseScore}%</span>
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${badgeTones[assistant.responseVerdict.tone]}`}>
                        {assistant.responseVerdict.label}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-28 overflow-hidden rounded-full bg-stone-100">
                      <div className={`h-full rounded-full ${assistant.responseScore >= 75 ? 'bg-emerald-500' : assistant.responseScore >= 50 ? 'bg-blue-500' : 'bg-rose-500'}`} style={{ width: `${assistant.responseScore}%` }} />
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-black text-stone-950">{assistant.responseRate}%</span>
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${badgeTones[assistant.workVerdict.tone]}`}>
                        {assistant.workVerdict.label}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-28 overflow-hidden rounded-full bg-stone-100">
                      <div className={`h-full rounded-full ${assistant.responseRate >= 75 ? 'bg-emerald-500' : assistant.responseRate >= 50 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${assistant.responseRate}%` }} />
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`inline-flex rounded-xl border px-3 py-1 text-sm font-black ${assistant.overallScore >= 75 ? badgeTones.emerald : assistant.overallScore >= 50 ? badgeTones.blue : badgeTones.rose}`}>
                      {assistant.overallScore}%
                    </span>
                    <span className="ml-2 text-xs text-stone-500">
                      Closed: <b className="text-stone-900">{assistant.closed}</b> · Follow-ups: <b className="text-stone-900">{assistant.followUps}</b>
                    </span>
                  </td>
                </tr>
              ))}
              {assistantWorkload.length === 0 && (
                <tr>
                  <td className="px-5 py-10 text-center text-stone-400" colSpan="5">No assistant accounts match these filters.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>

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
          <h3 className="text-lg font-bold text-stone-950" id="project-performance-caption">Project performance</h3>
          <p className="mt-1 text-xs text-stone-500">Lead workload and outcomes grouped by project.</p>
        </div>
        <div aria-labelledby="project-performance-caption" className="overflow-x-auto" role="region" tabIndex={0}>
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400"><tr><th className="px-5 py-3" scope="col">Project</th><th className="px-4 py-3" scope="col">Total leads</th><th className="px-4 py-3" scope="col">Pipeline</th><th className="px-4 py-3" scope="col">Follow-ups</th><th className="px-4 py-3" scope="col">Sales closed</th><th className="px-4 py-3" scope="col">Close rate</th><th className="px-4 py-3" scope="col">Lost</th><th className="px-4 py-3" scope="col">Lost rate</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {projectRows.map((project) => <tr key={project.id}><th className="px-5 py-4 font-bold text-stone-900" scope="row">{project.name}</th><td className="px-4 py-4">{project.total}</td><td className="px-4 py-4">{project.pipeline}</td><td className="px-4 py-4">{project.followUps}</td><td className="px-4 py-4 font-bold text-emerald-700">{project.closed}</td><td className="px-4 py-4">{Math.round((project.closed / project.total) * 100)}%</td><td className="px-4 py-4 font-bold text-rose-600">{project.lost}</td><td className="px-4 py-4">{Math.round((project.lost / project.total) * 100)}%</td></tr>)}
              {projectRows.length === 0 && <tr><td className="px-5 py-10 text-center text-stone-400" colSpan="8">No project data matches these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </article>

      <article className="mt-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="border-b border-stone-100 p-5"><h3 className="text-lg font-bold text-stone-950" id="assistant-activity-caption">Assistant activity log</h3><p className="mt-1 text-xs text-stone-500">Every saved lead update is attributed to the user who performed it.</p></div>
        <div aria-labelledby="assistant-activity-caption" className="overflow-x-auto" role="region" tabIndex={0}>
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400"><tr><th className="px-5 py-3" scope="col">User</th><th className="px-4 py-3" scope="col">Lead updates</th><th className="px-4 py-3" scope="col">Follow-up updates</th><th className="px-4 py-3" scope="col">Sales closed</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {assistantActivity.map((activity) => <tr key={activity.name}><th className="px-5 py-4 font-bold text-stone-900" scope="row">{activity.name}</th><td className="px-4 py-4 font-bold">{activity.updates}</td><td className="px-4 py-4">{activity.followUps}</td><td className="px-4 py-4 font-bold text-emerald-700">{activity.closed}</td></tr>)}
              {assistantActivity.length === 0 && <tr><td className="px-5 py-10 text-center text-stone-400" colSpan="4">No assistant activity recorded yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </article>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <article className="rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
          <h3 className="text-lg font-bold text-stone-950">Overdue follow-ups</h3>
          <div className="mt-4 space-y-3">
            {overdue.slice(0, 8).map((lead) => <div className="flex items-start justify-between gap-4 rounded-xl bg-rose-50 p-3" key={lead.id}><div><p className="text-sm font-bold text-stone-900">{lead.name}</p><p className="mt-0.5 text-xs text-rose-700">{lead.projectName} · {resolveLeadPhone(lead) || lead.email}</p><p className="mt-1 text-[10px] font-bold text-stone-500">Assigned: {assistantNames[lead.assignedTo] || 'Unassigned'}</p></div><span className="text-right text-[10px] font-bold text-rose-600">{new Date(lead.followUpAt).toLocaleString()}</span></div>)}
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
        <article className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h3 className="text-lg font-bold text-stone-950">Recently lost</h3>
          <div className="mt-4 space-y-3">
            {lost.slice(0, 8).map((lead) => <div className="rounded-xl bg-rose-50 p-3" key={lead.id}><div className="flex items-center justify-between gap-3"><p className="text-sm font-bold text-stone-900">{lead.name}</p><span className="rounded-full bg-rose-600 px-2 py-0.5 text-[9px] font-bold text-white">{lead.status}</span></div><p className="mt-1 text-xs text-stone-500">{lead.projectName}{assistantNames[lead.assignedTo] ? ` · ${assistantNames[lead.assignedTo]}` : ''}</p><p className="mt-2 break-words text-xs text-rose-800">Reason: {lead.closeReason || lead.lastContactNote || 'Not specified'}</p></div>)}
            {lost.length === 0 && <p className="py-8 text-center text-sm text-stone-400">No lost leads for these filters.</p>}
          </div>
        </article>
      </div>
    </section>
  )
}

export default ReportsPage
