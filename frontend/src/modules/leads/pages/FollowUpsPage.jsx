import { retryStatuses, canCloseSale } from '../workflow'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getAssistants, getFollowUpSummary } from '../../../services/crmApi'
import LeadDetailsModal from '../components/LeadDetailsModal'
import LeadDateRangeFilters from '../components/LeadDateRangeFilters'
import LeadPagination from '../components/LeadPagination'
import LeadContactButtons from '../components/LeadContactButtons'
import useLeadPage from '../../../hooks/useLeadPage'
import useAdminLeadSelection from '../../../hooks/useAdminLeadSelection'
import AdminLeadBulkActions from '../components/AdminLeadBulkActions'
import { useBranding } from '../../../context/BrandingContext'
import { exportTimezone } from '../leadExport'
import { leadInitials, statusTone, timeAgo } from '../leadDisplay'

const dueTabs = [
  { key: 'overdue', label: 'Overdue', hint: 'Time has passed — call these first', tone: 'rose' },
  { key: 'today', label: 'Today', hint: 'Scheduled for today', tone: 'blue' },
  { key: 'upcoming', label: 'Upcoming', hint: 'Tomorrow onwards', tone: 'emerald' },
  { key: '', label: 'All', hint: 'Every scheduled follow-up', tone: 'stone' },
]

