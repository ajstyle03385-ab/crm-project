import { resolveLeadPhone } from '../../leads/workflow'
import PhoneCopy from '../../leads/components/PhoneCopy'
import { leadInitials, statusTone, timeAgo, whatsappLink } from '../../leads/leadDisplay'

const lastWork = (lead) => lead.lastContactAt || lead.assignedAt || lead.createdAt

// Full-screen gate: the assistant must update ignored leads before using the workspace.
// Page buttons around the current page: 1 … 4 5 6 … 25
function pageList(page, pages) {
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((item) => item >= 1 && item <= pages))
  const sorted = [...wanted].sort((first, second) => first - second)
  return sorted.flatMap((item, index) => (index && item - sorted[index - 1] > 1 ? ['gap' + item, item] : [item]))
}

export default function StaleLeadLock({ leads, days, startCount, total = leads.length, page = 1, pages = 1, pageSize = 20, onPage, userName, waitingLeads = [], waitingTotal, onOpen, onCall, onLogout }) {
  const staleIds = new Set(leads.map((lead) => lead.id))
  const waiting = waitingLeads.filter((lead) => !staleIds.has(lead.id))
  const waitingCount = Math.max(waiting.length, (waitingTotal ?? waiting.length) - leads.filter((lead) => lead.status === 'New').length)
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const waitingToday = waiting.filter((lead) => Date.parse(lead.createdAt) >= startOfToday).length
  const done = Math.max(0, startCount - total)
  const progress = startCount ? Math.round((done / startCount) * 100) : 0
  return (
    <div aria-labelledby="stale-lock-title" aria-modal="true" className="crm-lock fixed inset-0 z-40 overflow-y-auto" role="dialog">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10">
        <section className="crm-lock-head">
          <p className="crm-lock-eyebrow">🔒 Workspace locked</p>
          <h2 className="mt-2 text-2xl font-extrabold leading-tight text-white sm:text-3xl" id="stale-lock-title">{userName ? `${userName}, ` : ''}update these {total} lead{total === 1 ? '' : 's'} first</h2>
          <p className="mt-2 text-sm leading-6 text-white/80">Nobody has worked on {total === 1 ? 'this lead' : 'these leads'} for {days}+ days. Call the client, then save what happened, schedule the next call, or record why it was lost. Your workspace opens as soon as the list is empty.</p>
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
          {leads.map((lead) => {
            const phone = resolveLeadPhone(lead)
            const whatsapp = whatsappLink(phone)
            return (
              <li className="crm-lock-item" key={lead.id}>
                <div className="crm-lock-info flex min-w-0 flex-1 items-center gap-3">
                  <span aria-hidden="true" className={`crm-avatar crm-avatar--${statusTone(lead.status)}`}>{leadInitials(lead.name)}</span>
                  <span className="min-w-0">
                    <button className="block max-w-full truncate text-left text-base font-bold text-stone-950 hover:underline" onClick={() => onOpen(lead, 'details')} type="button">{lead.name}</button>
                    <PhoneCopy phone={phone} />
                    <span className="block truncate text-xs font-semibold text-stone-500">{lead.projectName} · {lead.status}</span>
                    <span className="block text-xs font-bold text-rose-700">No work {timeAgo(lastWork(lead)).replace(' ago', '')}{lead.rescheduleCount > 2 ? ` · rescheduled ${lead.rescheduleCount}×` : ''}</span>
                  </span>
                </div>
                <div className="crm-lock-actions flex shrink-0 flex-wrap justify-end gap-2">
                  {phone && <a aria-label={`Call ${lead.name}`} className="crm-lock-call" href={`tel:${phone}`} onClick={() => onCall?.(lead)}>Call</a>}
                  {whatsapp && <a aria-label={`WhatsApp ${lead.name}`} className="crm-lock-whatsapp" href={whatsapp} rel="noreferrer" target="_blank">WhatsApp</a>}
                  <button className="crm-lock-update" onClick={() => onOpen(lead, 'update')} type="button">Update</button>
                </div>
              </li>
            )
          })}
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
        <p className="mt-6 text-center text-xs text-white/60">Marking a lead Lost needs a real reason. Your admin can see every update. <button className="font-bold text-white/80 underline" onClick={onLogout} type="button">Log out</button></p>
      </div>
    </div>
  )
}
