import { isScheduledLead, isPipelineLead } from '../../leads/workflow'
import { useEffect, useMemo, useState } from 'react'
import { getAssistants, getLeads, getProjects } from '../../../services/crmApi'
import { useBranding } from '../../../context/BrandingContext'
import { formatRevenue, groupLostReasons, parseSaleAmount, percentChange, previousPeriod, reportPreset } from '../reportMath'
import { leadInitials, statusTone, timeAgo } from '../../leads/leadDisplay'
import {
  buildAssistantResponseAndWork,
  evaluateLeadResponse,
} from '../leadResponseMetrics'

const statuses = ['New', 'No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost']
const emptyFilters = { from: '', to: '', project: '', source: '', status: '', rating: '', assistant: '' }
const presets = [['all', 'All time'], ['thisMonth', 'This month'], ['lastMonth', 'Last month'], ['last7', 'Last 7 days'], ['last30', 'Last 30 days'], ['thisYear', 'This year']]
const seriousStatuses = ['Qualified', 'Negotiation', 'Sale Closed']

const badgeTones = {
  emerald: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  blue: 'bg-blue-100 text-blue-800 border-blue-200',
  amber: 'bg-amber-100 text-amber-800 border-amber-200',
  rose: 'bg-rose-100 text-rose-800 border-rose-200',
  stone: 'bg-stone-100 text-stone-700 border-stone-200',
}

// 'Lost' and 'Closed' (closed without a sale) are shown together as Lost / Closed across the CRM.
const isLostLead = (lead) => ['Lost', 'Closed'].includes(lead.status)
const closeRate = (sales, total) => (total ? Math.round((sales / total) * 100) : 0)
const latest = (lead, ...fields) => Math.max(...fields.map((field) => new Date(lead[field] || 0).getTime()).filter(Number.isFinite), 0)

function Delta({ value, invert = false, label = 'vs previous period' }) {
  if (value === undefined) return null
  if (value === null) return <span className="crm-delta is-new" title={label}>New</span>
  const good = invert ? value < 0 : value > 0
  return <span className={`crm-delta ${value === 0 ? '' : good ? 'is-up' : 'is-down'}`} title={label}>{value > 0 ? '▲' : value < 0 ? '▼' : '•'} {Math.abs(value)}%</span>
}

function KpiCard({ label, value, detail, tone, delta, invert, onClick }) {
  const Tag = onClick ? 'button' : 'article'
  return (
    <Tag className={`crm-kpi crm-kpi--${tone}`} onClick={onClick} type={onClick ? 'button' : undefined}>
      <span className="crm-kpi-label">{label}</span>
      <span className="crm-kpi-value">{value}</span>
      <span className="crm-kpi-foot"><span>{detail}</span><Delta invert={invert} value={delta} /></span>
    </Tag>
  )
}

function MiniStat({ label, value, detail, tone = 'stone' }) {
  return (
    <article className={`crm-mini-stat crm-mini-stat--${tone}`}>
      <span className="crm-mini-stat-value">{value}</span>
      <span className="crm-mini-stat-label">{label}</span>
      {detail && <span className="crm-mini-stat-detail">{detail}</span>}
    </article>
  )
}

