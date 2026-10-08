import { retryStatuses, canCloseSale } from '../workflow'
import { useEffect, useState } from 'react'
import { getAssistants } from '../../../services/crmApi'
import LeadDetailsModal from '../components/LeadDetailsModal'
import LeadDateRangeFilters from '../components/LeadDateRangeFilters'
import LeadPagination from '../components/LeadPagination'
import useLeadPage from '../../../hooks/useLeadPage'
import useAdminLeadSelection from '../../../hooks/useAdminLeadSelection'
import AdminLeadBulkActions from '../components/AdminLeadBulkActions'
import { useBranding } from '../../../context/BrandingContext'
import { exportTimezone } from '../leadExport'

function FollowUpsPage({ onLeadUpdated }) {
  const { branding } = useBranding()
  const timezone = exportTimezone(branding.timezone)
  const [dates, setDates] = useState({ from: '', to: '' })
  const [assistantFilter, setAssistantFilter] = useState('')
  const filters = { ...dates, assistant: assistantFilter }
  const { leads: followUps, loading, error, pagination, setPage, refresh } = useLeadPage({ ...filters, timezone, view: 'followUps', pageSize: 10 })
  const [selectedLead, setSelectedLead] = useState(null)
  const [leadMode, setLeadMode] = useState('full')
  const [assistants, setAssistants] = useState([])

  useEffect(() => {
    let active = true
    getAssistants().then((result) => { if (active) setAssistants(result.users) }).catch(() => {})
    return () => { active = false }
  }, [])

  const updateLead = (updatedLead) => {
    refresh()
    setSelectedLead(updatedLead)
    onLeadUpdated?.(updatedLead)
  }

  const now = new Date()
  const today = now.toDateString()
  const assistantNames = Object.fromEntries(assistants.map((assistant) => [assistant.id, assistant.name]))

  const bulkSelection = useAdminLeadSelection(followUps, pagination, filters, onLeadUpdated, refresh)

  return (
    <section>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-stone-950">Follow-ups</h2>
          <p className="mt-1 text-sm text-stone-500">Scheduled lead calls, ratings and sales notes in one place.</p>
        </div>
        <span className="w-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">{pagination.total} scheduled</span>
      </div>

      <LeadDateRangeFilters {...dates} timezone={timezone} label="Scheduled follow-up date" onChange={setDates} />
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
      {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
      <AdminLeadBulkActions selection={bulkSelection} loading={loading} leadCount={followUps.length} />
      {loading ? (
        <p className="mt-6 text-sm text-stone-500">Loading follow-ups...</p>
      ) : followUps.length === 0 ? (
        <div className="mt-6 grid min-h-80 place-items-center rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
          <div><p className="text-lg font-bold text-stone-950">{assistantFilter || dates.from || dates.to ? 'No follow-ups match these filters' : 'No follow-ups scheduled'}</p><p className="mt-2 text-sm text-stone-500">{assistantFilter || dates.from || dates.to ? 'Try another assistant or date range.' : 'Open any lead, set its rating and follow-up date, then it will appear here automatically.'}</p></div>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 xl:grid-cols-2">
          {followUps.map((lead) => {
            const date = new Date(lead.followUpAt)
            const overdue = date < now
            const dueToday = date.toDateString() === today
            return (
              <article className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm transition hover:border-amber-300 hover:shadow-md" key={lead.id}>
              <label className="flex items-center gap-2 border-b border-stone-100 px-5 py-3 text-xs font-bold text-stone-600"><input aria-label={`Select ${lead.name}`} type="checkbox" checked={bulkSelection.selectedIds.includes(lead.id)} onChange={(event) => bulkSelection.toggle(lead.id, event.target.checked)} />Select lead</label>
              <button className="w-full p-5 text-left" onClick={() => { setLeadMode('full'); setSelectedLead(lead) }} type="button">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-lg font-bold text-stone-950">{lead.name}</p>
                    <span className="mt-1 inline-block rounded-full bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-800">{retryStatuses.includes(lead.status) ? `${lead.status} - Call Back` : lead.status}</span>
                    <p className="mt-1 text-xs font-semibold text-amber-700">{lead.projectName} · {lead.phone}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${overdue ? 'bg-rose-100 text-rose-700' : dueToday ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>
                    {overdue ? 'Overdue' : dueToday ? 'Today' : 'Upcoming'}
                  </span>
                </div>
                <div className="mt-4 flex items-center justify-between rounded-xl bg-stone-50 p-3">
                  <span className="text-sm font-bold text-stone-700">{date.toLocaleString()}</span>
                  <span className="text-amber-500">{'★'.repeat(lead.rating || 0)}<span className="text-stone-300">{'★'.repeat(5 - (lead.rating || 0))}</span></span>
                </div>
                <p className="mt-3 text-sm text-stone-500">{lead.followUpNote || 'No follow-up note added.'}</p>
                <p className="mt-3 border-t border-stone-100 pt-3 text-xs font-bold text-stone-600">Assigned to: <span className="text-amber-700">{assistantNames[lead.assignedTo] || 'Unassigned'}</span></p>
              </button>
              {canCloseSale(lead) && <div className="flex justify-end border-t border-stone-100 px-5 py-3"><button className="rounded-xl bg-emerald-600 px-4 py-3 text-xs font-bold text-white" onClick={() => { setLeadMode('sale'); setSelectedLead(lead) }} type="button">Close Sale</button></div>}
              </article>
            )
          })}
        </div>
      )}
      <LeadPagination pagination={pagination} onPageChange={setPage} loading={loading} />
      <LeadDetailsModal lead={selectedLead} mode={leadMode} onArchived={(id) => { const lead = followUps.find((item) => item.id === id); if (lead) onLeadUpdated?.({ ...lead, archivedAt: new Date().toISOString() }); setSelectedLead(null); refresh() }} onClose={() => setSelectedLead(null)} onUpdated={updateLead} />
    </section>
  )
}

export default FollowUpsPage
