import { useEffect, useState } from 'react'
import { archiveLead, assignLead, getAssistants, markAssignedLeadWhatsAppContact, markLeadWhatsAppContact, updateAssignedLeadActivity, updateLeadActivity } from '../../../services/crmApi'

const leadStatuses = ['New', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost']

function DetailItem({ label, value }) {
  return (
    <div className="rounded-xl bg-stone-50 p-4">
      <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">{label}</p>
      <p className="mt-1 break-words text-sm font-semibold text-stone-800">{value || 'Not specified'}</p>
    </div>
  )
}

function LeadDetailsModal({ assistantMode = false, defaultCommission = 0, initialStatus = '', lead, onArchived, onClose, onUpdated }) {
  const [contactNote, setContactNote] = useState('')
  const [status, setStatus] = useState(lead?.status || 'New')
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

  useEffect(() => {
    setContactNote('')
    setStatus(initialStatus || lead?.status || 'New')
    setCloseReason(lead?.closeReason || '')
    setSaleForm({
      saleProperty: lead?.saleProperty || lead?.propertyType || '',
      saleAmount: lead?.saleAmount || '',
      saleDate: lead?.saleDate ? new Date(lead.saleDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
      salePaymentStatus: lead?.salePaymentStatus || 'Pending',
      saleCommission: String(lead?.saleCommission || defaultCommission || '').replace('%', ''),
    })
    setRating(lead?.rating || 0)
    setScheduleFollowUp(Boolean(lead?.followUpAt))
    setFollowUpAt(lead?.followUpAt ? new Date(lead.followUpAt).toISOString().slice(0, 16) : '')
    setFollowUpNote(lead?.followUpNote || '')
    setError('')
    setAssignedTo(lead?.assignedTo || '')
    setShowArchive(false)
    setArchiveReason('')
  }, [defaultCommission, initialStatus, lead])

  useEffect(() => {
    if (!lead || assistantMode) return
    getAssistants().then((result) => setAssistants(result.users.filter((user) => user.isActive))).catch(() => {})
  }, [assistantMode, lead])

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

  const hiddenCustomFields = new Set(['name', 'fullname', 'email', 'emailaddress', 'phone', 'contact', 'contactnumber', 'mobile', 'propertytype', 'property', 'ourvillas', 'villatype', 'villadetails', 'villaselection', 'selectvilla', 'villa', 'projectslug', 'projectid', 'date', 'time', 'pageurl', 'useragent', 'remoteip', 'poweredby', 'formid', 'formname'])
  const visibleCustomFields = Object.entries(lead.customFields || {}).filter(([key, value]) => {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '')
    return value !== '' && value !== null && value !== undefined
      && !hiddenCustomFields.has(normalizedKey)
      && !normalizedKey.includes('projectslug')
  })

  const saveLeadUpdate = async () => {
    if (status !== 'Sale Closed' && !contactNote.trim()) {
      setError('Please write what was discussed with the lead')
      return
    }
    if (scheduleFollowUp && !followUpAt) {
      setError('Please select the next follow-up date and time')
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
        contactNote,
        status,
        closeReason,
        ...saleForm,
        rating,
        scheduleFollowUp: status === 'Sale Closed' ? false : scheduleFollowUp,
        followUpAt: status !== 'Sale Closed' && scheduleFollowUp ? new Date(followUpAt).toISOString() : null,
        followUpNote: status !== 'Sale Closed' && scheduleFollowUp ? followUpNote : '',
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
        ? `Lead successfully assigned to ${assistantName || 'the selected assistant'}. It has been sent to their dashboard and they will receive the assignment alert.`
        : 'Lead successfully removed from the assistant and is now unassigned.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const openWhatsApp = async () => {
    const digits = String(lead.phone || '').replace(/\D/g, '')
    const whatsappNumber = digits.startsWith('0') ? `92${digits.slice(1)}` : digits
    const whatsappWindow = window.open(`https://wa.me/${whatsappNumber}`, '_blank')
    if (whatsappWindow) whatsappWindow.opener = null
    setSaving(true)
    setError('')
    try {
      const result = await (assistantMode ? markAssignedLeadWhatsAppContact(lead.id) : markLeadWhatsAppContact(lead.id))
      onUpdated?.(result.lead)
      if (!whatsappWindow) setError('WhatsApp popup was blocked. Please allow popups and try again.')
    } catch (requestError) {
      setError(`WhatsApp opened, but CRM could not record the contact: ${requestError.message}`)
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-sm" onMouseDown={onClose} role="presentation">
      <section aria-labelledby="lead-details-title" aria-modal="true" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()} role="dialog">
        <header className="sticky top-0 z-10 flex items-start justify-between border-b border-stone-100 bg-white px-6 py-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-600">Lead details</p>
            <h2 className="mt-1 text-2xl font-bold text-stone-950" id="lead-details-title">{lead.name}</h2>
            <p className="mt-1 text-xs text-stone-400">Received {new Date(lead.createdAt).toLocaleString()}</p>
          </div>
          <button aria-label="Close lead details" className="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-xl text-stone-500 transition hover:bg-stone-950 hover:text-white" onClick={onClose} type="button">×</button>
        </header>

        <div className="p-6">
          <div className="mb-5 flex items-center justify-between rounded-xl bg-amber-50 px-4 py-3">
            <span className="text-sm font-semibold text-amber-900">{lead.projectName}</span>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${lead.status === 'Sale Closed' ? 'bg-emerald-600 text-white' : lead.status === 'Lost' ? 'bg-rose-600 text-white' : 'bg-amber-200 text-amber-900'}`}>{lead.status}</span>
          </div>

          {!assistantMode && (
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

          <div className="grid gap-3 sm:grid-cols-2">
            <DetailItem label="Phone" value={lead.phone} />
            <DetailItem label="Email" value={lead.email} />
            <DetailItem label="Budget" value={lead.budget} />
            <DetailItem label="Property type" value={lead.propertyType} />
            <DetailItem label="Source" value={lead.source} />
            <DetailItem label="Rating" value={lead.rating ? `${lead.rating} / 5` : 'Not rated'} />
            <DetailItem label="Current task" value={lead.task || 'Contact Lead'} />
          </div>

          {visibleCustomFields.length > 0 && (
            <section className="mt-5 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-blue-800">Website form details</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {visibleCustomFields.map(([label, value]) => <DetailItem key={label} label={label} value={Array.isArray(value) ? value.join(', ') : String(value)} />)}
              </div>
            </section>
          )}

          <div className="mt-3 rounded-xl bg-stone-50 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Client inquiry</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-700">{lead.message || 'No message provided.'}</p>
          </div>

          {lead.lastContactNote && (
            <div className="mt-5 rounded-xl bg-blue-50 p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Last conversation</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-blue-950">{lead.lastContactNote}</p>
              {lead.lastContactAt && <p className="mt-2 text-[10px] text-blue-500">{new Date(lead.lastContactAt).toLocaleString()}</p>}
            </div>

          )}

          {(lead.interactionHistory || []).length > 0 && (
            <section className="mt-5 rounded-xl border border-stone-200 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">Complete activity timeline</h3>
              <div className="mt-4 max-h-64 space-y-3 overflow-y-auto pr-1">
                {[...(lead.interactionHistory || [])].sort((first, second) => new Date(second.contactedAt) - new Date(first.contactedAt)).map((activity, index) => (
                  <article className="border-l-2 border-amber-300 pl-3" key={`${activity.contactedAt}-${index}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold text-stone-900">{activity.method} · {activity.status}</p><time className="text-[10px] font-semibold text-stone-400">{new Date(activity.contactedAt).toLocaleString()}</time></div>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-stone-600">{activity.note}</p>
                    <p className="mt-1 text-[10px] font-bold text-amber-700">By {activity.updatedByName || 'Admin'}</p>
                  </article>
                ))}
              </div>
            </section>
          )}

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <a className="flex-1 rounded-xl bg-stone-950 px-4 py-3 text-center text-sm font-bold text-white transition hover:bg-amber-500 hover:text-stone-950" href={`tel:${lead.phone}`}>Call client</a>
            <button aria-label="Open WhatsApp and record contact" className="grid h-12 w-12 shrink-0 place-items-center self-center rounded-full bg-[#25D366] text-white shadow-md transition hover:scale-105 hover:bg-[#1ebe5d] disabled:opacity-50" disabled={saving} onClick={openWhatsApp} title="Open WhatsApp · Share details" type="button">
              <svg aria-hidden="true" className="h-7 w-7" fill="currentColor" viewBox="0 0 32 32"><path d="M16.04 3C9.4 3 4 8.35 4 14.94c0 2.32.67 4.58 1.95 6.51L4 28.55l7.29-1.9a12.1 12.1 0 0 0 4.75.96h.01C22.68 27.61 28 22.25 28 15.66 28 9.08 22.67 3 16.04 3Zm0 22.6c-1.46 0-2.9-.39-4.15-1.13l-.3-.18-4.33 1.13 1.16-4.2-.2-.32a9.9 9.9 0 0 1-1.53-5.26c0-5.46 4.47-9.9 9.96-9.9 5.48 0 9.95 4.44 9.95 9.9 0 5.45-4.47 9.96-9.96 9.96h-.6Zm5.46-7.44c-.3-.15-1.77-.87-2.04-.97-.28-.1-.48-.15-.68.15-.2.3-.77.97-.95 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48a8.94 8.94 0 0 1-1.66-2.06c-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.38-.03-.53-.07-.15-.67-1.62-.92-2.21-.24-.58-.49-.5-.68-.51h-.58c-.2 0-.53.07-.8.37-.28.3-1.05 1.02-1.05 2.49 0 1.47 1.07 2.89 1.22 3.09.15.2 2.1 3.19 5.08 4.47.71.3 1.27.49 1.7.63.72.22 1.37.19 1.88.11.58-.08 1.77-.72 2.02-1.42.25-.7.25-1.32.18-1.44-.08-.13-.28-.2-.58-.35Z" /></svg>
            </button>
            {lead.email && <a className="flex-1 rounded-xl border border-stone-200 px-4 py-3 text-center text-sm font-bold text-stone-700 transition hover:border-amber-400" href={`mailto:${lead.email}`}>Send email</a>}
          </div>

          <section className="mt-7 border-t border-stone-200 pt-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">Update lead</p>
              <h3 className="mt-1 text-lg font-bold text-stone-950">Record the conversation</h3>
              <p className="mt-1 text-xs text-stone-500">Write what the client said and schedule another contact only when needed.</p>
            </div>

            {status !== 'Sale Closed' && <label className="mt-4 block text-xs font-bold uppercase tracking-wider text-stone-500">
              Conversation description *
              <textarea className="mt-2 min-h-28 w-full rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm font-medium normal-case tracking-normal outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10" onChange={(event) => setContactNote(event.target.value)} placeholder="Client requirement, budget discussion, response and agreed next step..." value={contactNote} />
            </label>}

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Lead status
                <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-semibold normal-case tracking-normal text-stone-800 outline-none focus:border-amber-500" onChange={(event) => setStatus(event.target.value)} value={status}>
                  {leadStatuses.map((item) => <option key={item}>{item}</option>)}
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
            </div>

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

            {status !== 'Sale Closed' && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
              <label className="flex cursor-pointer items-center justify-between gap-4">
                <span><span className="block text-sm font-bold text-amber-950">Schedule a follow-up?</span><span className="mt-1 block text-xs text-amber-700">Only scheduled leads appear in the Follow-ups section.</span></span>
                <input checked={scheduleFollowUp} className="h-5 w-5 accent-amber-500" onChange={(event) => setScheduleFollowUp(event.target.checked)} type="checkbox" />
              </label>

              {scheduleFollowUp && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-stone-500">
                    Follow-up date &amp; time *
                    <input className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-medium normal-case tracking-normal outline-none focus:border-amber-500" min={new Date().toISOString().slice(0, 16)} onChange={(event) => setFollowUpAt(event.target.value)} type="datetime-local" value={followUpAt} />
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
              {saving ? 'Updating lead...' : status === 'Sale Closed' ? 'Confirm & Close Sale' : scheduleFollowUp ? 'Update Lead & Schedule Follow-up' : 'Update Lead'}
            </button>
          </section>
          {!assistantMode && (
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
