import { useState } from 'react'
import { isScheduledLead, resolveLeadPhone } from '../workflow'
import { adSource, isTrackingField, statusTone, timeAgo } from '../leadDisplay'

function DetailItem({ label, value }) {
  if (value === null || value === undefined || String(value).trim() === '') return null
  return (
    <div className="crm-info-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function Section({ title, children, className = '' }) {
  return (
    <section className={`crm-lead-panel mt-4 p-4 sm:p-5 ${className}`}>
      <h3 className="crm-lead-section-title">{title}</h3>
      {children}
    </section>
  )
}

function readableLabel(label) {
  const text = label.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase()
}

function readableAnswer(value) {
  if (Array.isArray(value)) return value.map(readableAnswer).filter(Boolean).join(', ')
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') return JSON.stringify(value, null, 2)
  const text = String(value).trim()
  return /https?:\/\/|@/i.test(text) ? text : text.replace(/_/g, ' ')
}

// The client's own form answers that are not already shown elsewhere.
export function formAnswerList(lead) {
  const resolvedPhone = resolveLeadPhone(lead)
  const hiddenCustomFields = new Set(['projectslug', 'projectid', 'pageurl', 'useragent', 'remoteip', 'poweredby', 'formid', 'formname'])
  const displayedFields = {
    name: lead.name, fullname: lead.name,
    email: lead.email, emailaddress: lead.email,
    phone: resolvedPhone, contact: resolvedPhone, contactnumber: resolvedPhone, mobile: resolvedPhone, phonenumber: resolvedPhone, whatsapp: resolvedPhone, whatsappnumber: resolvedPhone,
    budget: lead.budget, propertytype: lead.propertyType,
  }
  const visibleCustomFields = Object.entries(lead.customFields || {}).filter(([key, value]) => {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '')
    const answerText = readableAnswer(value)
    if (answerText === '') return false
    if (hiddenCustomFields.has(normalizedKey) || normalizedKey.includes('projectslug') || isTrackingField(key)) return false
    if (answerText === readableAnswer(displayedFields[normalizedKey])) return false
    if (lead.budget && (normalizedKey.includes('budget') || key.includes('بجٹ')) && answerText === readableAnswer(lead.budget)) return false
    if (lead.propertyType && (normalizedKey.includes('villa') || normalizedKey.includes('property') || key.includes('ولا')) && answerText === readableAnswer(lead.propertyType)) return false
    if (resolvedPhone && answerText.replace(/^(?:p|tel|phone|whatsapp)\s*:\s*/i, '').trim() === resolvedPhone) return false
    return true
  })
  return visibleCustomFields.map(([label, value]) => [readableLabel(label), readableAnswer(value)])
}

// Compact client form + past talks, shown above the update form.
// New leads show the form open; older leads keep it behind a button.
export function LeadBrief({ lead }) {
  const [formOpen, setFormOpen] = useState(lead.status === 'New')
  const answers = formAnswerList(lead)
  const basics = [['Message', lead.message], ['Budget', lead.budget], ['Property type', lead.propertyType], ['Email', lead.email], ['Source', lead.source], ['Ad source', adSource(lead.customFields)?.label]].filter(([, value]) => String(value || '').trim())
  const rows = [...basics, ...answers]
  const history = [...(lead.interactionHistory || [])].reverse().slice(0, 3)
  return (
    <section className="crm-lead-brief mb-6" aria-label="Client form and past conversations">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="crm-lead-section-title">{lead.status === 'New' ? 'What the client asked' : 'Your past conversations'}</h3>
        {lead.status !== 'New' && <button aria-expanded={formOpen} className="crm-lead-brief-toggle" onClick={() => setFormOpen((open) => !open)} type="button">{formOpen ? 'Hide form' : 'Show form'}</button>}
      </div>
      {lead.status !== 'New' && (history.length
        ? <ul className="mt-2 grid gap-2">{history.map((entry, index) => <li className="crm-lead-brief-talk" key={index}><p className="whitespace-pre-wrap text-sm leading-6 text-stone-800">“{entry.note || entry.status}”</p><p className="mt-0.5 text-xs font-semibold text-stone-500">{[entry.status, entry.updatedByName, entry.contactedAt && timeAgo(entry.contactedAt)].filter(Boolean).join(' · ')}</p></li>)}</ul>
        : <p className="mt-2 text-sm font-semibold text-rose-700">Nobody has talked to this client yet.</p>)}
      {formOpen && (rows.length
        ? <dl className="crm-lead-brief-form mt-3">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        : <p className="mt-2 text-sm text-stone-500">The client did not fill any extra details in the form.</p>)}
    </section>
  )
}

