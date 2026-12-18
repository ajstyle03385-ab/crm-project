import { useEffect, useRef, useState } from 'react'
import PhoneCopy from './PhoneCopy'
import { archiveLead, assignLead, getAssistants, getLead, getAssignedLead, updateAssignedLeadActivity, updateLeadActivity } from '../../../services/crmApi'

import LeadInformation, { LeadBrief } from './LeadInformation'
import { finishedStatuses, resolveLeadPhone, retryStatuses } from '../workflow'
import { leadInitials, statusTone, timeAgo, whatsappLink } from '../leadDisplay'
import WeakLeadBadge from './WeakLeadBadge'

const leadStatuses = [ 'No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost']

function localDateTime(value) {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

const quickNotes = ['Did not pick up', 'Phone switched off', 'Busy, asked to call later', 'Asked for price list', 'Shared project details on WhatsApp', 'Interested in a site visit', 'Discussing with family', 'Budget does not match']

// Same rules the server applies to assistant updates.
const MIN_NOTE = 15
const MIN_LOST_REASON = 20
const MAX_FOLLOW_UP_DAYS = 30
const weakReasons = new Set(['ok', 'okay', 'no', 'na', 'nahi', 'nahin', 'not interested', 'no answer', 'lost', 'closed', 'n/a', 'none', 'nothing', 'xyz', 'abc', 'test'])
const letters = (text) => String(text || '').replace(/[^\p{L}\p{N}]/gu, '').length
const isWeakReason = (text) => {
  const cleaned = String(text || '').trim().toLowerCase().replace(/[^\p{L}\p{N}\s/]/gu, '').replace(/\s+/g, ' ')
  return weakReasons.has(cleaned) || letters(text) < MIN_LOST_REASON || /^(.)\1+$/.test(cleaned.replace(/\s/g, ''))
}

function followUpPresets() {
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  tomorrow.setHours(11, 0, 0, 0)
  const inDays = (days) => { const date = new Date(tomorrow); date.setDate(date.getDate() + days - 1); return date }
  return [['In 1 hour', new Date(Date.now() + 3600000)], ['Tomorrow 11 AM', tomorrow], ['In 3 days', inDays(3)], ['Next week', inDays(7)]]
}

function Icon({ path }) {
  return <svg aria-hidden="true" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" viewBox="0 0 24 24"><path d={path} /></svg>
}
const icons = {
  call: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z',
  whatsapp: 'M3 21l1.7-5A8.5 8.5 0 1 1 8 19.4L3 21ZM9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2L9 9.5Z',
  mail: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm0 1 8 7 8-7',
  copy: 'M9 9h10v12H9zM5 15H4V3h12v1',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z',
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
  const [copied, setCopied] = useState(false)
  const editorRef = useRef(null)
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
  }, [assistantMode, mode, lead?.id]) // eslint-disable-line react-hooks/exhaustive-deps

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
    <div className="crm-lead-overlay fixed inset-0 z-50 grid place-items-center p-4" onMouseDown={onClose} role="presentation">
      <section role="dialog" aria-modal="true" aria-label="Lead details" className="crm-lead-dialog w-full max-w-md rounded-3xl p-6" onMouseDown={(event) => event.stopPropagation()}>
        {!detailsError && <div className="crm-lead-skeleton" aria-hidden="true"><span /><span /><span /></div>}
        <p className="mt-3 text-sm text-stone-600" role={detailsError ? 'alert' : 'status'}>{detailsError || `Opening ${initialLead.name || 'lead'}…`}</p>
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
    if (assistantMode && status !== 'Sale Closed' && letters(contactNote) < MIN_NOTE) {
      setError(`Write a proper note of what happened (at least ${MIN_NOTE} letters)`)
      return
    }
    if (assistantMode && status === 'Lost' && isWeakReason(contactNote)) {
      setError(`Write the real reason this lead was lost (at least ${MIN_LOST_REASON} letters, e.g. "Bought a shop in another project")`)
      return
    }
    if (assistantMode && needsFollowUp && followUpAt && localDateTime(followUpAt) !== localDateTime(lead.followUpAt || 0) && new Date(followUpAt) > new Date(Date.now() + MAX_FOLLOW_UP_DAYS * 86400000)) {
      setError(`A follow-up can be at most ${MAX_FOLLOW_UP_DAYS} days ahead`)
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

  const phone = resolveLeadPhone(lead)
  const whatsapp = whatsappLink(phone)
  const tone = statusTone(lead.status)
  const canEdit = !['Sale Closed', 'Closed'].includes(lead.status)
  const copyPhone = async () => {
    try {
      await navigator.clipboard.writeText(phone)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch { setCopied(false) }
  }
  const addQuickNote = (text) => setContactNote((current) => current.trim() ? `${current.trim()}. ${text}` : text)
  const saveLabel = saving ? 'Saving…' : status === 'Sale Closed' ? 'Confirm & close sale' : status === 'Lost' ? 'Mark lead lost' : needsRetry ? `Save & schedule call back` : needsFollowUp ? 'Save & schedule follow-up' : 'Save update'
  const visibleStatuses = leadStatuses.filter((item) => item !== 'Sale Closed' || lead.status !== 'Already in Contact')
  const eyebrow = saleMode ? 'Close sale' : mode === 'update' ? 'Update lead' : 'Lead details'

  return (
    <div className="crm-lead-overlay fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" onMouseDown={onClose} role="presentation">
      <section aria-labelledby="lead-details-title" aria-modal="true" className="crm-lead-dialog flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl sm:max-h-[92dvh] sm:rounded-3xl [&_input]:min-w-0 [&_input]:text-base [&_select]:min-w-0 [&_select]:text-base [&_textarea]:text-base" onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && showEditor && !saving) saveLeadUpdate() }} onMouseDown={(event) => event.stopPropagation()} role="dialog">
        <header className="crm-lead-head shrink-0 px-4 pb-4 pt-4 sm:px-6 sm:pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className={`crm-avatar crm-avatar--${tone} crm-lead-avatar`}>{leadInitials(lead.name)}</span>
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="crm-lead-eyebrow">{eyebrow}</p>
                <h2 className="text-xl font-extrabold leading-tight text-white sm:text-2xl" id="lead-details-title">{lead.name}</h2>
                <PhoneCopy className="mt-1" phone={phone} />
                <WeakLeadBadge full reasons={lead.weakReasons} />
              </div>
            </div>
            <button aria-label="Close lead dialog" className="crm-lead-close" onClick={onClose} type="button">×</button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className={`crm-status crm-status--${tone}`}>{lead.status}</span>
            {lead.projectName && <span className="crm-lead-chip">{lead.projectName}</span>}
            <span className="crm-lead-chip" title={new Date(lead.createdAt).toLocaleString()}>Received {timeAgo(lead.createdAt)}</span>
            {lead.rating > 0 && <span className="crm-lead-chip">{'★'.repeat(lead.rating)}</span>}
          </div>
          <div className="crm-lead-actions mt-4">
            {phone ? <a className="is-call" href={`tel:${phone}`} onClick={() => onCall?.(lead)}><Icon path={icons.call} />Call</a> : <span className="is-off">No phone</span>}
            {whatsapp && <a className="is-whatsapp" href={whatsapp} rel="noreferrer" target="_blank"><Icon path={icons.whatsapp} />WhatsApp</a>}
            {lead.email && <a href={`mailto:${lead.email}`}><Icon path={icons.mail} />Email</a>}
            {phone && <button onClick={copyPhone} type="button"><Icon path={icons.copy} />{copied ? 'Copied!' : 'Copy no.'}</button>}
            {mode === 'details' && onRequestUpdate && canEdit && <button className="is-primary" onClick={onRequestUpdate} type="button"><Icon path={icons.edit} />{lead.status === 'Lost' ? 'Reopen' : 'Update'}</button>}
            {mode === 'full' && canEdit && <button className="is-primary" onClick={() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} type="button"><Icon path={icons.edit} />Update</button>}
          </div>
        </header>

        <div className="crm-lead-body min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          {!assistantMode && mode === 'full' && (
            <div className="crm-lead-panel mb-5 flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-end">
              <label className="crm-lead-label flex-1">
                Assigned assistant
                <select className="crm-lead-input mt-2" onChange={(event) => { setAssignedTo(event.target.value); setAssignmentMessage('') }} value={assignedTo}>
                  <option value="">Unassigned</option>
                  {assistants.map((assistant) => <option key={assistant.id} value={assistant.id}>{assistant.name}</option>)}
                </select>
              </label>
              <button className="crm-lead-save-secondary" disabled={saving || assignedTo === (lead.assignedTo || '')} onClick={saveAssignment} type="button">Save assignment</button>
              {assignmentMessage && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold leading-5 text-emerald-800 sm:basis-full" role="status">✓ {assignmentMessage}</p>}
            </div>
          )}

          {showDetails && <LeadInformation lead={lead} assistantMode={assistantMode} />}

          {showEditor && !showDetails && !saleMode && <LeadBrief lead={lead} />}

          {showEditor && <section className={`scroll-mt-4 ${showDetails ? 'mt-7 border-t border-stone-200 pt-6' : ''}`} ref={editorRef}>
            {lead.status === 'Lost' && status !== 'Lost' && <p className="mb-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-800">Reopening this lead keeps its earlier Lost history. Record the new conversation and choose the next status or follow-up.</p>}
            <h3 className="crm-lead-section-title">{saleMode ? 'Record the sale' : 'What happened on the call?'}</h3>
            <p className="mt-1 text-sm text-stone-500">{saleMode ? 'Enter the agreed property, amount and payment details.' : 'Pick the result, write a short note, and set the next call if needed.'}</p>

            {!saleMode && <div className="mt-4">
              <p className="crm-lead-label">Result</p>
              <div aria-label="Lead status" className="crm-lead-status-picker mt-2" role="radiogroup">
                {visibleStatuses.map((item) => (
                  <button aria-checked={status === item} className={`crm-status crm-status--${statusTone(item)} ${status === item ? 'is-picked' : ''}`} key={item} onClick={() => setStatus(item)} role="radio" type="button">{item === 'No Answer' ? 'No answer' : item}</button>
                ))}
              </div>
            </div>}

            {status !== 'Sale Closed' && <label className="crm-lead-label mt-5 block">
              {status === 'Lost' ? 'Why was this lead lost? *' : needsRetry ? 'Call attempt note *' : 'Conversation note *'}
              <textarea className="crm-lead-input mt-2 min-h-28" onChange={(event) => setContactNote(event.target.value)} placeholder={status === 'Lost' ? 'Real reason, e.g. "Bought a shop in another project in DHA"' : 'Client requirement, budget, response and agreed next step…'} value={contactNote} />
              {assistantMode && (() => {
                const needed = status === 'Lost' ? MIN_LOST_REASON : MIN_NOTE
                const count = letters(contactNote)
                return <span className={`mt-1 block text-xs font-semibold ${count >= needed ? 'text-emerald-700' : 'text-stone-400'}`}>{count >= needed ? '✓ ' : ''}{Math.min(count, needed)}/{needed} letters{status === 'Lost' ? ' — Lost needs a real reason' : ''}</span>
              })()}
            </label>}
            {status !== 'Sale Closed' && <div aria-label="Quick notes" className="mt-2 flex flex-wrap gap-1.5">
              {quickNotes.map((text) => <button className="crm-lead-chip-button" key={text} onClick={() => addQuickNote(text)} type="button">+ {text}</button>)}
            </div>}

            {!saleMode && <div className="mt-5">
              <p className="crm-lead-label">Lead rating</p>
              <div className="mt-1 flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button aria-label={`${value} star rating`} className={`grid h-10 w-10 place-items-center text-2xl transition ${value <= rating ? 'text-amber-500' : 'text-stone-300 hover:text-amber-300'}`} key={value} onClick={() => setRating(value)} type="button">★</button>
                ))}
                {rating > 0 && <button className="ml-2 text-xs font-semibold text-stone-400" onClick={() => setRating(0)} type="button">Clear</button>}
              </div>
            </div>}

            {status === 'Sale Closed' && (
              <div className="mt-4 grid gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:grid-cols-2">
                <p className="text-sm font-bold text-emerald-950 sm:col-span-2">Sale closing details</p>
                <label className="crm-lead-label">Property / unit *<input className="crm-lead-input mt-2" onChange={(event) => setSaleForm((current) => ({ ...current, saleProperty: event.target.value }))} value={saleForm.saleProperty} /></label>
                <label className="crm-lead-label">Final sale amount *<input className="crm-lead-input mt-2" onChange={(event) => setSaleForm((current) => ({ ...current, saleAmount: event.target.value }))} placeholder="e.g. 2 Cr or 80 Lac" type="text" value={saleForm.saleAmount} /></label>
                <label className="crm-lead-label">Closing date *<input className="crm-lead-input mt-2" onChange={(event) => setSaleForm((current) => ({ ...current, saleDate: event.target.value }))} type="date" value={saleForm.saleDate} /></label>
                <label className="crm-lead-label">Payment status<select className="crm-lead-input mt-2" onChange={(event) => setSaleForm((current) => ({ ...current, salePaymentStatus: event.target.value }))} value={saleForm.salePaymentStatus}><option>Pending</option><option>Partial</option><option>Paid</option></select></label>
                <label className="crm-lead-label sm:col-span-2">Assistant commission percentage<div className="relative mt-2"><input className="crm-lead-input pr-10" max="100" min="0" onChange={(event) => setSaleForm((current) => ({ ...current, saleCommission: event.target.value }))} placeholder="e.g. 2.5" step="0.01" type="number" value={saleForm.saleCommission} /><span className="absolute right-4 top-1/2 -translate-y-1/2 font-bold text-emerald-700">%</span></div></label>
              </div>
            )}

            {status === 'Already in Contact' && <p className="mt-5 rounded-xl bg-cyan-50 p-4 text-sm text-cyan-900">Already speaking with someone else. This lead stays in Lead Activity, with an optional scheduled follow-up. It is not marked Lost. To close a sale later, first save a positive status such as Contacted or Qualified.</p>}
            {status === 'Lost' && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">This lead will leave Follow-ups and Overdue. Its notes and activity history stay saved under Lost.</p>}
            {!finishedStatuses.includes(status) && <div className="crm-lead-panel mt-5 p-4">
              <label className="flex cursor-pointer items-center justify-between gap-4">
                <span><span className="block text-sm font-bold text-stone-950">{needsRetry ? 'When should we call again?' : 'Schedule the next call?'}</span><span className="mt-1 block text-xs text-stone-500">{needsRetry ? `${status} stays in Follow-ups with a Call Back task. It is not marked Lost automatically.` : 'Only scheduled leads appear in Follow-ups.'}</span></span>
                <input checked={needsFollowUp} disabled={needsRetry} className="h-5 w-5 accent-amber-500" onChange={(event) => setScheduleFollowUp(event.target.checked)} type="checkbox" />
              </label>

              {needsFollowUp && (
                <div className="mt-4">
                  <div aria-label="Quick follow-up times" className="flex flex-wrap gap-1.5">
                    {followUpPresets().map(([label, date]) => <button className={`crm-lead-chip-button ${followUpAt === localDateTime(date) ? 'is-picked' : ''}`} key={label} onClick={() => setFollowUpAt(localDateTime(date))} type="button">{label}</button>)}
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="crm-lead-label">
                      Date &amp; time *
                      <input className="crm-lead-input mt-2" max={assistantMode ? localDateTime(Date.now() + MAX_FOLLOW_UP_DAYS * 86400000) : undefined} min={localDateTime(new Date())} onChange={(event) => setFollowUpAt(event.target.value)} type="datetime-local" value={followUpAt} />
                    </label>
                    <label className="crm-lead-label">
                      What to discuss next
                      <input className="crm-lead-input mt-2" onChange={(event) => setFollowUpNote(event.target.value)} placeholder="e.g. Share payment plan" value={followUpNote} />
                    </label>
                  </div>
                </div>
              )}
            </div>}
          </section>}

          {!assistantMode && mode === 'full' && (
            <section className="mt-7 border-t border-rose-100 pt-5">
              {!showArchive ? <button className="text-xs font-bold text-rose-600" onClick={() => setShowArchive(true)} type="button">Archive this lead</button> : (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
                  <label className="crm-lead-label text-rose-700">Archive reason *<textarea className="crm-lead-input mt-2 min-h-20" onChange={(event) => setArchiveReason(event.target.value)} placeholder="Why should this lead be removed from active workflow?" value={archiveReason} /></label>
                  <div className="mt-3 flex justify-end gap-2"><button className="px-4 py-2 text-xs font-bold text-stone-500" onClick={() => setShowArchive(false)} type="button">Cancel</button><button className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50" disabled={saving} onClick={confirmArchive} type="button">{saving ? 'Archiving...' : 'Confirm Archive'}</button></div>
                </div>
              )}
            </section>
          )}
        </div>

        {showEditor && <footer className="crm-lead-foot shrink-0 px-4 py-3 sm:px-6">
          {error && <p className="mb-2 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-600" role="alert">{error}</p>}
          <div className="flex items-center gap-3">
            <p className="hidden flex-1 text-xs text-stone-400 sm:block">Tip: Ctrl + Enter saves</p>
            <button className={`crm-lead-save ${status === 'Sale Closed' ? 'is-sale' : status === 'Lost' ? 'is-lost' : ''}`} disabled={saving} onClick={saveLeadUpdate} type="button">{saveLabel}</button>
          </div>
        </footer>}
      </section>
    </div>
  )
}

export default LeadDetailsModal
