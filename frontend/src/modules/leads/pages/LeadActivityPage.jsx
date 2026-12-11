import { useEffect, useState } from 'react'
import { getAssistants, getProjects } from '../../../services/crmApi'
import LeadDetailsModal from '../components/LeadDetailsModal'
import LeadPagination from '../components/LeadPagination'
import useLeadPage from '../../../hooks/useLeadPage'
import useAdminLeadSelection from '../../../hooks/useAdminLeadSelection'
import AdminLeadBulkActions from '../components/AdminLeadBulkActions'
import LeadDateRangeFilters from '../components/LeadDateRangeFilters'
import { useBranding } from '../../../context/BrandingContext'
import { exportTimezone } from '../leadExport'
import { isFinishedLead, isScheduledLead, canCloseSale } from '../workflow'
import LeadContactButtons from '../components/LeadContactButtons'
import { leadInitials, statusTone, timeAgo } from '../leadDisplay'

const statuses = ['No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost / Closed']
const emptyFilters = { status: '', assistant: '', project: '', minUpdates: '', sort: '', query: '', from: '', to: '', staleDays: '' }
const quickViews = [
  { label: 'All updated', filters: {} },
  { label: 'Needs attention (7+ days quiet)', filters: { staleDays: '7' }, tone: 'rose' },
  { label: 'No answer', filters: { status: 'No Answer' } },
  { label: 'Follow-up', filters: { status: 'Follow-up' } },
  { label: 'Qualified', filters: { status: 'Qualified' } },
  { label: 'Negotiation', filters: { status: 'Negotiation' } },
  { label: 'Sale closed', filters: { status: 'Sale Closed' } },
  { label: 'Lost / closed', filters: { status: 'Lost / Closed' } },
]
const STALE_DAYS = 7
const updateOptions = [2, 3, 5, 10]
const formatDate = (value) => value && Number.isFinite(new Date(value).getTime()) ? new Date(value).toLocaleString() : 'Not recorded'

