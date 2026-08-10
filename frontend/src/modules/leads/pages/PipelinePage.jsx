import { useEffect, useMemo, useState } from 'react'
import { getLeads } from '../../../services/crmApi'
import LeadDetailsModal from '../components/LeadDetailsModal'

function PipelinePage({ onLeadUpdated }) {
  const [leads, setLeads] = useState([])
  const [selectedLead, setSelectedLead] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const loadLeads = () => getLeads()
      .then((result) => setLeads(result.leads))
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false))
    loadLeads()
    const interval = window.setInterval(loadLeads, 10000)
    return () => window.clearInterval(interval)
  }, [])

  const pipelineLeads = useMemo(
    () => leads.filter((lead) => lead.status !== 'New' && !lead.followUpAt && !['Sale Closed', 'Lost'].includes(lead.status)).sort((first, second) => new Date(second.updatedAt) - new Date(first.updatedAt)),
    [leads],
  )

  const updateLead = (updatedLead) => {
    setLeads((current) => current.map((lead) => lead.id === updatedLead.id ? updatedLead : lead))
    setSelectedLead(updatedLead)
    onLeadUpdated?.(updatedLead)
  }

  return (
    <section>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-stone-950">Pipeline</h2>
          <p className="mt-1 text-sm text-stone-500">Contacted and updated leads that do not currently have a scheduled follow-up.</p>
        </div>
        <span className="w-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">{pipelineLeads.length} in pipeline</span>
      </div>

      {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
      {loading ? (
        <p className="mt-6 text-sm text-stone-500">Loading pipeline...</p>
      ) : pipelineLeads.length === 0 ? (
        <div className="mt-6 grid min-h-80 place-items-center rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
          <div><p className="text-lg font-bold text-stone-950">Pipeline is clear</p><p className="mt-2 text-sm text-stone-500">New untouched leads stay in Leads until someone records an update.</p></div>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {pipelineLeads.map((lead) => {
            const isClosed = lead.status === 'Closed'
            return (
            <article className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${isClosed ? 'border-rose-200' : 'border-stone-200'}`} key={lead.id}>
              <div className={`flex flex-col gap-4 border-b p-5 sm:flex-row sm:items-center sm:justify-between ${isClosed ? 'border-rose-100 bg-rose-50/60' : 'border-stone-100 bg-stone-50'}`}>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-stone-950">{lead.name}</h3>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${isClosed ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-800'}`}>{lead.status}</span>
                    {!isClosed && <span className="rounded-full bg-stone-200 px-2.5 py-1 text-[10px] font-bold text-stone-600">No follow-up</span>}
                  </div>
                  <p className={`mt-1 text-xs font-semibold ${isClosed ? 'text-rose-700' : 'text-stone-500'}`}>{lead.projectName} · {lead.phone}</p>
                </div>
                <button className="rounded-xl bg-stone-950 px-4 py-2.5 text-xs font-bold text-white" onClick={() => setSelectedLead(lead)} type="button">Open complete lead</button>
              </div>
              <div className="grid gap-4 p-5 lg:grid-cols-2">
                <div className="rounded-xl bg-stone-50 p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Last conversation</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-700">{lead.lastContactNote || 'No conversation description saved.'}</p>
                </div>
                <div className={`rounded-xl border p-4 ${isClosed ? 'border-rose-100 bg-rose-50' : 'border-amber-100 bg-amber-50'}`}>
                  <p className={`text-[10px] font-bold uppercase tracking-wider ${isClosed ? 'text-rose-600' : 'text-amber-700'}`}>{isClosed ? 'Why this lead was closed' : 'Pipeline action required'}</p>
                  <p className={`mt-2 whitespace-pre-wrap text-sm font-medium leading-6 ${isClosed ? 'text-rose-950' : 'text-amber-950'}`}>{isClosed ? (lead.closeReason || 'No closing reason saved.') : 'No follow-up is scheduled. Open this lead to update it or schedule the next follow-up.'}</p>
                </div>
              </div>
            </article>
          )})}
        </div>
      )}
      <LeadDetailsModal lead={selectedLead} onClose={() => setSelectedLead(null)} onUpdated={updateLead} />
    </section>
  )
}

export default PipelinePage
