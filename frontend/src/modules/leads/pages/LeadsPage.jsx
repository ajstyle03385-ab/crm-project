import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getAssistants, getLeads } from '../../../services/crmApi'
import LeadDetailsModal from '../components/LeadDetailsModal'
import LeadTableRow from '../components/LeadTableRow'
import { useBranding } from '../../../context/BrandingContext'
import LeadExportFilters from '../components/LeadExportFilters'
import { downloadLeadCsv, exportTimezone, filterExportLeads, leadDatePreset } from '../leadExport'

function LeadsPage({ refreshKey = 0, onLeadUpdated }) {
  const { branding } = useBranding()
  const [leads, setLeads] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedLead, setSelectedLead] = useState(null)
  const [assistants, setAssistants] = useState([])
  const [filters, setFilters] = useState({ query: '', status: '', source: '', assistant: '' })
  const [searchParams, setSearchParams] = useSearchParams()
  const [datePreset, setDatePreset] = useState('all')
  const [dateRange, setDateRange] = useState({ from: '', to: '' })
  const projectFilter = searchParams.get('project') || ''
  const dateFilter = searchParams.get('date') || ''
  const receivedFrom = searchParams.get('receivedFrom') || ''
  const receivedTo = searchParams.get('receivedTo') || ''
  const timezoneFilter = searchParams.get('timezone') || ''
  const timezone = exportTimezone(timezoneFilter || branding.timezone)
  const effectiveRange = dateFilter ? { from: dateFilter, to: dateFilter } : datePreset === 'custom' ? dateRange : leadDatePreset(datePreset, timezone)
  const invalidRange = Boolean(effectiveRange.from && effectiveRange.to && effectiveRange.from > effectiveRange.to)
  const filteredLeads = filterExportLeads(leads, effectiveRange, timezone).filter((lead) => {
    if (projectFilter && lead.projectId !== projectFilter) return false
    if (receivedFrom && new Date(lead.createdAt) <= new Date(receivedFrom)) return false
    if (receivedTo && new Date(lead.createdAt) > new Date(receivedTo)) return false
    const query = filters.query.trim().toLowerCase()
    if (query && ![lead.name, lead.phone, lead.email, lead.projectName].some((value) => String(value || '').toLowerCase().includes(query))) return false
    if (filters.status && lead.status !== filters.status) return false
    if (filters.source && lead.source !== filters.source) return false
    if (filters.assistant === 'unassigned' && lead.assignedTo) return false
    if (filters.assistant && filters.assistant !== 'unassigned' && lead.assignedTo !== filters.assistant) return false
    return true
  })
  const sources = [...new Set(leads.map((lead) => lead.source).filter(Boolean))].sort()
  const projects = [...new Map(leads.map((lead) => [lead.projectId, lead.projectName])).entries()].sort((first, second) => first[1].localeCompare(second[1]))
  const filteredProjectName = leads.find((lead) => lead.projectId === projectFilter)?.projectName || ''
  const selectedDateLabel = dateFilter ? new Date(`${dateFilter}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : ''

  const clearSummaryDates = (params) => {
    for (const key of ['date', 'receivedFrom', 'receivedTo', 'timezone']) params.delete(key)
  }
  const changeDateRange = (range, preset) => {
    setDateRange(range)
    setDatePreset(preset)
    const params = new URLSearchParams(searchParams)
    clearSummaryDates(params)
    setSearchParams(params)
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
    setLeads((current) => current.map((lead) => lead.id === updatedLead.id ? updatedLead : lead))
    setSelectedLead(updatedLead)
    onLeadUpdated?.(updatedLead)
  }
  const handleLeadArchived = (leadId) => {
    setLeads((current) => current.filter((lead) => lead.id !== leadId))
    setSelectedLead(null)
  }

  useEffect(() => {
    const loadLeads = () => getLeads()
      .then((data) => setLeads(data.leads))
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false))
    loadLeads()
    getAssistants().then((result) => setAssistants(result.users)).catch(() => {})
    const interval = window.setInterval(loadLeads, 10000)
    window.addEventListener('focus', loadLeads)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', loadLeads)
    }
  }, [refreshKey])

  return (
    <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-stone-100 p-6">
        <div><h2 className="text-2xl font-bold text-stone-950">CRM Leads</h2><p className="mt-1 text-sm text-stone-500">Every public project form submission appears here.</p></div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">{filteredLeads.length} leads</span>
      </div>
      <div className="grid gap-3 border-b border-stone-100 bg-stone-50/60 p-4 sm:grid-cols-2 xl:grid-cols-5">
        <input aria-label="Search leads" className="rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm outline-none focus:border-amber-500 xl:col-span-2" onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))} placeholder="Search name, phone, email or project..." value={filters.query} />
        <select aria-label="Filter by status" className="rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm outline-none focus:border-amber-500" onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))} value={filters.status}><option value="">All statuses</option>{['New', 'No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost'].map((status) => <option key={status}>{status}</option>)}</select>
        <select aria-label="Filter by source" className="rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm outline-none focus:border-amber-500" onChange={(event) => setFilters((current) => ({ ...current, source: event.target.value }))} value={filters.source}><option value="">All sources</option>{sources.map((source) => <option key={source}>{source}</option>)}</select>
        <select aria-label="Filter by assistant" className="rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm outline-none focus:border-amber-500" onChange={(event) => setFilters((current) => ({ ...current, assistant: event.target.value }))} value={filters.assistant}><option value="">All assistants</option><option value="unassigned">Unassigned</option>{assistants.map((assistant) => <option key={assistant.id} value={assistant.id}>{assistant.name}</option>)}</select>
      </div>
      {!loading && <div className="px-4 pb-4"><LeadExportFilters
        filters={{ ...effectiveRange, project: projectFilter }} preset={dateFilter ? 'custom' : datePreset} projects={projects} timezone={timezone}
        count={filteredLeads.length} listLabel={filters.status || 'All statuses'} invalidRange={invalidRange}
        onPreset={(preset) => changeDateRange(preset === 'custom' ? effectiveRange : leadDatePreset(preset, timezone), preset)}
        onChange={(change) => {
          if ('project' in change) {
            const params = new URLSearchParams(searchParams)
            if (change.project) params.set('project', change.project)
            else params.delete('project')
            setSearchParams(params)
          } else changeDateRange({ ...effectiveRange, ...change }, 'custom')
        }}
        onReset={() => {
          setDateRange({ from: '', to: '' })
          setDatePreset('all')
          setFilters({ query: '', status: '', source: '', assistant: '' })
          const params = new URLSearchParams(searchParams)
          clearSummaryDates(params)
          params.delete('project')
          setSearchParams(params)
        }}
        onExport={() => {
          if (invalidRange || !filteredLeads.length) return
          try {
            downloadLeadCsv(filteredLeads, { ...effectiveRange, timezone, list: (filters.status || 'all').toLowerCase().replaceAll(' ', '-') })
          } catch {
            setError('Unable to download CSV. Please try again.')
          }
        }}
      /></div>}
      {projectFilter && (
        <div className="m-5 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-amber-900">Showing leads for: <b>{filteredProjectName || 'Selected project'}</b></p>
          <button className="text-xs font-bold text-amber-800 underline" onClick={() => clearFilter('project')} type="button">Remove project filter</button>
        </div>
      )}
      {dateFilter && (
        <div className="m-5 flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-blue-900">Leads received on: <b>{selectedDateLabel}</b> · {filteredLeads.length} result{filteredLeads.length === 1 ? '' : 's'}</p>
          <button className="text-xs font-bold text-blue-800 underline" onClick={() => clearFilter('date')} type="button">Show all dates / total results</button>
        </div>
      )}
      {receivedFrom && (
        <div className="m-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
          <p className="text-sm font-semibold text-blue-900">Leads received since your last visit: {new Date(receivedFrom).toLocaleString()}</p>
          <button className="text-xs font-bold text-blue-800 underline" onClick={() => clearFilter('receivedFrom')} type="button">Show all leads</button>
        </div>
      )}
      {error && <p className="m-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
      {loading ? <p className="p-6 text-sm text-stone-500">Loading leads...</p> : filteredLeads.length === 0 ? (
        <div className="grid min-h-80 place-items-center p-8 text-center"><div><p className="text-lg font-bold text-stone-950">{dateFilter ? 'No leads received on this date' : projectFilter ? 'No leads for this project' : 'No leads received yet'}</p><p className="mt-2 text-sm text-stone-500">{dateFilter ? 'Choose another date or show all dates to see total results.' : projectFilter ? 'This project has not received any leads yet.' : 'Open a project CRM form and submit your first test lead.'}</p></div></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1150px] text-left text-sm">
            <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400"><tr><th className="px-6 py-3">Client</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Project</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">Budget</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Task</th><th className="px-4 py-3">Received</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {filteredLeads.map((lead) => (
                <LeadTableRow key={lead.id} lead={lead} onOpen={setSelectedLead} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <LeadDetailsModal lead={selectedLead} onArchived={handleLeadArchived} onClose={() => setSelectedLead(null)} onUpdated={handleLeadUpdated} />
    </section>
  )
}

export default LeadsPage
