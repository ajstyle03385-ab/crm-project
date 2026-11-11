import { useEffect, useState } from 'react'
import { archiveLead, assignLead, getAssistants, getLead, getAssignedLead, updateAssignedLeadActivity, updateLeadActivity } from '../../../services/crmApi'

import LeadInformation from './LeadInformation'
import { finishedStatuses, resolveLeadPhone, retryStatuses } from '../workflow'

const leadStatuses = [ 'No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost']

function localDateTime(value) {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function LeadDetailsModal({ mode = 'full', assistantMode = false, defaultCommission = 0, initialStatus = '', lead: initialLead, onArchived, onClose, onUpdated, onRequestUpdate, onCall }) {
  const [details, setDetails] = useState(null)
  const lead = initialLead?.detailsLoaded === false && details?.id === initialLead.id ? details : initialLead
  const showDetails = mode === 'full' || mode === 'details'
  const showEditor = mode !== 'details'
  const saleMode = mode === 'sale'
  const startingStatus = saleMode ? 'Sale Closed' : initialStatus || ((lead?.status === 'New' || (mode === 'update' && lead?.status === 'Lost')) ? 'Contacted' : lead?.status || 'New')
  const [contactNote, setContactNote] = useState('')
  const [status, setStatus] = useState(startingStatus)
  const [closeReason, setCloseReason] = useState('')
  const [saleForm, setSaleForm] = useState({ saleProperty: '', saleAmount: '', saleDate: '', salePaymentStatus: 'Pending', saleCommission: '' })
  const [rating, setRating] = useState(lead?.rating || 0)
  const [scheduleFollowUp, setScheduleFollowUp] = useState(false)
  const [followUpAt, setFollowUpAt] = useState('')
  const [followUpNote, setFollowUpNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [assistants, setAssistants] = useState([])
  const [assignedTo, setAssignedTo] = useState(lead?.assignedTo || '')
  const [showArchive, setShowArchive] = useState(false)
  const [archiveReason, setArchiveReason] = useState('')
  const [assignmentMessage, setAssignmentMessage] = useState('')
  const [detailsError, setDetailsError] = useState('')
  const [detailsRetry, setDetailsRetry] = useState(0)
  useEffect(() => {
    setDetails(null)
    setDetailsError('')
    if (!initialLead || initialLead.detailsLoaded !== false) return
    const controller = new AbortController()
    const loadDetails = assistantMode ? getAssignedLead : getLead
    loadDetails(initialLead.id, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setDetails(result.lead) })
      .catch((error) => { if (!controller.signal.aborted) setDetailsError(error.message) })
    return () => controller.abort()
  }, [initialLead, assistantMode, detailsRetry])
  const needsRetry = retryStatuses.includes(status)
  const needsFollowUp = !finishedStatuses.includes(status) && (scheduleFollowUp || needsRetry)

  useEffect(() => {
    setContactNote('')
    setStatus(startingStatus)
    setCloseReason(lead?.closeReason || '')
    setSaleForm({
      saleProperty: lead?.saleProperty || lead?.propertyType || '',
      saleAmount: lead?.saleAmount || '',
      saleDate: lead?.saleDate ? new Date(lead.saleDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
      salePaymentStatus: lead?.salePaymentStatus || 'Pending',
      saleCommission: String(lead?.saleCommission || defaultCommission || '').replace('%', ''),
    })
    setRating(lead?.rating || 0)
    setScheduleFollowUp(!saleMode && !finishedStatuses.includes(lead?.status) && Boolean(lead?.followUpAt))
    setFollowUpAt(lead?.followUpAt && !finishedStatuses.includes(lead?.status) ? localDateTime(lead.followUpAt) : '')
    setFollowUpNote(lead?.followUpNote || '')
    setError('')
    setAssignedTo(lead?.assignedTo || '')
    setShowArchive(false)
    setArchiveReason('')
  }, [defaultCommission, startingStatus, saleMode, lead])

  useEffect(() => {
    if (!lead || assistantMode || mode !== 'full') return
    getAssistants().then((result) => setAssistants(result.users.filter((user) => user.isActive))).catch(() => {})
  }, [assistantMode, mode, lead])

  useEffect(() => {
    setAssignmentMessage('')
  }, [lead?.id])

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  if (!lead) return null
  if (initialLead.detailsLoaded === false && details?.id !== initialLead.id) return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/60 p-4">
      <section role="dialog" aria-modal="true" aria-label="Lead details" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <p className="text-sm text-stone-600" role={detailsError ? 'alert' : 'status'}>{detailsError || 'Loading complete lead details...'}</p>
        <div className="mt-4 flex gap-4">{detailsError && <button className="text-sm font-bold underline" onClick={() => setDetailsRetry((value) => value + 1)} type="button">Retry</button>}<button className="text-sm font-bold" onClick={onClose} type="button">Close</button></div>
      </section>
    </div>
  )

  const saveLeadUpdate = async () => {
    if (!showEditor) return
    if (status !== 'Sale Closed' && !contactNote.trim()) {
      setError('Please write what was discussed with the lead')
      return
    }
    if (needsFollowUp && !followUpAt) {
      setError('Please select the next follow-up date and time')
      return
    }
    if (needsRetry && (!Number.isFinite(new Date(followUpAt).getTime()) || new Date(followUpAt) <= new Date())) {
      setError('Choose a future date and time for the next call attempt')
      return
    }
    if (status === 'Closed' && !closeReason.trim()) {
      setError('Please write why this lead was closed')
      return
    }
    if (status === 'Sale Closed' && (!saleForm.saleProperty.trim() || !String(saleForm.saleAmount).trim() || !saleForm.saleDate)) {
      setError('Property, final sale amount and closing date are required')
      return
    }

    setSaving(true)
    setError('')
    try {
      const updateFunction = assistantMode ? updateAssignedLeadActivity : updateLeadActivity
      const result = await updateFunction(lead.id, {
        expectedUpdatedAt: lead.updatedAt,
        contactNote,
        status,
        closeReason,
        ...saleForm,
        rating,
        scheduleFollowUp: needsFollowUp,
        followUpAt: needsFollowUp ? new Date(followUpAt).toISOString() : null,
        followUpNote: needsFollowUp ? followUpNote : '',
      })
      onUpdated?.(result.lead)
      onClose()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const saveAssignment = async () => {
    setSaving(true)
    setError('')
    setAssignmentMessage('')
    try {
      const result = await assignLead(lead.id, assignedTo || null)
      onUpdated?.(result.lead)
      const assistantName = assistants.find((assistant) => assistant.id === assignedTo)?.name
      setAssignmentMessage(assignedTo
        ? `Lead successfully assigned to ${assistantName || 'the selected assistant'}. It is available in their dashboard. Email is processed separately; reopen this lead to check its email status.`
        : 'Lead successfully removed from the assistant and is now unassigned.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const confirmArchive = async () => {
    if (!archiveReason.trim()) {
      setError('Please write why this lead is being archived')
      return
    }
    setSaving(true)
    setError('')
    try {
      await archiveLead(lead.id, archiveReason)
      onArchived?.(lead.id)
      onClose()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-0 backdrop-blur-sm sm:p-4" onMouseDown={onClose} role="presentation">
      <section aria-labelledby="lead-details-title" aria-modal="true" className="h-[100dvh] w-full max-w-3xl overflow-x-hidden overflow-y-auto overscroll-contain bg-white shadow-2xl sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl [&_input]:min-w-0 [&_input]:text-base [&_select]:min-w-0 [&_select]:text-base [&_textarea]:text-base" onMouseDown={(event) => event.stopPropagation()} role="dialog">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-stone-100 bg-white px-4 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-600">{saleMode ? 'Close sale' : mode === 'update' ? 'Update lead' : 'Lead details'}</p>
            <h2 className="mt-1 text-2xl font-bold text-stone-950" id="lead-details-title">{lead.name}</h2>
            <p className="mt-1 text-xs text-stone-400">Received {new Date(lead.createdAt).toLocaleString()}</p>
          </div>
          <button aria-label="Close lead dialog" className="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-xl text-stone-500 transition hover:bg-stone-950 hover:text-white" onClick={onClose} type="button">×</button>
        </header>

        <div className="p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3">
            <span className="text-sm font-semibold text-amber-900">{lead.projectName}</span>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${lead.status === 'Sale Closed' ? 'bg-emerald-600 text-white' : lead.status === 'Lost' ? 'bg-rose-600 text-white' : 'bg-amber-200 text-amber-900'}`}>{lead.status}</span>
          </div>

          {!assistantMode && mode === 'full' && (
            <div className="mb-5 flex flex-col gap-3 rounded-xl border border-stone-200 p-4 sm:flex-row sm:flex-wrap sm:items-end">
              <label className="flex-1 text-xs font-bold uppercase tracking-wider text-stone-500">
                Assigned assistant
                <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-semibold normal-case tracking-normal outline-none focus:border-amber-500" onChange={(event) => { setAssignedTo(event.target.value); setAssignmentMessage('') }} value={assignedTo}>
                  <option value="">Unassigned</option>
                  {assistants.map((assistant) => <option key={assistant.id} value={assistant.id}>{assistant.name}</option>)}
                </select>
              </label>
              <button className="rounded-xl bg-stone-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50" disabled={saving || assignedTo === (lead.assignedTo || '')} onClick={saveAssignment} type="button">Save assignment</button>
              {assignmentMessage && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold leading-5 text-emerald-800 sm:basis-full" role="status">✓ {assignmentMessage}</p>}
            </div>
          )}

          {showDetails && <LeadInformation lead={lead} assistantMode={assistantMode} />}

          {showDetails && <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            {mode === 'details' && onRequestUpdate && !['Sale Closed', 'Closed'].includes(lead.status) && <button className="flex-1 rounded-xl bg-amber-400 px-4 py-3 text-center text-sm font-bold text-stone-950 transition hover:bg-amber-500" onClick={onRequestUpdate} type="button">{lead.status === 'Lost' ? 'Reopen Lead' : 'Update Lead'}</button>}
            {resolveLeadPhone(lead) && <a className="flex-1 rounded-xl bg-stone-950 px-4 py-3 text-center text-sm font-bold text-white transition hover:bg-amber-500 hover:text-stone-950" href={`tel:${resolveLeadPhone(lead)}`} onClick={() => onCall?.(lead)}>Call client</a>}
            {lead.email && <a className="flex-1 rounded-xl border border-stone-200 px-4 py-3 text-center text-sm font-bold text-stone-700 transition hover:border-amber-400" href={`mailto:${lead.email}`}>Send email</a>}
          </div>}

          {showEditor && <section className={showDetails ? "mt-7 border-t border-stone-200 pt-6" : ""}>
            {lead.status === 'Lost' && status !== 'Lost' && <p className="mb-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-800">Reopening this lead keeps its earlier Lost history. Record the new conversation and choose the next status or follow-up.</p>}
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">{saleMode ? 'Close sale' : 'Update lead'}</p>
              <h3 className="mt-1 text-lg font-bold text-stone-950">{saleMode ? 'Record the sale' : 'Record the conversation'}</h3>
              <p className="mt-1 text-xs text-stone-500">{saleMode ? 'Enter the agreed property, amount and payment details.' : 'Write what the client said and schedule another contact only when needed.'}</p>
            </div>

            {status !== 'Sale Closed' && <label className="mt-4 block text-xs font-bold uppercase tracking-wider text-stone-500">
              {status === 'Lost' ? 'Why was this lead lost? *' : needsRetry ? 'Call attempt note *' : 'Conversation description *'}
              <textarea className="mt-2 min-h-28 w-full rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm font-medium normal-case tracking-normal outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10" onChange={(event) => setContactNote(event.target.value)} placeholder="Client requirement, budget discussion, response and agreed next step..." value={contactNote} />
            </label>}

            {!saleMode && <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Lead status
                <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-semibold normal-case tracking-normal text-stone-800 outline-none focus:border-amber-500" onChange={(event) => setStatus(event.target.value)} value={status}>
                  {leadStatuses.filter((item) => item !== 'Sale Closed' || lead.status !== 'Already in Contact').map((item) => <option key={item} value={item}>{item === 'No Answer' ? 'No Answer (call not picked)' : item}</option>)}
                </select>
              </label>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-stone-500">Lead rating</p>
                <div className="mt-2 flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button aria-label={`${value} star rating`} className={`text-2xl transition ${value <= rating ? 'text-amber-500' : 'text-stone-300 hover:text-amber-300'}`} key={value} onClick={() => setRating(value)} type="button">★</button>
                  ))}
                  {rating > 0 && <button className="ml-2 text-xs font-semibold text-stone-400" onClick={() => setRating(0)} type="button">Clear</button>}
                </div>
              </div>
            </div>}

            {status === 'Sale Closed' && (
              <div className="mt-4 grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:grid-cols-2">
                <p className="text-sm font-bold text-emerald-950 sm:col-span-2">Sale closing details</p>
                <label className="text-xs font-bold uppercase text-stone-500">Property / unit *<input className="mt-2 w-full rounded-xl border border-emerald-200 bg-white px-3 py-3 text-sm font-medium normal-case outline-none" onChange={(event) => setSaleForm((current) => ({ ...current, saleProperty: event.target.value }))} value={saleForm.saleProperty} /></label>
                <label className="text-xs font-bold uppercase text-stone-500">Final sale amount *<input className="mt-2 w-full rounded-xl border border-emerald-200 bg-white px-3 py-3 text-sm font-medium normal-case outline-none" onChange={(event) => setSaleForm((current) => ({ ...current, saleAmount: event.target.value }))} placeholder="e.g. 2 Cr or 80 Lac" type="text" value={saleForm.saleAmount} /></label>
                <label className="text-xs font-bold uppercase text-stone-500">Closing date *<input className="mt-2 w-full rounded-xl border border-emerald-200 bg-white px-3 py-3 text-sm font-medium normal-case outline-none" onChange={(event) => setSaleForm((current) => ({ ...current, saleDate: event.target.value }))} type="date" value={saleForm.saleDate} /></label>
                <label className="text-xs font-bold uppercase text-stone-500">Payment status<select className="mt-2 w-full rounded-xl border border-emerald-200 bg-white px-3 py-3 text-sm font-medium normal-case outline-none" onChange={(event) => setSaleForm((current) => ({ ...current, salePaymentStatus: event.target.value }))} value={saleForm.salePaymentStatus}><option>Pending</option><option>Partial</option><option>Paid</option></select></label>
                <label className="text-xs font-bold uppercase text-stone-500 sm:col-span-2">Assistant commission percentage<div className="relative mt-2"><input className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-3 pr-10 text-sm font-medium normal-case outline-none" max="100" min="0" onChange={(event) => setSaleForm((current) => ({ ...current, saleCommission: event.target.value }))} placeholder="e.g. 2.5" step="0.01" type="number" value={saleForm.saleCommission} /><span className="absolute right-4 top-1/2 -translate-y-1/2 font-bold text-emerald-700">%</span></div></label>
              </div>
            )}

            {status === 'Already in Contact' && <p className="mt-5 rounded-xl bg-cyan-50 p-4 text-sm text-cyan-900">Already speaking with someone else. This lead stays in Lead Activity, with an optional scheduled follow-up. It is not marked Lost. To close a sale later, first save a positive status such as Contacted or Qualified.</p>}
            {status === 'Lost' && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">This lead will leave Follow-ups and Overdue. Its notes and activity history stay saved under Lost.</p>}
            {!finishedStatuses.includes(status) && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
              <label className="flex cursor-pointer items-center justify-between gap-4">
                <span><span className="block text-sm font-bold text-amber-950">{needsRetry ? 'Schedule the next call attempt' : 'Schedule a follow-up?'}</span><span className="mt-1 block text-xs text-amber-700">{needsRetry ? `${status} stays in Follow-ups with a Call Back task. Choose when to try again; it is not marked Lost automatically.` : 'Only scheduled leads appear in the Follow-ups section.'}</span></span>
                <input checked={needsFollowUp} disabled={needsRetry} className="h-5 w-5 accent-amber-500" onChange={(event) => setScheduleFollowUp(event.target.checked)} type="checkbox" />
              </label>

              {needsFollowUp && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-stone-500">
                    Follow-up date &amp; time *
                    <input className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-medium normal-case tracking-normal outline-none focus:border-amber-500" min={localDateTime(new Date())} onChange={(event) => setFollowUpAt(event.target.value)} type="datetime-local" value={followUpAt} />
                    {needsRetry && <span className="mt-2 flex gap-2 normal-case tracking-normal">{[[1, 'In 1 hour'], [24, 'Tomorrow']].map(([hours, label]) => <button className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-bold text-amber-800" key={hours} onClick={() => setFollowUpAt(localDateTime(Date.now() + hours * 3600000))} type="button">{label}</button>)}</span>}
                  </label>
                  <label className="text-xs font-bold uppercase tracking-wider text-stone-500">
                    Follow-up note
                    <input className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-medium normal-case tracking-normal outline-none focus:border-amber-500" onChange={(event) => setFollowUpNote(event.target.value)} placeholder="What to discuss next..." value={followUpNote} />
                  </label>
                </div>
              )}
            </div>}

            {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-600">{error}</p>}
            <button className="mt-5 w-full rounded-xl bg-amber-400 px-5 py-4 text-sm font-bold text-stone-950 shadow-lg shadow-amber-500/20 transition hover:bg-stone-950 hover:text-white disabled:opacity-50" disabled={saving} onClick={saveLeadUpdate} type="button">
              {saving ? 'Updating lead...' : status === 'Sale Closed' ? 'Confirm & Close Sale' : status === 'Lost' ? 'Mark Lead Lost' : needsRetry ? `Save ${status} & Schedule Call Back` : needsFollowUp ? 'Update Lead & Schedule Follow-up' : 'Update Lead'}
            </button>
          </section>}
          {!assistantMode && mode === 'full' && (
            <section className="mt-7 border-t border-rose-100 pt-5">
              {!showArchive ? <button className="text-xs font-bold text-rose-600" onClick={() => setShowArchive(true)} type="button">Archive this lead</button> : (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
                  <label className="text-xs font-bold uppercase tracking-wider text-rose-700">Archive reason *<textarea className="mt-2 min-h-20 w-full rounded-xl border border-rose-200 bg-white px-3 py-3 text-sm font-medium normal-case tracking-normal outline-none" onChange={(event) => setArchiveReason(event.target.value)} placeholder="Why should this lead be removed from active workflow?" value={archiveReason} /></label>
                  <div className="mt-3 flex justify-end gap-2"><button className="px-4 py-2 text-xs font-bold text-stone-500" onClick={() => setShowArchive(false)} type="button">Cancel</button><button className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50" disabled={saving} onClick={confirmArchive} type="button">{saving ? 'Archiving...' : 'Confirm Archive'}</button></div>
                </div>
              )}
            </section>
          )}
        </div>
      </section>
    </div>
  )
}

export default LeadDetailsModal
