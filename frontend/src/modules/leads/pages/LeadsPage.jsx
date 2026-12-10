import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getAssistants, getLeadListOptions, getLeadsForExport, getProjects } from '../../../services/crmApi'
import LeadDetailsModal from '../components/LeadDetailsModal'
import LeadTableRow from '../components/LeadTableRow'
import LeadPagination from '../components/LeadPagination'
import useLeadPage from '../../../hooks/useLeadPage'
import useAdminLeadSelection from '../../../hooks/useAdminLeadSelection'
import AdminLeadBulkActions from '../components/AdminLeadBulkActions'
import { useBranding } from '../../../context/BrandingContext'
import { crmDateKey } from '../../dashboard/dailyLeadSummary'
import { downloadLeadCsv, exportTimezone } from '../leadExport'
import { leadInitials, statusTone } from '../leadDisplay'
import { resolveLeadPhone } from '../workflow'

function LeadsPage({ refreshKey = 0, onLeadUpdated }) {
  const { branding } = useBranding()
  const [sources, setSources] = useState([])
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [selectedLead, setSelectedLead] = useState(null)
  const [assistants, setAssistants] = useState([])
  const [projects, setProjects] = useState([])
  const [filters, setFilters] = useState({ query: '', status: '', source: '', assistant: '' })
  const [searchParams, setSearchParams] = useSearchParams()
  const projectFilter = searchParams.get('project') || ''
  const urlQuery = searchParams.get('q')
  // The top-bar search opens this page with ?q=…
  useEffect(() => { if (urlQuery !== null) setFilters((current) => ({ ...current, query: urlQuery })) }, [urlQuery])
  const dateFilter = searchParams.get('date') || ''
  const receivedFrom = searchParams.get('receivedFrom') || ''
  const receivedTo = searchParams.get('receivedTo') || ''
  const timezoneFilter = searchParams.get('timezone') || ''
  const timezone = exportTimezone(timezoneFilter || branding.timezone)
  const hasActiveFilters = Boolean(projectFilter || dateFilter || receivedFrom || receivedTo || filters.query.trim() || filters.status || filters.source || filters.assistant)
  const pageFilters = { ...filters, project: projectFilter, date: dateFilter, receivedFrom, receivedTo, timezone: timezoneFilter || Intl.DateTimeFormat().resolvedOptions().timeZone }
  const { leads, loading, error: loadError, pagination, setPage, refresh } = useLeadPage({ ...pageFilters, pageSize: 10 }, refreshKey)
  const filteredLeads = leads
  const filteredProjectName = projects.find((project) => project.id === projectFilter)?.name || leads.find((lead) => lead.projectId === projectFilter)?.projectName || ''
  const selectedDateLabel = dateFilter ? new Date(`${dateFilter}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : ''

  const exportFilteredLeads = async () => {
    if (loading || exporting || !hasActiveFilters || !pagination.total) return
    setExporting(true)
    try {
      const exportLeads = await getLeadsForExport(pageFilters)
      downloadLeadCsv(exportLeads, {
        timezone,
        from: dateFilter || (receivedFrom ? crmDateKey(receivedFrom, timezone) : ''),
        to: dateFilter || (receivedTo ? crmDateKey(receivedTo, timezone) : ''),
        list: (filters.status || 'filtered').toLowerCase().replaceAll(' ', '-'),
      })
    } catch {
      setError('Unable to download CSV. Please try again.')
    } finally { setExporting(false) }
  }

  const clearFilter = (filterName) => {
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete(filterName)
    if (filterName === 'date' || filterName === 'receivedFrom') {
      nextParams.delete('receivedTo')
      nextParams.delete('timezone')
    }
    setSearchParams(nextParams)
  }

  const handleLeadUpdated = (updatedLead) => {
    refresh()
    setSelectedLead(updatedLead)
    onLeadUpdated?.(updatedLead)
  }
  const handleLeadArchived = (leadId) => {
    const archived = leads.find((lead) => lead.id === leadId)
    if (archived) onLeadUpdated?.({ ...archived, archivedAt: new Date().toISOString() })
    refresh()
    setSelectedLead(null)
  }

  useEffect(() => {
    let active = true
    getAssistants().then((result) => { if (active) setAssistants(result.users) }).catch(() => {})
    getLeadListOptions().then((result) => { if (active) setSources(result.sources) }).catch(() => {})
    getProjects().then((result) => { if (active) setProjects(result.projects || []) }).catch(() => {})
    return () => { active = false }
  }, [refreshKey])

  const bulkSelection = useAdminLeadSelection(leads, pagination, pageFilters, onLeadUpdated, refresh)

  return (
    <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-stone-100 p-6">
        <div><h2 className="text-2xl font-bold text-stone-950">CRM Leads</h2><p className="mt-1 text-sm text-stone-500">Every public project form submission appears here.</p></div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">{pagination.total} leads</span>
      </div>
      <div className="grid gap-3 border-b border-stone-100 bg-stone-50/60 p-4 sm:grid-cols-2 xl:grid-cols-6">
        <input aria-label="Search leads" className="rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm outline-none focus:border-amber-500 xl:col-span-2" onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))} placeholder="Search name, phone, email or project..." value={filters.query} />
        <select aria-label="Filter by status" className="rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm outline-none focus:border-amber-500" onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))} value={filters.status}><option value="">All statuses</option>{['New', 'No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost'].map((status) => <option key={status}>{status}</option>)}</select>
        <select aria-label="Filter by source" className="rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm outline-none focus:border-amber-500" onChange={(event) => setFilters((current) => ({ ...current, source: event.target.value }))} value={filters.source}><option value="">All sources</option>{sources.map((source) => <option key={source}>{source}</option>)}</select>
        <select aria-label="Filter by assistant" className="rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm outline-none focus:border-amber-500" onChange={(event) => setFilters((current) => ({ ...current, assistant: event.target.value }))} value={filters.assistant}><option value="">All assistants</option><option value="unassigned">Unassigned</option>{assistants.map((assistant) => <option key={assistant.id} value={assistant.id}>{assistant.name}</option>)}</select>
        <select aria-label="Filter by project" className="rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm outline-none focus:border-amber-500" onChange={(event) => { const nextParams = new URLSearchParams(searchParams); if (event.target.value) nextParams.set('project', event.target.value); else nextParams.delete('project'); setSearchParams(nextParams) }} value={projectFilter}><option value="">All projects</option>{projectFilter && !projects.some((project) => project.id === projectFilter) && <option value={projectFilter}>{filteredProjectName || 'Selected project'}</option>}{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>
      </div>
      {hasActiveFilters && <div className="flex justify-end border-b border-stone-100 px-4 py-3">
        <button className="rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-stone-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50" disabled={loading || exporting || pagination.total === 0} onClick={exportFilteredLeads} type="button">{exporting ? 'Exporting...' : `Export CSV (${pagination.total})`}</button>
      </div>}
      {projectFilter && (
        <div className="m-5 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-amber-900">Showing leads for: <b>{filteredProjectName || 'Selected project'}</b></p>
          <button className="text-xs font-bold text-amber-800 underline" onClick={() => clearFilter('project')} type="button">Remove project filter</button>
        </div>
      )}
      {dateFilter && (
        <div className="m-5 flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-blue-900">Leads received on: <b>{selectedDateLabel}</b> · {pagination.total} result{filteredLeads.length === 1 ? '' : 's'}</p>
          <button className="text-xs font-bold text-blue-800 underline" onClick={() => clearFilter('date')} type="button">Show all dates / total results</button>
        </div>
      )}
      {receivedFrom && (
        <div className="m-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
          <p className="text-sm font-semibold text-blue-900">Leads received since your last visit: {new Date(receivedFrom).toLocaleString()}</p>
          <button className="text-xs font-bold text-blue-800 underline" onClick={() => clearFilter('receivedFrom')} type="button">Show all leads</button>
        </div>
      )}
      {(error || loadError) && <p className="m-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error || loadError}</p>}
      <AdminLeadBulkActions selection={bulkSelection} loading={loading} leadCount={leads.length} />
      {loading ? <p className="p-6 text-sm text-stone-500">Loading leads...</p> : pagination.total === 0 ? (
        <div className="grid min-h-80 place-items-center p-8 text-center"><div><p className="text-lg font-bold text-stone-950">{dateFilter ? 'No leads received on this date' : projectFilter ? 'No leads for this project' : 'No leads received yet'}</p><p className="mt-2 text-sm text-stone-500">{dateFilter ? 'Choose another date or show all dates to see total results.' : projectFilter ? 'This project has not received any leads yet.' : 'Open a project CRM form and submit your first test lead.'}</p></div></div>
      ) : (
        <>
        <ul className="crm-lead-cards sm:hidden">
          {filteredLeads.map((lead) => (
            <li key={lead.id}>
              <input aria-label={`Select ${lead.name}`} checked={bulkSelection.selectedIds.includes(lead.id)} onChange={(event) => bulkSelection.toggle(lead.id, event.target.checked)} type="checkbox" />
              <button className="crm-lead-card" onClick={() => setSelectedLead(lead)} type="button">
                <span aria-hidden="true" className={`crm-avatar crm-avatar--${statusTone(lead.status)}`}>{leadInitials(lead.name)}</span>
                <span className="crm-lead-card-body">
                  <span className="crm-lead-card-top"><b>{lead.name}</b><span className={`crm-status crm-status--${statusTone(lead.status)}`}>{lead.status}</span></span>
                  <span className="crm-lead-card-meta">{lead.projectName}{lead.budget ? ` · ${lead.budget}` : ''}</span>
                  <span className="crm-lead-card-meta">{resolveLeadPhone(lead) || 'No phone'} · {new Date(lead.createdAt).toLocaleDateString()}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[1150px] text-left text-sm">
            <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400"><tr><th className="px-4 py-3"><span className="sr-only">Select lead</span></th><th className="px-6 py-3">Client</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Project</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">Budget</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Task</th><th className="px-4 py-3">Received</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {filteredLeads.map((lead) => (
                <LeadTableRow key={lead.id} lead={lead} onOpen={setSelectedLead} selected={bulkSelection.selectedIds.includes(lead.id)} onSelect={bulkSelection.toggle} />
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
      <LeadPagination pagination={pagination} onPageChange={setPage} loading={loading} />
      <LeadDetailsModal lead={selectedLead} onArchived={handleLeadArchived} onClose={() => setSelectedLead(null)} onUpdated={handleLeadUpdated} />
    </section>
  )
}

export default LeadsPage