function LeadInformation({ lead, assistantMode = false }) {
  const resolvedPhone = resolveLeadPhone(lead)
  const visibleCustomFields = formAnswerList(lead)
  // New leads: the client's own answers come first, before anything else.
  const formFirst = lead.status === 'New'
  const formAnswersSection = visibleCustomFields.length > 0 && (
    <Section title="Client form answers">
      <dl className="crm-info-list is-stacked mt-3">
        {visibleCustomFields.map(([label, value]) => <DetailItem key={label} label={label} value={value} />)}
      </dl>
    </Section>
  )

  return (
    <>
    {!resolvedPhone && lead.source === 'Meta Lead Ads' && (
      <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-950" role="status">
        <p className="font-bold text-amber-900">Phone number was not sent by Meta for this lead</p>
        <p className="mt-1 text-amber-800">
          Meta Instant Form {lead.metaFormId ? <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono font-bold">{lead.metaFormId}</code> : null} only submitted the contact fields shown below (e.g. Full Name, Email, City, Job Title) without a <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">phone_number</code> / <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">phone</code> field. To receive phone numbers on new leads, add a <b>Phone number</b> question to the active Meta Instant Form in Meta Ads Manager.
        </p>
      </div>
    )}
    {isScheduledLead(lead) && (() => {
      const late = new Date(lead.followUpAt) < new Date()
      return (
        <div className={`crm-lead-next ${late ? 'is-late' : ''}`} role="status">
          <p className="text-xs font-bold uppercase tracking-wider">{late ? 'Follow-up overdue' : 'Next follow-up'}</p>
          <p className="mt-1 text-base font-bold">{new Date(lead.followUpAt).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} <span className="font-semibold opacity-75">· {timeAgo(lead.followUpAt)}</span></p>
          {lead.followUpNote && <p className="mt-1 text-sm">{lead.followUpNote}</p>}
        </div>
      )
    })()}

    {lead.message?.trim() && <blockquote className="crm-lead-quote">
      <p className="text-xs font-bold uppercase tracking-wider text-stone-500">Client message</p>
      <p className="mt-2 whitespace-pre-wrap text-base leading-7 text-stone-800 [overflow-wrap:anywhere]">{lead.message}</p>
    </blockquote>}

    {formFirst && formAnswersSection}

    <Section title="Contact & interest">
      <dl className="crm-info-list mt-3">
        <DetailItem label="Phone" value={resolvedPhone || 'Not provided in form'} />
        <DetailItem label="Email" value={lead.email} />
        <DetailItem label="Budget" value={lead.budget} />
        <DetailItem label="Property type" value={lead.propertyType} />
        <DetailItem label="Source" value={lead.source} />
        <AdSourceItem lead={lead} />
        <DetailItem label="Received" value={`${new Date(lead.createdAt).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} (${timeAgo(lead.createdAt)})`} />
        <DetailItem label="Current task" value={lead.task} />
        <DetailItem label="Rating" value={lead.rating ? `${'★'.repeat(lead.rating)}${'☆'.repeat(5 - lead.rating)}` : ''} />
        {lead.metaCreatedAt && <DetailItem label="Meta submitted" value={new Date(lead.metaCreatedAt).toLocaleString()} />}
        {!assistantMode && lead.metaRecoverySource && <DetailItem label="Meta delivery path" value={lead.metaRecoverySource === 'reconciliation' ? 'Missed-lead recovery' : 'Webhook'} />}
        {!assistantMode && lead.assignmentEmailStatus && <DetailItem label="Assignment email" value={{
          sending: 'Sending — reopen this lead to refresh',
          accepted: 'Accepted by email provider (inbox delivery not confirmed)',
          failed: 'Failed — check email provider settings and server logs',
          missing_email: 'Not sent — add an email address in Team',
          disabled: 'Not sent — new lead notifications are disabled',
        }[lead.assignmentEmailStatus] || 'No email status recorded'} />}
      </dl>
    </Section>

    {lead.status === 'Sale Closed' && (
      <Section className="is-sale" title="Closed sale">
        <dl className="crm-info-list mt-3">
          <DetailItem label="Property / unit" value={lead.saleProperty} />
          <DetailItem label="Sale amount" value={lead.saleAmount} />
          {lead.saleDate && <DetailItem label="Closing date" value={new Date(lead.saleDate).toLocaleDateString()} />}
          <DetailItem label="Payment status" value={lead.salePaymentStatus} />
          <DetailItem label="Commission" value={lead.saleCommission} />
          <DetailItem label="Closed by" value={lead.saleClosedByName} />
        </dl>
      </Section>
    )}

    {!formFirst && formAnswersSection}

    {lead.lastContactNote && !(lead.interactionHistory || []).length && (
      <Section title="Last conversation">
        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-800">{lead.lastContactNote}</p>
        {lead.lastContactAt && <p className="mt-2 text-xs text-stone-500">{new Date(lead.lastContactAt).toLocaleString()} · {timeAgo(lead.lastContactAt)}</p>}
      </Section>
    )}

    {!lead.lastContactNote && !(lead.interactionHistory || []).length && <p className="crm-lead-empty mt-4">No conversations recorded yet. Call the client and save what they said.</p>}

    {(lead.interactionHistory || []).length > 0 && <ActivityTimeline history={lead.interactionHistory} />}

    {Boolean(lead.taskHistory?.length) && <Section title="Task changes">
      <ul className="mt-2 space-y-2">
        {[...lead.taskHistory].reverse().map((entry, index) => <li className="text-sm text-stone-700" key={index}>
          <b>{entry.previousTask || '—'}</b> → <b>{entry.task}</b> <span className="text-stone-500">· {entry.updatedByName || 'Admin'} · {timeAgo(entry.updatedAt)}</span>
        </li>)}
      </ul>
    </Section>}
    </>
  )
}

// Where the click came from, without the long tracking codes.
function AdSourceItem({ lead }) {
  const ad = adSource(lead.customFields)
  if (!ad) return null
  const ids = [['Campaign ID', ad.campaign], ['Ad set ID', ad.adSet], ['Ad ID', ad.ad]].filter(([, value]) => value)
  return (
    <div className="crm-info-row">
      <dt>Ad source</dt>
      <dd>
        {ad.label}
        {ids.length > 0 && <details className="mt-1 text-xs text-stone-500"><summary className="cursor-pointer font-semibold">Ad IDs</summary>{ids.map(([label, value]) => <p className="mt-1 [overflow-wrap:anywhere]" key={label}>{label}: {value}</p>)}</details>}
      </dd>
    </div>
  )
}

function ActivityTimeline({ history }) {
  const [showAll, setShowAll] = useState(false)
  const sorted = [...history].sort((first, second) => new Date(second.contactedAt) - new Date(first.contactedAt))
  const visible = showAll ? sorted : sorted.slice(0, 4)
  return (
    <Section title={`Activity timeline (${sorted.length})`}>
      <ol className="crm-timeline mt-3">
        {visible.map((activity, index) => (
          <li className={`crm-timeline-item crm-timeline-item--${statusTone(activity.status)}`} key={`${activity.contactedAt}-${index}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`crm-status crm-status--${statusTone(activity.status)}`}>{activity.status}</span>
              {activity.method && <span className="text-xs font-semibold text-stone-500">{activity.method}</span>}
              <time className="ml-auto text-xs font-semibold text-stone-500" dateTime={activity.contactedAt} title={new Date(activity.contactedAt).toLocaleString()}>{timeAgo(activity.contactedAt)}</time>
            </div>
            {activity.note && <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-stone-800 [overflow-wrap:anywhere]">{activity.note}</p>}
            <p className="mt-1 text-xs font-semibold text-stone-500">By {activity.updatedByName || 'Admin'} · {new Date(activity.contactedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
          </li>
        ))}
      </ol>
      {sorted.length > 4 && <button className="mt-3 text-sm font-bold text-amber-700" onClick={() => setShowAll((value) => !value)} type="button">{showAll ? 'Show less' : `Show all ${sorted.length} activities`}</button>}
    </Section>
  )
}

export default LeadInformation
