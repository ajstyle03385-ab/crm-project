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

const statuses = ['No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost / Closed']
const emptyFilters = { status: '', assistant: '', project: '', minUpdates: '', sort: '', query: '', from: '', to: '' }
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
        <span className="w-fit shrink-0 rounded-full bg-amber-100 px-3 py-2 text-xs font-bold text-amber-800" role="status">{loading ? 'Loading...' : `${pagination.total} updated leads`}</span>
      </div>

      <div className="mt-5 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-4">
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
          <p className="text-lg font-bold text-stone-950">{hasFilters ? 'No leads match these filters' : 'No lead activity yet'}</p>
          <p className="mt-2 text-sm text-stone-500">{hasFilters ? 'Try another status, assistant, project or search term.' : 'Updated leads appear here with their latest notes and next steps.'}</p>
          {hasFilters && <button className="mt-4 rounded-xl bg-stone-950 px-4 py-3 text-sm font-bold text-white" onClick={() => setFilters(emptyFilters)} type="button">Show all updated leads</button>}
        </div>
      ) : <div className="mt-6 space-y-4">
        {filteredLeads.map((lead) => {
          const scheduled = isScheduledLead(lead)
          const finished = isFinishedLead(lead)
          const lost = ['Lost', 'Closed'].includes(lead.status)
          const lastActivity = lead.interactionHistory?.at(-1)
          const tone = lead.status === 'Sale Closed' ? 'bg-emerald-100 text-emerald-800' : lost ? 'bg-rose-100 text-rose-800' : lead.status === 'No Answer' ? 'bg-sky-100 text-sky-800' : lead.status === 'Call Disconnected' ? 'bg-violet-100 text-violet-800' : 'bg-amber-100 text-amber-800'
          return (
            <article className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm" key={lead.id}>
              <header className="flex flex-col gap-4 border-b border-stone-100 bg-stone-50 p-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><input aria-label={`Select ${lead.name}`} type="checkbox" checked={bulkSelection.selectedIds.includes(lead.id)} onChange={(event) => bulkSelection.toggle(lead.id, event.target.checked)} /><h3 className="break-words text-lg font-bold text-stone-950">{lead.name}</h3><span className={`rounded-full px-3 py-1 text-xs font-bold ${tone}`}>{lead.status}</span>{lead.updateCount > 0 && <span className={`rounded-full px-3 py-1 text-xs font-bold ${lead.updateCount >= 3 ? 'bg-stone-900 text-white' : 'bg-stone-200 text-stone-700'}`} title="Saved calls, emails and notes on this lead">{lead.updateCount} {lead.updateCount === 1 ? 'update' : 'updates'}</span>}</div>
                  <p className="mt-1 break-words text-xs font-semibold text-stone-600">{lead.projectName} · {lead.phone || lead.email || 'No contact details'}</p>
                  <p className="mt-2 text-xs text-stone-500">Assigned assistant: <b className="text-stone-700">{lead.assignedTo ? assistantNames[lead.assignedTo] || 'Assistant unavailable' : 'Unassigned'}</b></p>
                  {lead.updatedByNames?.length > 0 && <p className="mt-1 text-xs text-stone-500">Worked on by: <b className="text-stone-700">{lead.updatedByNames.join(', ')}</b></p>}
                  <p className="mt-1 text-xs text-stone-500">Updated: {formatDate(lead.updatedAt || lead.lastContactAt || lead.createdAt)}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {lead.status === 'Lost' && <button className="rounded-xl bg-amber-400 px-4 py-3 text-xs font-bold text-stone-950" onClick={() => { setLeadMode('full'); setReopening(true); setSelectedLead(lead) }} type="button">Reopen Lead</button>}
                  {canCloseSale(lead) && <button className="rounded-xl bg-emerald-600 px-4 py-3 text-xs font-bold text-white" onClick={() => { setLeadMode('sale'); setReopening(false); setSelectedLead(lead) }} type="button">Close Sale</button>}
                  <button className="w-fit rounded-xl bg-stone-950 px-4 py-3 text-xs font-bold text-white" onClick={() => { setLeadMode('full'); setReopening(false); setSelectedLead(lead) }} type="button">Open complete lead</button>
                </div>
              </header>
              <div className="grid gap-4 p-5 lg:grid-cols-2">
                <div className="rounded-xl bg-stone-50 p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Last conversation / call attempt</p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-stone-700">{lead.lastContactNote || lastActivity?.note || 'No conversation note saved.'}</p>
                  {lastActivity && <p className="mt-3 text-xs text-stone-500">{lastActivity.updatedByName || 'Team'} · {formatDate(lastActivity.contactedAt)}</p>}
                </div>
                <div className={`rounded-xl border p-4 ${lost ? 'border-rose-100 bg-rose-50' : lead.status === 'Sale Closed' ? 'border-emerald-100 bg-emerald-50' : 'border-amber-100 bg-amber-50'}`}>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-stone-600">{lost ? 'Recorded outcome' : lead.status === 'Sale Closed' ? 'Sale closed' : 'Next follow-up'}</p>
                  {scheduled ? <>
                    <p className="mt-2 text-sm font-bold text-stone-900">{formatDate(lead.followUpAt)}</p>
                    <p className="mt-1 text-xs font-bold text-amber-800">{new Date(lead.followUpAt) < new Date() ? 'Overdue' : 'Scheduled'} · {lead.task || 'Contact Lead'}</p>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-stone-700">{lead.followUpNote || 'See the latest conversation for the next step.'}</p>
                  </> : <>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-stone-700">{lost ? lead.closeReason || lead.lastContactNote || 'No outcome note saved.' : lead.status === 'Sale Closed' ? `${lead.saleProperty || 'Property'}${lead.saleAmount ? ` · ${lead.saleAmount}` : ''}` : 'No follow-up scheduled. Open the lead to record the next step.'}</p>
                    {finished && <p className="mt-2 text-xs text-stone-500">This lead is not in active Follow-ups.</p>}
                  </>}
                </div>
              </div>
            </article>
          )
        })}
      </div>}
      <LeadPagination pagination={pagination} onPageChange={setPage} loading={loading} />
      <LeadDetailsModal lead={selectedLead} mode={leadMode} initialStatus={reopening ? 'Contacted' : ''} onClose={() => setSelectedLead(null)} onUpdated={updateLead} onArchived={(id) => {
        const archived = leads.find((lead) => lead.id === id)
        refresh()
        setSelectedLead(null)
        if (archived) onLeadUpdated?.({ ...archived, archivedAt: new Date().toISOString() })
      }} />
    </section>
  )
}

export default LeadActivityPage
