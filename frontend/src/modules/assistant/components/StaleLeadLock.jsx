import { resolveLeadPhone } from '../../leads/workflow'
import { leadInitials, statusTone, timeAgo, whatsappLink } from '../../leads/leadDisplay'

const lastWork = (lead) => lead.lastContactAt || lead.assignedAt || lead.createdAt

// Full-screen gate: the assistant must update ignored leads before using the workspace.
export default function StaleLeadLock({ leads, days, startCount, userName, waitingLeads = [], onOpen, onCall, onLogout }) {
  const staleIds = new Set(leads.map((lead) => lead.id))
  const waiting = waitingLeads.filter((lead) => !staleIds.has(lead.id))
  const waitingToday = waiting.filter((lead) => new Date(lead.createdAt).toDateString() === new Date().toDateString()).length
  const done = Math.max(0, startCount - leads.length)
  const progress = startCount ? Math.round((done / startCount) * 100) : 0
  return (
    <div aria-labelledby="stale-lock-title" aria-modal="true" className="crm-lock fixed inset-0 z-40 overflow-y-auto" role="dialog">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10">
        <section className="crm-lock-head">
          <p className="crm-lock-eyebrow">🔒 Workspace locked</p>
          <h2 className="mt-2 text-2xl font-extrabold leading-tight text-white sm:text-3xl" id="stale-lock-title">{userName ? `${userName}, ` : ''}update these {leads.length} lead{leads.length === 1 ? '' : 's'} first</h2>
          <p className="mt-2 text-sm leading-6 text-white/80">Nobody has worked on {leads.length === 1 ? 'this lead' : 'these leads'} for {days}+ days. Call the client, then save what happened, schedule the next call, or record why it was lost. Your workspace opens as soon as the list is empty.</p>
          {startCount > 0 && <div className="mt-4">
            <div className="flex justify-between text-xs font-bold text-white/80"><span>{done} of {startCount} done</span><span>{progress}%</span></div>
            <div className="crm-lock-progress mt-1.5"><span style={{ width: `${progress}%` }} /></div>
          </div>}
        </section>

        {waiting.length > 0 && <section className="crm-lock-waiting mt-4" aria-label="New leads waiting">
          <div className="flex items-center gap-3">
            <span className="crm-lock-waiting-count">{waiting.length}</span>
            <div className="min-w-0">
              <p className="text-base font-extrabold text-white">🔥 {waiting.length} new lead{waiting.length === 1 ? ' is' : 's are'} waiting for you</p>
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
          {waiting.length > 3 && <p className="mt-2 text-xs font-bold text-white/70">+ {waiting.length - 3} more waiting</p>}
        </section>}

        <ul className="mt-4 grid gap-3">
          {leads.map((lead) => {
            const phone = resolveLeadPhone(lead)
            const whatsapp = whatsappLink(phone)
            return (
              <li className="crm-lock-item" key={lead.id}>
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onOpen(lead, 'details')} type="button">
                  <span aria-hidden="true" className={`crm-avatar crm-avatar--${statusTone(lead.status)}`}>{leadInitials(lead.name)}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-base font-bold text-stone-950">{lead.name}</span>
                    <span className="block truncate text-xs font-semibold text-stone-500">{lead.projectName} · {lead.status}</span>
                    <span className="block text-xs font-bold text-rose-700">No work {timeAgo(lastWork(lead)).replace(' ago', '')}{lead.rescheduleCount > 2 ? ` · rescheduled ${lead.rescheduleCount}×` : ''}</span>
                  </span>
                </button>
                <div className="flex shrink-0 flex-wrap justify-end gap-2">
                  {phone && <a aria-label={`Call ${lead.name}`} className="crm-lock-call" href={`tel:${phone}`} onClick={() => onCall?.(lead)}>Call</a>}
                  {whatsapp && <a aria-label={`WhatsApp ${lead.name}`} className="crm-lock-whatsapp" href={whatsapp} rel="noreferrer" target="_blank">WhatsApp</a>}
                  <button className="crm-lock-update" onClick={() => onOpen(lead, 'update')} type="button">Update</button>
                </div>
              </li>
            )
          })}
        </ul>
        <p className="mt-6 text-center text-xs text-white/60">Marking a lead Lost needs a real reason. Your admin can see every update. <button className="font-bold text-white/80 underline" onClick={onLogout} type="button">Log out</button></p>
      </div>
    </div>
  )
}
