import { isScheduledLead, resolveLeadPhone } from '../workflow'

function DetailItem({ label, value }) {
  if (value === null || value === undefined || String(value).trim() === '') return null
  return (
    <div className="min-w-0 rounded-xl bg-stone-50 p-4">
      <p className="text-sm font-medium leading-5 text-stone-600 [overflow-wrap:anywhere]">{label}</p>
      <p className="mt-2 whitespace-pre-wrap text-base font-semibold leading-6 text-stone-900 [overflow-wrap:anywhere]">{value}</p>
    </div>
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

function LeadInformation({ lead, assistantMode = false }) {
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
    if (hiddenCustomFields.has(normalizedKey) || normalizedKey.includes('projectslug')) return false
    if (answerText === readableAnswer(displayedFields[normalizedKey])) return false
    if (lead.budget && (normalizedKey.includes('budget') || key.includes('بجٹ')) && answerText === readableAnswer(lead.budget)) return false
    if (lead.propertyType && (normalizedKey.includes('villa') || normalizedKey.includes('property') || key.includes('ولا')) && answerText === readableAnswer(lead.propertyType)) return false
    if (resolvedPhone && answerText.replace(/^(?:p|tel|phone|whatsapp)\s*:\s*/i, '').trim() === resolvedPhone) return false
    return true
  })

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
    <div className="grid gap-3 sm:grid-cols-2">
      <DetailItem label="Phone" value={resolvedPhone || 'Not provided in form'} />
      <DetailItem label="Email" value={lead.email} />
      <DetailItem label="Budget" value={lead.budget} />
      <DetailItem label="Property type" value={lead.propertyType} />
      <DetailItem label="Source" value={lead.source} />
      {!assistantMode && lead.assignmentEmailStatus && <DetailItem label="Assignment email" value={{
        sending: 'Sending — reopen this lead to refresh',
        accepted: 'Accepted by email provider (inbox delivery not confirmed)',
        failed: 'Failed — check email provider settings and server logs',
        missing_email: 'Not sent — add an email address in Team',
        disabled: 'Not sent — new lead notifications are disabled',
      }[lead.assignmentEmailStatus] || 'No email status recorded'} />}
      {lead.metaCreatedAt && <DetailItem label="Meta submitted" value={new Date(lead.metaCreatedAt).toLocaleString()} />}
      {!assistantMode && lead.metaRecoverySource && <DetailItem label="Meta delivery path" value={lead.metaRecoverySource === 'reconciliation' ? 'Missed-lead recovery' : 'Webhook'} />}
      <DetailItem label="Rating" value={lead.rating ? `${lead.rating} / 5` : ''} />
      <DetailItem label="Current task" value={lead.task} />
      {isScheduledLead(lead) && <DetailItem label="Next follow-up" value={new Date(lead.followUpAt).toLocaleString()} />}
      <DetailItem label="Follow-up note" value={lead.followUpNote} />
    </div>

    {lead.status === 'Sale Closed' && (
      <section className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <h3 className="text-base font-bold text-emerald-800">Closed sale</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <DetailItem label="Property / unit" value={lead.saleProperty} />
          <DetailItem label="Sale amount" value={lead.saleAmount} />
          {lead.saleDate && <DetailItem label="Closing date" value={new Date(lead.saleDate).toLocaleDateString()} />}
          <DetailItem label="Payment status" value={lead.salePaymentStatus} />
          <DetailItem label="Commission" value={lead.saleCommission} />
          <DetailItem label="Closed by" value={lead.saleClosedByName} />
        </div>
      </section>
    )}

    {visibleCustomFields.length > 0 && (
      <section className="mt-5 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
        <h3 className="text-base font-bold text-blue-900">Client form answers</h3>
        <div className="mt-3 grid gap-3">
          {visibleCustomFields.map(([label, value]) => <DetailItem key={label} label={readableLabel(label)} value={readableAnswer(value)} />)}
        </div>
      </section>
    )}

    {lead.message?.trim() && <div className="mt-3 rounded-xl bg-stone-50 p-4">
      <p className="text-sm font-medium text-stone-600">Client inquiry</p>
      <p className="mt-2 whitespace-pre-wrap text-base leading-7 text-stone-800 [overflow-wrap:anywhere]">{lead.message}</p>
    </div>}

    {lead.lastContactNote && !(lead.interactionHistory || []).length && (
      <div className="mt-5 rounded-xl bg-blue-50 p-4">
        <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Last conversation</p>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-blue-950">{lead.lastContactNote}</p>
        {lead.lastContactAt && <p className="mt-2 text-[10px] text-blue-500">{new Date(lead.lastContactAt).toLocaleString()}</p>}
      </div>

    )}

    {!lead.lastContactNote && !(lead.interactionHistory || []).length && <p className="mt-5 text-sm text-stone-500">No conversations recorded yet.</p>}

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
    {Boolean(lead.taskHistory?.length) && <section className="mt-4 rounded-xl border border-stone-200 p-4">
      <h3 className="text-xs font-bold uppercase text-stone-500">Task history</h3>
      {[...lead.taskHistory].reverse().map((entry, index) => <p className="mt-3 text-sm text-stone-700" key={index}>
        {entry.previousTask} ? {entry.task} ? {entry.updatedByName || 'Admin'} ? {new Date(entry.updatedAt).toLocaleString()}
      </p>)}
    </section>}
    </>
  )
}

export default LeadInformation
