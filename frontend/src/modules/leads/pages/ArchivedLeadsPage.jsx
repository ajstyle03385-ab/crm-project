import { useEffect, useState } from 'react'
import { getArchivedLeads, permanentlyDeleteLead, restoreLead } from '../../../services/crmApi'

function ArchivedLeadsPage() {
  const [leads, setLeads] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    getArchivedLeads().then((result) => setLeads(result.leads)).catch((requestError) => setError(requestError.message)).finally(() => setLoading(false))
  }, [])

  const restore = async (lead) => {
    try {
      await restoreLead(lead.id)
      setLeads((current) => current.filter((item) => item.id !== lead.id))
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const removePermanently = async (lead) => {
    const metaWarning = lead.metaLeadId ? ' Its encrypted Meta recovery copy will also be purged.' : ''
    const confirmation = window.prompt(`Type DELETE to permanently delete ${lead.name}. This cannot be undone.${metaWarning}`)
    if (confirmation !== 'DELETE') return
    try {
      await permanentlyDeleteLead(lead.id)
      setLeads((current) => current.filter((item) => item.id !== lead.id))
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  return (
    <section>
      <div className="flex items-end justify-between gap-4"><div><h2 className="text-2xl font-bold text-stone-950">Archived Leads</h2><p className="mt-1 text-sm text-stone-500">Restore leads or permanently delete records that are no longer required.</p></div><span className="rounded-full bg-stone-200 px-3 py-1 text-xs font-bold text-stone-700">{leads.length} archived</span></div>
      {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
      {loading ? <p className="mt-6 text-sm text-stone-500">Loading archived leads...</p> : (
        <div className="mt-6 space-y-4">
          {leads.map((lead) => (
            <article className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm" key={lead.id}>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-stone-950">{lead.name}</h3><span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-600">{lead.status}</span></div><p className="mt-1 text-xs text-stone-500">{lead.projectName} · {lead.phone}</p><p className="mt-3 text-sm text-stone-700"><b>Archive reason:</b> {lead.archiveReason}</p><p className="mt-1 text-[10px] text-stone-400">Archived by {lead.archivedByName || 'Admin'} on {new Date(lead.archivedAt).toLocaleString()}</p></div>
                <div className="flex gap-2"><button className="rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-stone-950" onClick={() => restore(lead)} type="button">Restore Lead</button><button className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700" onClick={() => removePermanently(lead)} type="button">Permanent Delete</button></div>
              </div>
            </article>
          ))}
          {leads.length === 0 && <div className="grid min-h-72 place-items-center rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center"><div><p className="font-bold text-stone-900">No archived leads</p><p className="mt-1 text-sm text-stone-500">Archived records will appear here.</p></div></div>}
        </div>
      )}
    </section>
  )
}

export default ArchivedLeadsPage