function Panel({ title, subtitle, action, children, className = '' }) {
  return (
    <article className={`crm-report-panel ${className}`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><h3 className="text-lg font-bold text-stone-950">{title}</h3>{subtitle && <p className="mt-0.5 text-xs text-stone-500">{subtitle}</p>}</div>
        {action}
      </header>
      {children}
    </article>
  )
}

function HorizontalBars({ items, emptyText, onSelect }) {
  const maximum = Math.max(...items.map((item) => item.value), 1)
  if (items.every((item) => item.value === 0)) return <p className="py-10 text-center text-sm text-stone-400">{emptyText}</p>
  return (
    <div className="mt-4 space-y-3">
      {items.filter((item) => item.value > 0).map((item) => (
        <button className="crm-bar-row" disabled={!onSelect} key={item.label} onClick={() => onSelect?.(item)} type="button">
          <span className="mb-1 flex items-center justify-between gap-3 text-xs">
            <span className="truncate font-semibold text-stone-700">{item.label}</span>
            <span className="shrink-0 text-stone-500"><b className="text-stone-950">{item.value}</b>{item.note ? ` · ${item.note}` : ''}</span>
          </span>
          <span className="crm-bar-track"><span className={`crm-bar-fill crm-bar-fill--${item.tone || 'navy'}`} style={{ width: `${(item.value / maximum) * 100}%` }} /></span>
        </button>
      ))}
    </div>
  )
}

function Funnel({ steps }) {
  const top = Math.max(steps[0]?.value || 0, 1)
  return (
    <ol className="crm-funnel mt-4">
      {steps.map((step, index) => {
        const previous = steps[index - 1]?.value
        return (
          <li key={step.label}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-bold text-stone-800">{step.label}</span>
              <span className="text-sm text-stone-500"><b className="text-lg text-stone-950">{step.value}</b> · {Math.round((step.value / top) * 100)}%</span>
            </div>
            <div className="crm-funnel-track"><span className={`crm-funnel-fill crm-funnel-fill--${index}`} style={{ width: `${Math.max((step.value / top) * 100, step.value ? 3 : 0)}%` }} /></div>
            {index > 0 && <p className="mt-1 text-xs text-stone-500">{previous ? `${Math.round((step.value / previous) * 100)}% of the step before` : '—'} · {step.hint}</p>}
            {index === 0 && <p className="mt-1 text-xs text-stone-500">{step.hint}</p>}
          </li>
        )
      })}
    </ol>
  )
}

function TrendChart({ items }) {
  const width = 720
  const height = 250
  const padding = 34
  const maximum = Math.max(...items.flatMap((item) => [item.leads, item.closed]), 1)
  const x = (index) => padding + (index * (width - padding * 2)) / Math.max(items.length - 1, 1)
  const y = (value) => height - padding - (value / maximum) * (height - padding * 2)
  const points = (field) => items.map((item, index) => `${x(index)},${y(item[field])}`).join(' ')
  const area = `${x(0)},${y(0)} ${points('leads')} ${x(items.length - 1)},${y(0)}`
  return <div className="mt-4 overflow-x-auto"><svg aria-label="Monthly leads and sales trend" className="crm-trend min-w-[620px]" role="img" viewBox={`0 0 ${width} ${height}`}>
    <defs><linearGradient id="crm-trend-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#3a5596" stopOpacity="0.28" /><stop offset="100%" stopColor="#3a5596" stopOpacity="0" /></linearGradient></defs>
    {[0, 0.25, 0.5, 0.75, 1].map((step) => <line className="crm-trend-grid" key={step} strokeWidth="1" x1={padding} x2={width - padding} y1={y(maximum * step)} y2={y(maximum * step)} />)}
    <polygon fill="url(#crm-trend-fill)" points={area} />
    <polyline className="crm-trend-leads" fill="none" points={points('leads')} strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.5" />
    <polyline className="crm-trend-sales" fill="none" points={points('closed')} strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.5" />
    {items.map((item, index) => <g key={item.label}>
      <circle className="crm-trend-leads-dot" cx={x(index)} cy={y(item.leads)} r="5"><title>{`${item.label}: ${item.leads} leads`}</title></circle>
      <text className="crm-trend-value" textAnchor="middle" x={x(index)} y={y(item.leads) - 11}>{item.leads}</text>
      <circle className="crm-trend-sales-dot" cx={x(index)} cy={y(item.closed)} r="5"><title>{`${item.label}: ${item.closed} sales`}</title></circle>
      {item.closed > 0 && <text className="crm-trend-value is-sales" textAnchor="middle" x={x(index)} y={y(item.closed) + 20}>{item.closed}</text>}
      <text className="crm-trend-label" textAnchor="middle" x={x(index)} y={height - 8}>{item.label}</text>
    </g>)}
  </svg></div>
}

function ReportsPage() {
  const { branding } = useBranding()
  const [leads, setLeads] = useState([])
  const [projects, setProjects] = useState([])
  const [assistants, setAssistants] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState(emptyFilters)
  const [preset, setPreset] = useState('all')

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

  const matchesFilters = (lead, range) => {
    const received = new Date(lead.createdAt)
    if (range.from && received < new Date(`${range.from}T00:00:00`)) return false
    if (range.to && received > new Date(`${range.to}T23:59:59`)) return false
    if (filters.project && lead.projectId !== filters.project) return false
    if (filters.source && lead.source !== filters.source) return false
    if (filters.status && (filters.status === 'Lost' ? !isLostLead(lead) : lead.status !== filters.status)) return false
    if (filters.rating && Number(lead.rating || 0) !== Number(filters.rating)) return false
    if (filters.assistant) {
      if (filters.assistant === 'unassigned' && lead.assignedTo) return false
      if (filters.assistant !== 'unassigned' && lead.assignedTo !== filters.assistant) return false
    }
    return true
  }
  const filteredLeads = useMemo(() => leads.filter((lead) => matchesFilters(lead, filters)), [filters, leads]) // eslint-disable-line react-hooks/exhaustive-deps
  const comparison = previousPeriod(filters.from, filters.to)
  const previousLeads = useMemo(() => comparison ? leads.filter((lead) => matchesFilters(lead, comparison)) : null, [comparison?.from, comparison?.to, filters, leads]) // eslint-disable-line react-hooks/exhaustive-deps

  const now = new Date()
  const scheduled = filteredLeads.filter(isScheduledLead)
  const overdue = scheduled.filter((lead) => new Date(lead.followUpAt) < now && !['Closed', 'Sale Closed', 'Lost'].includes(lead.status))
  const pipeline = filteredLeads.filter(isPipelineLead)
  const closed = filteredLeads.filter((lead) => lead.status === 'Sale Closed')
  const lost = filteredLeads.filter(isLostLead)
  const totalRevenue = closed.reduce((total, lead) => total + parseSaleAmount(lead.saleAmount), 0)
  const previousClosed = previousLeads?.filter((lead) => lead.status === 'Sale Closed') || []
  const previousRevenue = previousClosed.reduce((total, lead) => total + parseSaleAmount(lead.saleAmount), 0)
  const deltas = previousLeads ? {
    leads: percentChange(filteredLeads.length, previousLeads.length),
    sales: percentChange(closed.length, previousClosed.length),
    revenue: percentChange(totalRevenue, previousRevenue),
    closeRate: percentChange(closeRate(closed.length, filteredLeads.length), closeRate(previousClosed.length, previousLeads.length)),
  } : {}
  const worked = filteredLeads.filter((lead) => lead.status !== 'New')
  const serious = filteredLeads.filter((lead) => seriousStatuses.includes(lead.status))
  const funnelSteps = [
    { label: 'Leads received', value: filteredLeads.length, hint: 'Every inquiry in this report' },
    { label: 'Contacted / worked', value: worked.length, hint: 'Someone called or updated it' },
    { label: 'Serious buyers', value: serious.length, hint: 'Qualified, negotiating or bought' },
    { label: 'Sales closed', value: closed.length, hint: 'Converted into a sale' },
  ]
  const lostReasons = groupLostReasons(lost.map((lead) => lead.closeReason || lead.lastContactNote))
  const recentClosed = [...closed].sort((first, second) => latest(second, 'saleDate', 'updatedAt') - latest(first, 'saleDate', 'updatedAt'))
  const recentLost = [...lost].sort((first, second) => latest(second, 'updatedAt') - latest(first, 'updatedAt'))
  const sortedOverdue = [...overdue].sort((first, second) => new Date(first.followUpAt) - new Date(second.followUpAt))
  const applyPreset = (key) => { setPreset(key); setFilters((current) => ({ ...current, ...reportPreset(key) })) }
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

  const statusData = statuses.map((status) => ({
    label: status === 'Lost' ? 'Lost / Closed' : status,
    status,
    value: filteredLeads.filter((lead) => status === 'Lost' ? isLostLead(lead) : lead.status === status).length,
    tone: statusTone(status),
  }))
  const sourceData = sources.map((source) => {
    const sourceLeads = filteredLeads.filter((lead) => lead.source === source)
    const sales = sourceLeads.filter((lead) => lead.status === 'Sale Closed').length
    return { label: source, source, value: sourceLeads.length, rate: closeRate(sales, sourceLeads.length), note: `${sales} sale${sales === 1 ? '' : 's'} · ${closeRate(sales, sourceLeads.length)}% close`, tone: 'navy' }
  }).sort((first, second) => second.value - first.value)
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
      revenue: projectLeads.filter((lead) => lead.status === 'Sale Closed').reduce((total, lead) => total + parseSaleAmount(lead.saleAmount), 0),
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

  // Discipline uses every lead (not the date filter): ignored leads, quick Lost marking and pushed follow-ups.
  const discipline = useMemo(() => {
    const nowMs = Date.now()
    const cutoff = nowMs - 7 * 86400000
    const weekAgo = nowMs - 7 * 86400000
    return assistants
      .filter((assistant) => !filters.assistant || filters.assistant === assistant.id)
      .map((assistant) => {
        const mine = leads.filter((lead) => lead.assignedTo === assistant.id)
        const quiet = mine.filter((lead) => !['Sale Closed', 'Lost', 'Closed'].includes(lead.status)
          && (!lead.followUpAt || new Date(lead.followUpAt).getTime() < nowMs)
          && new Date(lead.lastContactAt || lead.assignedAt || lead.createdAt).getTime() < cutoff).length
        const lostDays = {}
        let lostWeek = 0
        for (const lead of leads) {
          for (const entry of lead.interactionHistory || []) {
            const at = new Date(entry.contactedAt).getTime()
            if (!['Lost', 'Closed'].includes(entry.status) || at < weekAgo) continue
            if (String(entry.updatedById || '') !== assistant.id && entry.updatedByName !== assistant.name) continue
            lostWeek += 1
            const day = new Date(at).toDateString()
            lostDays[day] = (lostDays[day] || 0) + 1
          }
        }
        const maxLostInDay = Math.max(0, ...Object.values(lostDays))
        const pushed = mine.filter((lead) => (lead.rescheduleCount || 0) >= 3).length
        return { id: assistant.id, name: assistant.name, open: mine.filter((lead) => !['Sale Closed', 'Lost', 'Closed'].includes(lead.status)).length, quiet, lostWeek, maxLostInDay, pushed }
      })
      .sort((first, second) => second.quiet - first.quiet || second.lostWeek - first.lostWeek)
  }, [assistants, filters.assistant, leads])

  const updateFilter = (field, value) => setFilters((current) => ({ ...current, [field]: value }))
  const resetFilters = () => {
    setFilters(emptyFilters)
    setPreset('all')
  }
  const activeFilterCount = Object.values(filters).filter(Boolean).length

  if (loading) return <p className="text-sm text-stone-500">Preparing live reports...</p>

  const periodLabel = filters.from || filters.to ? `${filters.from ? new Date(`${filters.from}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Start'} – ${filters.to ? new Date(`${filters.to}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'today'}` : 'All time'
  const best = [...projectRows].filter((project) => project.total >= 3).sort((first, second) => (second.closed / second.total) - (first.closed / first.total))[0]
  const bestSource = [...sourceData].filter((item) => item.value >= 3).sort((first, second) => second.rate - first.rate || second.value - first.value)[0]

  return (
    <section className="crm-reports print:bg-white">
      <div className="crm-report-hero">
        <div className="min-w-0">
          <p className="crm-hero-date">Reports · {periodLabel}</p>
          <h2 className="mt-1 text-2xl font-extrabold text-white sm:text-3xl">Sales &amp; team performance</h2>
          <p className="mt-1 text-sm text-white/75">
            {filteredLeads.length} leads · {closed.length} sales · {formatRevenue(totalRevenue, branding.currency)} revenue
            {comparison ? ` · compared with the previous ${comparison.days} days` : ' · pick a period to compare with the one before'}
          </p>
        </div>
        <button className="crm-hero-primary print:hidden" onClick={() => window.print()} type="button">Print / Save PDF</button>
      </div>

      {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}

      <div className="print:hidden mt-5">
        <div aria-label="Report period" className="crm-quick-views">
          {presets.map(([key, label]) => <button aria-pressed={preset === key} className={preset === key ? 'is-active' : ''} key={key} onClick={() => applyPreset(key)} type="button">{label}</button>)}
        </div>
        <div className="mt-3 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-7">
          <label className="crm-report-filter">From<input onChange={(event) => { setPreset('custom'); updateFilter('from', event.target.value) }} type="date" value={filters.from} /></label>
          <label className="crm-report-filter">To<input onChange={(event) => { setPreset('custom'); updateFilter('to', event.target.value) }} type="date" value={filters.to} /></label>
          <label className="crm-report-filter">Assistant<select onChange={(event) => updateFilter('assistant', event.target.value)} value={filters.assistant}><option value="">All users</option><option value="unassigned">Unassigned</option>{assistants.map((assistant) => <option key={assistant.id} value={assistant.id}>{assistant.name}</option>)}</select></label>
          <label className="crm-report-filter">Project<select onChange={(event) => updateFilter('project', event.target.value)} value={filters.project}><option value="">All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
          <label className="crm-report-filter">Source<select onChange={(event) => updateFilter('source', event.target.value)} value={filters.source}><option value="">All sources</option>{sources.map((source) => <option key={source}>{source}</option>)}</select></label>
          <label className="crm-report-filter">Status<select onChange={(event) => updateFilter('status', event.target.value)} value={filters.status}><option value="">All statuses</option>{statuses.map((status) => <option key={status} value={status}>{status === 'Lost' ? 'Lost / Closed' : status}</option>)}</select></label>
          <label className="crm-report-filter">Rating<select onChange={(event) => updateFilter('rating', event.target.value)} value={filters.rating}><option value="">All ratings</option>{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} stars</option>)}</select></label>
        </div>
        {activeFilterCount > 0 && <button className="mt-2 text-xs font-bold text-amber-700 underline" onClick={resetFilters} type="button">Reset all filters ({activeFilterCount})</button>}
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard delta={deltas.leads} detail="Received in this period" label="Leads" tone="navy" value={filteredLeads.length} />
        <KpiCard delta={deltas.sales} detail={`${closeRate(closed.length, filteredLeads.length)}% close rate`} label="Sales closed" tone="emerald" value={closed.length} />
        <KpiCard delta={deltas.revenue} detail={closed.length ? `Avg deal ${formatRevenue(totalRevenue / closed.length, branding.currency)}` : 'No sales yet'} label="Revenue" tone="gold" value={formatRevenue(totalRevenue, branding.currency)} />
        <KpiCard detail={overallResponseSummary.responseScore >= 75 ? 'Fast response' : overallResponseSummary.responseScore >= 50 ? 'On-time response' : 'Slow response — call new leads sooner'} label="Response score" tone={overallResponseSummary.tone} value={`${overallResponseSummary.responseScore}%`} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <MiniStat detail={`${overallResponseSummary.untouchedCount} still new`} label="Leads worked" tone={overallResponseSummary.rate >= 75 ? 'emerald' : overallResponseSummary.rate >= 50 ? 'blue' : 'rose'} value={`${overallResponseSummary.rate}%`} />
        <MiniStat detail="With a next call date" label="Follow-ups" tone="blue" value={scheduled.length} />
        <MiniStat detail="Time has passed" label="Overdue" tone={overdue.length ? 'rose' : 'stone'} value={overdue.length} />
        <MiniStat detail="No next call set" label="Pipeline" value={pipeline.length} />
        <MiniStat detail={`${closeRate(lost.length, filteredLeads.length)}% of leads`} label="Lost / closed" tone="rose" value={lost.length} />
        <MiniStat detail={`${rated.length} rated leads`} label="Avg rating" tone="gold" value={`${averageRating}★`} />
      </div>

      {(best || bestSource) && <div className="crm-insights mt-4">
        {best && <p>🏆 Best converting project: <b>{best.name}</b> — {closeRate(best.closed, best.total)}% of {best.total} leads became sales.</p>}
        {bestSource && <p>📣 Best converting source: <b>{bestSource.label}</b> — {bestSource.value} leads, {bestSource.note}.</p>}
        {overdue.length > 0 && <p>⏰ <b>{overdue.length}</b> follow-up{overdue.length === 1 ? ' is' : 's are'} overdue — the oldest since {timeAgo(sortedOverdue[0]?.followUpAt)}.</p>}
      </div>}

      <div className="mt-5 grid gap-5 xl:grid-cols-5">
        <Panel className="xl:col-span-2" subtitle="How many leads move to each next step." title="Conversion funnel"><Funnel steps={funnelSteps} /></Panel>
        <Panel className="xl:col-span-3" action={<div className="flex gap-4 text-xs font-bold"><span className="flex items-center gap-2 text-stone-700"><i className="crm-legend crm-legend--navy" />Leads</span><span className="flex items-center gap-2 text-stone-700"><i className="crm-legend crm-legend--gold" />Sales closed</span></div>} subtitle="Monthly incoming leads versus sales closed." title="Six-month trend"><TrendChart items={trendData} /></Panel>
      </div>

      <Panel className="mt-5" subtitle="Open leads nobody worked on for 7+ days, leads marked Lost in the last 7 days, and follow-ups pushed back 3+ times." title="Team discipline">
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-stone-400"><tr><th className="py-2 pr-4" scope="col">Assistant</th><th className="px-3 py-2" scope="col">Open leads</th><th className="px-3 py-2" scope="col">Ignored 7+ days</th><th className="px-3 py-2" scope="col">Lost this week</th><th className="px-3 py-2" scope="col">Pushed back 3+ times</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {discipline.map((row) => (
                <tr key={row.id}>
                  <th className="py-3 pr-4 font-normal" scope="row"><span className="flex items-center gap-3"><span aria-hidden="true" className={`crm-avatar crm-avatar--${row.quiet ? 'rose' : 'emerald'}`}>{leadInitials(row.name)}</span><b className="text-stone-950">{row.name}</b></span></th>
                  <td className="px-3 py-3">{row.open}</td>
                  <td className="px-3 py-3">{row.quiet ? <span className="crm-discipline-flag">{row.quiet} ignored</span> : <span className="font-semibold text-emerald-700">✓ None</span>}</td>
                  <td className="px-3 py-3"><b>{row.lostWeek}</b>{row.maxLostInDay >= 5 && <span className="crm-discipline-flag ml-2" title="Many leads marked Lost on a single day — check the reasons">⚠ {row.maxLostInDay} in one day</span>}</td>
                  <td className="px-3 py-3">{row.pushed ? <span className="crm-discipline-flag">{row.pushed} lead{row.pushed === 1 ? '' : 's'}</span> : <span className="text-stone-400">—</span>}</td>
                </tr>
              ))}
              {discipline.length === 0 && <tr><td className="py-8 text-center text-stone-400" colSpan="5">No assistant accounts.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel subtitle="Tap a status to filter the whole report." title="Where leads stand"><HorizontalBars emptyText="No status data for these filters." items={statusData} onSelect={(item) => updateFilter('status', filters.status === item.status ? '' : item.status)} /></Panel>
        <Panel subtitle="Which sources bring leads — and which ones turn into sales." title="Lead sources"><HorizontalBars emptyText="No source data for these filters." items={sourceData} onSelect={(item) => updateFilter('source', filters.source === item.source ? '' : item.source)} /></Panel>
      </div>

      <article className="crm-report-panel mt-5 overflow-hidden !p-0">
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
                    <span className="flex items-center gap-3"><span aria-hidden="true" className="crm-avatar crm-avatar--blue">{leadInitials(assistant.name)}</span><span><span className="block font-bold text-stone-950">{assistant.name}</span><span className="block text-[11px] text-stone-400">@{assistant.username}</span></span></span>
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

      <article className="crm-report-panel mt-5 overflow-hidden !p-0">
        <div className="border-b border-stone-100 p-5">
          <h3 className="text-lg font-bold text-stone-950" id="project-performance-caption">Project performance</h3>
          <p className="mt-1 text-xs text-stone-500">Lead workload and outcomes grouped by project.</p>
        </div>
        <div aria-labelledby="project-performance-caption" className="overflow-x-auto" role="region" tabIndex={0}>
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400"><tr><th className="px-5 py-3" scope="col">Project</th><th className="px-4 py-3" scope="col">Total leads</th><th className="px-4 py-3" scope="col">Pipeline</th><th className="px-4 py-3" scope="col">Follow-ups</th><th className="px-4 py-3" scope="col">Sales closed</th><th className="px-4 py-3" scope="col">Close rate</th><th className="px-4 py-3" scope="col">Lost</th><th className="px-4 py-3" scope="col">Lost rate</th><th className="px-4 py-3" scope="col">Revenue</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {projectRows.map((project) => <tr key={project.id}><th className="px-5 py-4 font-bold text-stone-900" scope="row">{project.name}</th><td className="px-4 py-4">{project.total}</td><td className="px-4 py-4">{project.pipeline}</td><td className="px-4 py-4">{project.followUps}</td><td className="px-4 py-4 font-bold text-emerald-700">{project.closed}</td><td className="px-4 py-4"><span className="flex items-center gap-2"><b>{closeRate(project.closed, project.total)}%</b><span className="crm-bar-track w-16"><span className="crm-bar-fill crm-bar-fill--emerald" style={{ width: `${closeRate(project.closed, project.total)}%` }} /></span></span></td><td className="px-4 py-4 font-bold text-rose-600">{project.lost}</td><td className="px-4 py-4">{closeRate(project.lost, project.total)}%</td><td className="px-4 py-4 font-semibold text-stone-800">{project.revenue ? formatRevenue(project.revenue, branding.currency) : '—'}</td></tr>)}
              {projectRows.length === 0 && <tr><td className="px-5 py-10 text-center text-stone-400" colSpan="9">No project data matches these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </article>

      <article className="crm-report-panel mt-5 overflow-hidden !p-0">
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

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel subtitle="Similar reasons grouped together, with real examples the team wrote." title="Why leads were lost">
          {lostReasons.length ? <ul className="mt-4 grid gap-4">
            {lostReasons.map((reason) => (
              <li key={reason.label}>
                <div className="flex items-baseline justify-between gap-3 text-sm"><span className="truncate font-semibold text-stone-700">{reason.label}</span><span className="shrink-0 text-stone-500"><b className="text-stone-950">{reason.count}</b> · {reason.share}%</span></div>
                <span className="crm-bar-track mt-1.5 block"><span className="crm-bar-fill crm-bar-fill--rose" style={{ width: `${Math.max(4, (reason.count / lostReasons.reduce((max, item) => Math.max(max, item.count), 1)) * 100)}%` }} /></span>
                <ul className="mt-1.5 grid gap-0.5">{reason.examples.map((example) => <li className="truncate text-xs italic text-stone-500" key={example} title={example}>“{example}”</li>)}</ul>
              </li>
            ))}
          </ul> : <p className="py-8 text-center text-sm text-stone-400">No lost reasons recorded.</p>}
        </Panel>
        <Panel subtitle="Oldest first — these need a call now." title={`Overdue follow-ups (${overdue.length})`}>
          <div className="mt-4 space-y-2">
            {sortedOverdue.slice(0, 6).map((lead) => <div className="crm-report-row is-rose" key={lead.id}><span aria-hidden="true" className="crm-avatar crm-avatar--rose">{leadInitials(lead.name)}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-stone-900">{lead.name}</p><p className="truncate text-xs text-stone-500">{lead.projectName} · {assistantNames[lead.assignedTo] || 'Unassigned'}</p></div><span className="shrink-0 text-xs font-bold text-rose-700">{timeAgo(lead.followUpAt)}</span></div>)}
            {overdue.length === 0 && <p className="py-8 text-center text-sm text-stone-400">No overdue follow-ups 🎉</p>}
          </div>
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <article className="crm-report-panel">
          <h3 className="text-lg font-bold text-stone-950">Recently closed</h3>
          <div className="mt-4 space-y-3">
            {recentClosed.slice(0, 8).map((lead) => <div className="rounded-xl bg-emerald-50 p-3" key={lead.id}><div className="flex items-center justify-between gap-3"><p className="text-sm font-bold text-stone-900">{lead.name}</p><span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[9px] font-bold text-white">Sale Closed</span></div><p className="mt-1 text-xs text-stone-500">{lead.projectName} · {lead.saleProperty}</p><p className="mt-2 text-sm font-bold text-emerald-800">{lead.saleAmount || 'Amount not specified'}</p><p className="mt-1 text-[10px] text-stone-600">Closed by: {lead.saleClosedByName || 'Admin'} · Commission: {lead.saleCommission || '0%'} · Payment: {lead.salePaymentStatus || 'Not specified'}</p></div>)}
            {closed.length === 0 && <p className="py-8 text-center text-sm text-stone-400">No closed sales for these filters.</p>}
          </div>
        </article>
        <article className="crm-report-panel">
          <h3 className="text-lg font-bold text-stone-950">Recently lost</h3>
          <div className="mt-4 space-y-3">
            {recentLost.slice(0, 8).map((lead) => <div className="rounded-xl bg-rose-50 p-3" key={lead.id}><div className="flex items-center justify-between gap-3"><p className="text-sm font-bold text-stone-900">{lead.name}</p><span className="rounded-full bg-rose-600 px-2 py-0.5 text-[9px] font-bold text-white">{lead.status}</span></div><p className="mt-1 text-xs text-stone-500">{lead.projectName}{assistantNames[lead.assignedTo] ? ` · ${assistantNames[lead.assignedTo]}` : ''}</p><p className="mt-2 break-words text-xs text-rose-800">Reason: {lead.closeReason || lead.lastContactNote || 'Not specified'}</p></div>)}
            {lost.length === 0 && <p className="py-8 text-center text-sm text-stone-400">No lost leads for these filters.</p>}
          </div>
        </article>
      </div>
    </section>
  )
}

export default ReportsPage