function FollowUpsPage({ onLeadUpdated }) {
  const { branding } = useBranding()
  const timezone = exportTimezone(branding.timezone)
  const [searchParams, setSearchParams] = useSearchParams()
  const due = ['overdue', 'today', 'upcoming'].includes(searchParams.get('due')) ? searchParams.get('due') : ''
  const [dates, setDates] = useState({ from: '', to: '' })
  const [assistantFilter, setAssistantFilter] = useState('')
  const filters = { ...dates, assistant: assistantFilter, due }
  const { leads: followUps, loading, error, pagination, setPage, refresh } = useLeadPage({ ...filters, timezone, view: 'followUps', pageSize: 10 })
  const [selectedLead, setSelectedLead] = useState(null)
  const [leadMode, setLeadMode] = useState('full')
  const [assistants, setAssistants] = useState([])
  const [summary, setSummary] = useState(null)
  const [summaryRevision, setSummaryRevision] = useState(0)

  useEffect(() => {
    let active = true
    getAssistants().then((result) => { if (active) setAssistants(result.users) }).catch(() => {})
    return () => { active = false }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const load = () => getFollowUpSummary({ timezone, assistant: assistantFilter }, { signal: controller.signal }).then((result) => setSummary(result)).catch(() => {})
    load()
    const interval = window.setInterval(load, 30000)
    return () => { controller.abort(); window.clearInterval(interval) }
  }, [timezone, assistantFilter, summaryRevision])

  const setDue = (value) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set('due', value)
    else next.delete('due')
    setSearchParams(next, { replace: true })
  }

  const updateLead = (updatedLead) => {
    refresh()
    setSummaryRevision((value) => value + 1)
    setSelectedLead(updatedLead)
    onLeadUpdated?.(updatedLead)
  }

  const now = new Date()
  const today = now.toDateString()
  const assistantNames = Object.fromEntries(assistants.map((assistant) => [assistant.id, assistant.name]))
  const counts = summary?.counts || {}
  const behind = (summary?.overdueByAssistant || []).filter((item) => item.overdue > 0)
  const activeTab = dueTabs.find((tab) => tab.key === due)

  const bulkSelection = useAdminLeadSelection(followUps, pagination, filters, onLeadUpdated, refresh)
  const openLead = (lead, mode = 'full') => { setLeadMode(mode); setSelectedLead(lead) }

  return (
    <section>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-stone-950">Follow-ups</h2>
          <p className="mt-1 text-sm text-stone-500">Who needs a call, and when. Overdue first.</p>
        </div>
      </div>

      <div aria-label="Follow-up urgency" className="crm-due-tabs mt-5" role="tablist">
        {dueTabs.map((tab) => (
          <button aria-selected={due === tab.key} className={`crm-due-tab crm-due-tab--${tab.tone} ${due === tab.key ? 'is-active' : ''}`} key={tab.label} onClick={() => setDue(tab.key)} role="tab" type="button">
            <b>{tab.key ? counts[tab.key] ?? '–' : counts.total ?? '–'}</b>
            <span>{tab.label}</span>
            <small>{tab.hint}</small>
          </button>
        ))}
      </div>

      {behind.length > 0 && (
        <section className="crm-behind mt-4" aria-label="Overdue follow-ups by assistant">
          <p className="text-sm font-bold text-stone-950">Overdue by assistant</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {behind.map((item) => {
              const name = item.assistantId ? assistantNames[item.assistantId] || 'Assistant' : 'Unassigned'
              const filterValue = item.assistantId || 'unassigned'
              return (
                <button className={`crm-behind-chip ${assistantFilter === filterValue && due === 'overdue' ? 'is-active' : ''}`} key={filterValue} onClick={() => { setAssistantFilter(filterValue); setDue('overdue') }} type="button">
                  <span className="crm-avatar crm-avatar--rose" aria-hidden="true">{leadInitials(name)}</span>
                  <span className="text-left"><b>{name}</b><small>{item.overdue} overdue · oldest {timeAgo(item.oldest)}</small></span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-xs font-bold text-stone-700">
          Assigned assistant
          <select aria-label="Filter follow-ups by assistant" className="mt-1 min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-base font-normal text-stone-900 outline-none focus:border-amber-500 sm:text-sm" value={assistantFilter} onChange={(event) => setAssistantFilter(event.target.value)}>
            <option value="">All assistants</option>
            <option value="unassigned">Unassigned</option>
            {assistants.map((assistant) => <option key={assistant.id} value={assistant.id}>{assistant.name}{assistant.isActive === false ? ' (Inactive)' : ''}</option>)}
          </select>
        </label>
        {assistantFilter && <button className="min-h-11 rounded-xl px-3 text-sm font-semibold text-amber-800 underline" onClick={() => setAssistantFilter('')} type="button">Clear assistant filter</button>}
      </div>
      <LeadDateRangeFilters {...dates} timezone={timezone} label="Scheduled follow-up date" onChange={setDates} />
      {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
      <AdminLeadBulkActions selection={bulkSelection} loading={loading} leadCount={followUps.length} />
      <p className="mt-5 text-sm font-semibold text-stone-600" role="status">{loading ? 'Loading follow-ups…' : `${pagination.total} ${activeTab?.key ? activeTab.label.toLowerCase() : ''} follow-up${pagination.total === 1 ? '' : 's'}${assistantFilter ? ` for ${assistantFilter === 'unassigned' ? 'unassigned leads' : assistantNames[assistantFilter] || 'this assistant'}` : ''}`}</p>
      {loading && !followUps.length ? null : followUps.length === 0 ? (
        <div className="mt-4 grid min-h-60 place-items-center rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
          <div>
            <p className="text-lg font-bold text-stone-950">{due === 'overdue' ? 'Nothing overdue 🎉' : due === 'today' ? 'No follow-ups today' : assistantFilter || dates.from || dates.to ? 'No follow-ups match these filters' : 'No follow-ups scheduled'}</p>
            <p className="mt-2 text-sm text-stone-500">{due === 'overdue' ? 'Every scheduled call is on time.' : 'Open any lead, update it and schedule the next call — it will show up here.'}</p>
            {due && <button className="mt-4 rounded-xl bg-stone-950 px-4 py-3 text-sm font-bold text-white" onClick={() => setDue('')} type="button">Show all follow-ups</button>}
          </div>
        </div>
      ) : (
        <div className="mt-3 grid gap-4 xl:grid-cols-2">
          {followUps.map((lead) => {
            const date = new Date(lead.followUpAt)
            const overdue = date < now
            const dueToday = date.toDateString() === today
            const urgency = overdue ? 'rose' : dueToday ? 'blue' : 'emerald'
            return (
              <article className={`crm-followup-card crm-followup-card--${urgency}`} key={lead.id}>
                <div className="flex items-start gap-3">
                  <input aria-label={`Select ${lead.name}`} className="mt-3 h-4 w-4 shrink-0" type="checkbox" checked={bulkSelection.selectedIds.includes(lead.id)} onChange={(event) => bulkSelection.toggle(lead.id, event.target.checked)} />
                  <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => openLead(lead)} type="button">
                    <span aria-hidden="true" className={`crm-avatar crm-avatar--${statusTone(lead.status)}`}>{leadInitials(lead.name)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-base font-bold text-stone-950">{lead.name}</span>
                      <span className="block truncate text-xs font-semibold text-stone-500">{lead.projectName} · {lead.phone || 'No phone'}</span>
                    </span>
                  </button>
                  <span className={`crm-status crm-status--${statusTone(lead.status)} shrink-0`}>{retryStatuses.includes(lead.status) ? `${lead.status} · call back` : lead.status}</span>
                </div>
                <div className="crm-followup-when mt-3">
                  <span className="font-bold">{overdue ? 'Overdue' : dueToday ? 'Today' : 'Upcoming'} · {timeAgo(lead.followUpAt)}</span>
                  <span>{date.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <p className="mt-3 text-sm leading-6 text-stone-700">{lead.followUpNote || <span className="text-stone-400">No follow-up note added.</span>}</p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                  <p className="text-xs font-semibold text-stone-500">
                    {assistantNames[lead.assignedTo] || 'Unassigned'}
                    {lead.rating > 0 && <span className="ml-2 text-amber-500">{'★'.repeat(lead.rating)}</span>}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <LeadContactButtons lead={lead} />
                    <button className="crm-small-primary" onClick={() => openLead(lead, 'update')} type="button">Update / reschedule</button>
                    {canCloseSale(lead) && <button className="crm-small-sale" onClick={() => openLead(lead, 'sale')} type="button">Close sale</button>}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
      <LeadPagination pagination={pagination} onPageChange={setPage} loading={loading} />
      <LeadDetailsModal key={`${selectedLead?.id || ''}:${leadMode}`} lead={selectedLead} mode={leadMode} onArchived={(id) => { const lead = followUps.find((item) => item.id === id); if (lead) onLeadUpdated?.({ ...lead, archivedAt: new Date().toISOString() }); setSelectedLead(null); refresh(); setSummaryRevision((value) => value + 1) }} onClose={() => setSelectedLead(null)} onRequestUpdate={() => setLeadMode('update')} onUpdated={updateLead} />
    </section>
  )
}

export default FollowUpsPage
