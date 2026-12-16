import { resolveLeadPhone } from '../../leads/workflow'
import { useState } from 'react'
import PhoneCopy from '../../leads/components/PhoneCopy'
import { formAnswerList } from '../../leads/components/LeadInformation'
import { getAssignedLead } from '../../../services/crmApi'
import { leadInitials, statusTone, timeAgo, whatsappLink } from '../../leads/leadDisplay'

const lastWork = (lead) => lead.lastContactAt || lead.assignedAt || lead.createdAt

// Full-screen gate: the assistant must update ignored leads before using the workspace.
const formatWhen = (value) => {
  const time = Date.parse(value)
  return Number.isFinite(time) ? `${new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${timeAgo(value)}` : ''
}

// One ignored lead: number, last talk, the client's form, and the actions.
function LockLeadItem({ lead, onCall, onOpen }) {
  const phone = resolveLeadPhone(lead)
  const whatsapp = whatsappLink(phone)
  const last = (lead.interactionHistory || []).at(-1)
  const lastNote = last?.note || lead.lastContactNote
  const [formOpen, setFormOpen] = useState(false)
  const [details, setDetails] = useState(null)
  const [loadError, setLoadError] = useState('')
  const toggleForm = () => {
    setFormOpen((open) => !open)
    if (details || formOpen) return
    setLoadError('')
    getAssignedLead(lead.id).then((result) => setDetails(result.lead || result)).catch(() => setLoadError('Could not load the form. Try again.'))
  }
  const full = details || lead
  const answers = details ? formAnswerList(details) : []
  const history = [...(full.interactionHistory || [])].reverse().slice(0, 3)
  const basics = [['Message', full.message], ['Budget', full.budget], ['Property type', full.propertyType], ['Email', full.email], ['Source', full.source], ['Received', formatWhen(full.createdAt)]].filter(([, value]) => String(value || '').trim())
  return (
    <li className="crm-lock-item">
      <div className="crm-lock-info flex min-w-0 flex-1 items-start gap-3">
        <span aria-hidden="true" className={`crm-avatar crm-avatar--${statusTone(lead.status)}`}>{leadInitials(lead.name)}</span>
        <span className="min-w-0 flex-1">
          <button className="block max-w-full truncate text-left text-base font-bold text-stone-950 hover:underline" onClick={() => onOpen(lead, 'details')} type="button">{lead.name}</button>
          {phone ? <PhoneCopy phone={phone} /> : <span className="block text-xs font-semibold text-stone-500">No phone number</span>}
          <span className="block truncate text-xs font-semibold text-stone-500">{lead.projectName} · {lead.status}</span>
          <span className="crm-lock-flag">⚠ No work {timeAgo(lastWork(lead)).replace(' ago', '')}{lead.rescheduleCount > 2 ? ` · rescheduled ${lead.rescheduleCount}×` : ''}</span>
        </span>
      </div>
      <div className="crm-lock-actions flex shrink-0 flex-wrap justify-end gap-2">
        {phone && <a aria-label={`Call ${lead.name} now`} className="crm-lock-call" href={`tel:${phone}`} onClick={() => onCall?.(lead)}>📞 Call now</a>}
        {whatsapp && <a aria-label={`WhatsApp ${lead.name}`} className="crm-lock-whatsapp" href={whatsapp} rel="noreferrer" target="_blank">WhatsApp</a>}
        <button aria-expanded={formOpen} className="crm-lock-form" onClick={toggleForm} type="button">{formOpen ? 'Hide form' : 'Show form'}</button>
        <button className="crm-lock-update" onClick={() => onOpen(lead, 'update')} type="button">Update</button>
      </div>
      <div className="crm-lock-talk">
        <p className="crm-lock-label">Last conversation</p>
        {lastNote
          ? <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-stone-800">“{lastNote}”<span className="mt-1 block text-xs font-semibold text-stone-500">{[last?.status, last?.updatedByName, formatWhen(last?.contactedAt || lead.lastContactAt)].filter(Boolean).join(' · ')}</span></p>
          : <p className="mt-1 text-sm font-semibold text-rose-700">Nobody has talked to this client yet.</p>}
      </div>
      {formOpen && <div className="crm-lock-formbox">
        <p className="crm-lock-label">What the client filled in the form</p>
        {loadError && <p className="mt-2 text-sm font-semibold text-rose-700" role="alert">{loadError}</p>}
        {!details && !loadError && <p className="mt-2 text-sm text-stone-500" role="status">Loading form…</p>}
        {details && <dl className="crm-lock-answers mt-2">
          {[...basics, ...answers].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          {!basics.length && !answers.length && <p className="text-sm text-stone-500">The client did not fill any extra details.</p>}
        </dl>}
        {details && history.length > 1 && <>
          <p className="crm-lock-label mt-4">Earlier conversations</p>
          <ul className="mt-1 grid gap-2">
            {history.slice(1).map((entry, index) => <li className="text-sm leading-6 text-stone-700" key={index}>“{entry.note || entry.status}” <span className="text-xs font-semibold text-stone-500">· {[entry.status, entry.updatedByName, formatWhen(entry.contactedAt)].filter(Boolean).join(' · ')}</span></li>)}
          </ul>
        </>}
      </div>}
    </li>
  )
}

// Page buttons around the current page: 1 … 4 5 6 … 25
function pageList(page, pages) {
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((item) => item >= 1 && item <= pages))
  const sorted = [...wanted].sort((first, second) => first - second)
  return sorted.flatMap((item, index) => (index && item - sorted[index - 1] > 1 ? ['gap' + item, item] : [item]))
}