function LeadActivityPage({ onLeadUpdated }) {
  const { branding } = useBranding()
  const timezone = exportTimezone(branding.timezone)
  const [assistants, setAssistants] = useState([])
  const [projects, setProjects] = useState([])
  const [selectedLead, setSelectedLead] = useState(null)
  const [reopening, setReopening] = useState(false)
  const [leadMode, setLeadMode] = useState('full')
  const [assistantError, setAssistantError] = useState('')
  const [filters, setFilters] = useState(emptyFilters)

  const { leads, loading, error, pagination, setPage, refresh } = useLeadPage({ ...filters, view: 'activity', timezone, pageSize: 10 })
  const filteredLeads = leads
  useEffect(() => {
    let active = true
    getAssistants().then((result) => { if (active) setAssistants(result.users) }).catch((requestError) => { if (active) setAssistantError(requestError.message) })
    getProjects().then((result) => { if (active) setProjects(result.projects || []) }).catch(() => {})
    return () => { active = false }
  }, [])

  const assistantNames = Object.fromEntries(assistants.map((assistant) => [assistant.id, assistant.name]))
  const hasFilters = Object.values(filters).some(Boolean)
  const updateFilter = (field, value) => setFilters((current) => ({ ...current, [field]: value }))
  const updateLead = (lead) => {
    refresh()
    setSelectedLead(lead)
    onLeadUpdated?.(lead)
  }

  const bulkSelection = useAdminLeadSelection(leads, pagination, filters, onLeadUpdated, refresh)

  return (
    <section>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-stone-950">Lead Activity</h2>
          <p className="mt-1 text-sm text-stone-500">Review updated leads, call attempts and outcomes. New untouched inquiries stay in Leads.</p>
        </div>
        <span className="crm-status crm-status--gold w-fit shrink-0" role="status">{loading ? 'Loading...' : `${pagination.total} lead${pagination.total === 1 ? '' : 's'}`}</span>
      </div>

      <div aria-label="Quick views" className="crm-quick-views mt-5">
        {quickViews.map((view) => {
          const active = (view.filters.status || '') === filters.status && (view.filters.staleDays || '') === filters.staleDays
          return <button aria-pressed={active} className={`${active ? 'is-active' : ''} ${view.tone === 'rose' ? 'is-alert' : ''}`} key={view.label} onClick={() => setFilters((current) => ({ ...current, status: '', staleDays: '', ...view.filters }))} type="button">{view.label}</button>
        })}
      </div>

      <div className="mt-3 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs font-bold text-stone-600">Status
          <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-normal outline-none focus:border-amber-500" onChange={(event) => updateFilter('status', event.target.value)} value={filters.status}>
            <option value="">All Updated</option>
            {statuses.map((status) => <option key={status}>{status}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-stone-600">Assistant
          <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-normal outline-none focus:border-amber-500" onChange={(event) => updateFilter('assistant', event.target.value)} value={filters.assistant}>
            <option value="">All assistants</option><option value="unassigned">Unassigned</option>
            {assistants.map((assistant) => <option key={assistant.id} value={assistant.id}>{assistant.name}{assistant.isActive ? '' : ' (disabled)'}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-stone-600">Project
          <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-normal outline-none focus:border-amber-500" onChange={(event) => updateFilter('project', event.target.value)} value={filters.project}>
            <option value="">All projects</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-stone-600">Number of updates
          <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-normal outline-none focus:border-amber-500" onChange={(event) => updateFilter('minUpdates', event.target.value)} value={filters.minUpdates}>
            <option value="">Any number</option>
            {updateOptions.map((count) => <option key={count} value={count}>{count}+ updates</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-stone-600">Sort by
          <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-normal outline-none focus:border-amber-500" onChange={(event) => updateFilter('sort', event.target.value)} value={filters.sort}>
            <option value="">Latest update first</option>
            <option value="mostUpdates">Most updates first</option>
          </select>
        </label>
        <label className="text-xs font-bold text-stone-600 sm:col-span-2 xl:col-span-2">Search name or phone
          <input className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-normal outline-none focus:border-amber-500" onChange={(event) => updateFilter('query', event.target.value)} placeholder="Customer name or phone number..." type="search" value={filters.query} />
        </label>
        {hasFilters && <button className="w-fit text-xs font-bold text-amber-800 underline" onClick={() => setFilters(emptyFilters)} type="button">Clear filters</button>}
      </div>

      <LeadDateRangeFilters from={filters.from} to={filters.to} timezone={timezone} label="Activity / last updated date" onChange={(dates) => setFilters((current) => ({ ...current, ...dates }))} />
      {(error || assistantError) && <p className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-700" role="alert">{error || `Assistant list could not be loaded: ${assistantError}`}</p>}
      <AdminLeadBulkActions selection={bulkSelection} loading={loading} leadCount={leads.length} />
      {loading ? <p className="mt-6 text-sm text-stone-500">Loading lead activity...</p> : filteredLeads.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
          <p className="text-lg font-bold text-stone-950">{filters.staleDays && Object.values({ ...filters, staleDays: '' }).every((value) => !value) ? 'No quiet leads 🎉' : hasFilters ? 'No leads match these filters' : 'No lead activity yet'}</p>
          <p className="mt-2 text-sm text-stone-500">{filters.staleDays ? 'Every open lead has been updated in the last 7 days.' : hasFilters ? 'Try another status, assistant, project or search term.' : 'Updated leads appear here with their latest notes and next steps.'}</p>
          {hasFilters && <button className="mt-4 rounded-xl bg-stone-950 px-4 py-3 text-sm font-bold text-white" onClick={() => setFilters(emptyFilters)} type="button">Show all updated leads</button>}
        </div>
      ) : <div className="mt-6 space-y-4">
        {filteredLeads.map((lead) => {
          const scheduled = isScheduledLead(lead)
          const finished = isFinishedLead(lead)
          const lost = ['Lost', 'Closed'].includes(lead.status)
          const lastActivity = lead.interactionHistory?.at(-1)
          const tone = statusTone(lead.status)
          const lastTouched = lead.updatedAt || lead.lastContactAt || lead.createdAt
          const quiet = !finished && Date.now() - new Date(lastTouched).getTime() > STALE_DAYS * 86400000
          const late = scheduled && new Date(lead.followUpAt) < new Date()
          return (
            <article className={`crm-activity-card ${quiet ? 'is-quiet' : ''}`} key={lead.id}>
              <header className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
                <div className="flex min-w-0 items-start gap-3">
                  <input aria-label={`Select ${lead.name}`} className="mt-3 h-4 w-4 shrink-0" type="checkbox" checked={bulkSelection.selectedIds.includes(lead.id)} onChange={(event) => bulkSelection.toggle(lead.id, event.target.checked)} />
                  <button aria-label={`Open ${lead.name}`} className="shrink-0" onClick={() => { setLeadMode('full'); setReopening(false); setSelectedLead(lead) }} type="button"><span aria-hidden="true" className={`crm-avatar crm-avatar--${tone}`}>{leadInitials(lead.name)}</span></button>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button className="break-words text-left text-lg font-bold text-stone-950 hover:text-amber-700" onClick={() => { setLeadMode('full'); setReopening(false); setSelectedLead(lead) }} type="button">{lead.name}</button>
                      <span className={`crm-status crm-status--${tone}`}>{lead.status}</span>
                      {lead.updateCount > 0 && <span className="crm-status crm-status--stone" title="Saved calls, emails and notes on this lead">{lead.updateCount} {lead.updateCount === 1 ? 'update' : 'updates'}</span>}
                      {quiet && <span className="crm-status crm-status--rose" title={`No update for more than ${STALE_DAYS} days`}>Quiet {timeAgo(lastTouched).replace(' ago', '')}</span>}
                    </div>
                    <p className="mt-1 break-words text-xs font-semibold text-stone-500">{lead.projectName} · {lead.phone || lead.email || 'No contact details'}</p>
                    <p className="mt-1 text-xs text-stone-500">
                      <b className="text-stone-700">{lead.assignedTo ? assistantNames[lead.assignedTo] || 'Assistant unavailable' : 'Unassigned'}</b>
                      {lead.updatedByNames?.length > 0 && <> · worked on by {lead.updatedByNames.join(', ')}</>}
                      {' · '}<span title={formatDate(lastTouched)}>updated {timeAgo(lastTouched)}</span>
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                  <LeadContactButtons lead={lead} />
                  {lead.status === 'Lost' ? <button className="crm-small-primary" onClick={() => { setLeadMode('full'); setReopening(true); setSelectedLead(lead) }} type="button">Reopen</button>
                    : !finished && <button className="crm-small-primary" onClick={() => { setLeadMode('update'); setReopening(false); setSelectedLead(lead) }} type="button">Update</button>}
                  {canCloseSale(lead) && <button className="crm-small-sale" onClick={() => { setLeadMode('sale'); setReopening(false); setSelectedLead(lead) }} type="button">Close sale</button>}
                </div>
              </header>
              <div className="grid gap-3 px-4 pb-4 sm:px-5 sm:pb-5 lg:grid-cols-2">
                <div className="crm-activity-box">
                  <p className="crm-activity-box-title">Last conversation</p>
                  <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-stone-800">{lead.lastContactNote || lastActivity?.note || 'No conversation note saved.'}</p>
                  {lastActivity && <p className="mt-2 text-xs text-stone-500">{lastActivity.updatedByName || 'Team'} · {timeAgo(lastActivity.contactedAt)}</p>}
                </div>
                <div className={`crm-activity-box ${lost ? 'is-lost' : lead.status === 'Sale Closed' ? 'is-sale' : late ? 'is-late' : scheduled ? 'is-next' : ''}`}>
                  <p className="crm-activity-box-title">{lost ? 'Why it was lost' : lead.status === 'Sale Closed' ? 'Sale closed' : late ? 'Follow-up overdue' : 'Next follow-up'}</p>
                  {scheduled ? <>
                    <p className="mt-1.5 text-sm font-bold text-stone-900">{new Date(lead.followUpAt).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} <span className="font-semibold text-stone-500">· {timeAgo(lead.followUpAt)}</span></p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-700">{lead.followUpNote || lead.task || 'See the latest conversation for the next step.'}</p>
                  </> : <>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-stone-700">{lost ? lead.closeReason || lead.lastContactNote || 'No outcome note saved.' : lead.status === 'Sale Closed' ? `${lead.saleProperty || 'Property'}${lead.saleAmount ? ` · ${lead.saleAmount}` : ''}` : 'No follow-up scheduled. Use Update to set the next call.'}</p>
                    {finished && !lost && lead.status !== 'Sale Closed' && <p className="mt-2 text-xs text-stone-500">This lead is not in active Follow-ups.</p>}
                  </>}
                </div>
              </div>
            </article>
          )
        })}
      </div>}
      <LeadPagination pagination={pagination} onPageChange={setPage} loading={loading} />
      <LeadDetailsModal key={`${selectedLead?.id || ''}:${leadMode}`} lead={selectedLead} mode={leadMode} onRequestUpdate={() => setLeadMode('update')} initialStatus={reopening ? 'Contacted' : ''} onClose={() => setSelectedLead(null)} onUpdated={updateLead} onArchived={(id) => {
        const archived = leads.find((lead) => lead.id === id)
        refresh()
        setSelectedLead(null)
        if (archived) onLeadUpdated?.({ ...archived, archivedAt: new Date().toISOString() })
      }} />
    </section>
  )
}

export default LeadActivityPage
