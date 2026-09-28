import { useEffect, useState } from 'react'
import { bulkUpdateAssignedStatus, bulkUpdateLeadStatus } from '../../../services/crmApi'
import { finishedStatuses, retryStatuses } from '../workflow'

const statuses = ['New', 'No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost', 'Closed']
const inputClass = 'mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm font-normal'

export default function BulkLeadStatusModal({ leads, defaultCommission = 0, assistantMode = true, onClose, onUpdated }) {
  const [status, setStatus] = useState('Contacted')
  const [contactNote, setContactNote] = useState('')
  const [closeReason, setCloseReason] = useState('')
  const [followUpMode, setFollowUpMode] = useState('keep')
  const [followUpAt, setFollowUpAt] = useState('')
  const [followUpNote, setFollowUpNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saleDetails, setSaleDetails] = useState(() => Object.fromEntries(leads.map((lead) => [lead.id, {
    saleProperty: lead.saleProperty || lead.propertyType || '', saleAmount: lead.saleAmount || '',
    saleDate: lead.saleDate?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    salePaymentStatus: lead.salePaymentStatus || 'Pending', saleCommission: String(lead.saleCommission || defaultCommission).replace('%', ''),
  }])))
  const finished = finishedStatuses.includes(status)
  const retry = retryStatuses.includes(status)
  const scheduling = !finished && (retry || followUpMode === 'schedule')
  useEffect(() => {
    const close = (event) => { if (event.key === 'Escape' && !saving) onClose() }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [saving, onClose])
  const save = async (event) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const updateStatus = assistantMode ? bulkUpdateAssignedStatus : bulkUpdateLeadStatus
      const result = await updateStatus({
        leads: leads.map(({ id, updatedAt }) => ({ id, updatedAt })), status, contactNote, closeReason,
        followUpMode: retry ? 'schedule' : followUpMode,
        followUpAt: scheduling && followUpAt ? new Date(followUpAt).toISOString() : null, followUpNote, saleDetails,
      })
      onUpdated(result)
      onClose()
    } catch (error) { setError(error.message) } finally { setSaving(false) }
  }
  const changeSale = (id, field, value) => setSaleDetails((current) => ({ ...current, [id]: { ...current[id], [field]: value } }))
  return <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/60 p-4">
    <form aria-labelledby="bulk-status-title" aria-modal="true" role="dialog" onSubmit={save} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
      <div className="flex items-center justify-between gap-4"><h2 id="bulk-status-title" className="text-xl font-bold text-stone-950">Change status of {leads.length} leads</h2><button aria-label="Close bulk status update" disabled={saving} onClick={onClose} type="button" className="rounded-lg bg-stone-100 px-3 py-2">×</button></div>
      <p className="mt-2 text-sm text-stone-500">{leads.map((lead) => lead.name).join(', ')}</p>
      <fieldset disabled={saving} className="mt-5 space-y-4">
        <label className="block text-sm font-bold text-stone-700">New status<select autoFocus className={inputClass} value={status} onChange={(event) => setStatus(event.target.value)}>{statuses.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className="block text-sm font-bold text-stone-700">Note for all selected leads{status !== 'Sale Closed' ? ' *' : ''}<textarea className={inputClass} required={status !== 'Sale Closed'} value={contactNote} onChange={(event) => setContactNote(event.target.value)} rows={3} placeholder="This note will be saved in each selected lead's history." /></label>
        {status === 'Closed' && <label className="block text-sm font-bold text-stone-700">Closing reason *<input className={inputClass} required value={closeReason} onChange={(event) => setCloseReason(event.target.value)} /></label>}
        {!finished && !retry && <label className="block text-sm font-bold text-stone-700">Follow-ups<select className={inputClass} value={followUpMode} onChange={(event) => setFollowUpMode(event.target.value)}><option value="keep">Keep each lead's existing follow-up</option><option value="schedule">Set a follow-up for selected leads</option><option value="clear">Remove follow-ups from selected leads</option></select></label>}
        {scheduling && <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-bold text-stone-700">Next follow-up *<input className={inputClass} type="datetime-local" required value={followUpAt} onChange={(event) => setFollowUpAt(event.target.value)} /></label><label className="text-sm font-bold text-stone-700">Follow-up note<input className={inputClass} value={followUpNote} onChange={(event) => setFollowUpNote(event.target.value)} /></label></div>}
        {finished && <p className="text-sm text-stone-500">Completing these leads will clear their pending follow-ups.</p>}
        {status === 'Sale Closed' && leads.map((lead) => <fieldset key={lead.id} className="grid gap-3 rounded-xl border border-stone-200 p-4 sm:grid-cols-2"><legend className="px-2 text-sm font-bold">Sale details — {lead.name}</legend>
          {[['saleProperty', 'Property', 'text'], ['saleAmount', 'Final amount', 'text'], ['saleDate', 'Closing date', 'date'], ['saleCommission', 'Commission (%)', 'number']].map(([field, label, type]) => <label key={field} className="text-xs font-bold text-stone-700">{label}<input className={inputClass} type={type} required min={type === 'number' ? 0 : undefined} max={type === 'number' ? 100 : undefined} step={type === 'number' ? 'any' : undefined} value={saleDetails[lead.id][field]} onChange={(event) => changeSale(lead.id, field, event.target.value)} /></label>)}
          <label className="text-xs font-bold text-stone-700">Payment status<select className={inputClass} value={saleDetails[lead.id].salePaymentStatus} onChange={(event) => changeSale(lead.id, 'salePaymentStatus', event.target.value)}>{['Pending', 'Partial', 'Paid'].map((value) => <option key={value}>{value}</option>)}</select></label>
        </fieldset>)}
      </fieldset>
      {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>}
      <div className="mt-6 flex justify-end gap-3"><button className="rounded-xl border border-stone-200 px-4 py-3 text-sm font-bold" disabled={saving} onClick={onClose} type="button">Cancel</button><button className="rounded-xl bg-amber-400 px-4 py-3 text-sm font-bold text-stone-950 disabled:opacity-50" disabled={saving} type="submit">{saving ? 'Updating...' : `Update ${leads.length} leads`}</button></div>
    </form>
  </div>
}