// With onClose it is the same list while the lock is paused: closable, with the relock date.
export default function StaleLeadLock({ leads, days, startCount, total = leads.length, page = 1, pages = 1, pageSize = 20, onPage, userName, waitingLeads = [], waitingTotal, onOpen, onCall, onLogout, onClose, pausedUntil }) {
  const staleIds = new Set(leads.map((lead) => lead.id))
  const waiting = onClose ? [] : waitingLeads.filter((lead) => !staleIds.has(lead.id))
  const relock = pausedUntil ? new Date(pausedUntil).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
  const waitingCount = Math.max(waiting.length, (waitingTotal ?? waiting.length) - leads.filter((lead) => lead.status === 'New').length)
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const waitingToday = waiting.filter((lead) => Date.parse(lead.createdAt) >= startOfToday).length
  const done = Math.max(0, startCount - total)
  const progress = startCount ? Math.round((done / startCount) * 100) : 0
  return (
    <div aria-labelledby="stale-lock-title" aria-modal="true" className="crm-lock fixed inset-0 z-40 overflow-y-auto" role="dialog">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10">
        <section className="crm-lock-head">
          <div className="flex items-start justify-between gap-3">
            <p className="crm-lock-eyebrow">{onClose ? '⚠ Leads with no work' : '🔒 Workspace locked'}</p>
            {onClose && <button aria-label="Close the list" className="crm-lock-close" onClick={onClose} type="button">✕ Close</button>}
          </div>
          <h2 className="mt-2 text-2xl font-extrabold leading-tight text-white sm:text-3xl" id="stale-lock-title">{userName ? `${userName}, ` : ''}update these {total} lead{total === 1 ? '' : 's'}{onClose ? '' : ' first'}</h2>
          <p className="mt-2 text-sm leading-6 text-white/80">Nobody has worked on {total === 1 ? 'this lead' : 'these leads'} for {days}+ days. Call the client, then save what happened, schedule the next call, or record why it was lost. {onClose ? <>Your workspace will lock again on <b className="text-white">{relock}</b> if any are still here.</> : 'Your workspace opens as soon as the list is empty.'}</p>
          {startCount > 0 && <div className="mt-4">
            <div className="flex justify-between text-xs font-bold text-white/80"><span>{done} of {startCount} done</span><span>{progress}%</span></div>
            <div className="crm-lock-progress mt-1.5"><span style={{ width: `${progress}%` }} /></div>
          </div>}
        </section>

        {waiting.length > 0 && <section className="crm-lock-waiting mt-4" aria-label="New leads waiting">
          <div className="flex items-center gap-3">
            <span className="crm-lock-waiting-count">{waitingCount}</span>
            <div className="min-w-0">
              <p className="text-base font-extrabold text-white">🔥 {waitingCount} new lead{waitingCount === 1 ? ' is' : 's are'} waiting for you</p>
              <p className="text-xs font-semibold text-white/75">{waitingToday ? `${waitingToday} arrived today · ` : ''}Fresh buyers — finish the list below to unlock and call them first.</p>
            </div>
          </div>
          <ul className="mt-3 grid gap-2 sm:grid-cols-3" aria-hidden="true">
            {waiting.slice(0, 3).map((lead) => (
              <li className="crm-lock-teaser" key={lead.id}>
                <span className="crm-lock-teaser-name">{lead.name}</span>
                <span className="block truncate text-xs font-semibold text-white/80">{lead.projectName}</span>
                <span className="block truncate text-xs text-[#e2c27a]">{[lead.budget, lead.propertyType].filter(Boolean).join(' · ') || timeAgo(lead.createdAt)}</span>
                <span className="crm-lock-teaser-tag">🔒 Locked</span>
              </li>
            ))}
          </ul>
          {waitingCount > 3 && <p className="mt-2 text-xs font-bold text-white/70">+ {waitingCount - 3} more waiting</p>}
        </section>}

        {pages > 1 && <p className="mt-5 text-sm font-bold text-white/80">Showing {(page - 1) * pageSize + 1}–{Math.min(total, (page - 1) * pageSize + leads.length)} of {total} · oldest first</p>}
        <ul className="mt-3 grid gap-3">
          {leads.map((lead) => <LockLeadItem key={lead.id} lead={lead} onCall={onCall} onOpen={onOpen} />)}
        </ul>
        {pages > 1 && <nav aria-label="Pending lead pages" className="crm-lock-pager mt-5">
          <button disabled={page <= 1} onClick={() => { onPage(page - 1); window.document.querySelector('.crm-lock')?.scrollTo(0, 0) }} type="button">‹ Previous</button>
          <span className="flex flex-wrap justify-center gap-1.5">
            {pageList(page, pages).map((item) => typeof item === 'string'
              ? <span aria-hidden="true" className="px-1 text-white/50" key={item}>…</span>
              : <button aria-current={item === page ? 'page' : undefined} aria-label={`Page ${item}`} className={item === page ? 'is-active' : ''} key={item} onClick={() => { onPage(item); window.document.querySelector('.crm-lock')?.scrollTo(0, 0) }} type="button">{item}</button>)}
          </span>
          <button disabled={page >= pages} onClick={() => { onPage(page + 1); window.document.querySelector('.crm-lock')?.scrollTo(0, 0) }} type="button">Next ›</button>
        </nav>}
        <p className="mt-6 text-center text-xs text-white/60">Marking a lead Lost needs a real reason. Your admin can see every update. {onClose
          ? <button className="font-bold text-white/80 underline" onClick={onClose} type="button">Back to my workspace</button>
          : <button className="font-bold text-white/80 underline" onClick={onLogout} type="button">Log out</button>}</p>
      </div>
    </div>
  )
}
