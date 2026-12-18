import { canCloseSale, isScheduledLead, resolveLeadPhone, retryStatuses } from '../../leads/workflow'
import { formatLeadExportDate } from '../../leads/leadExport'
import { leadInitials, statusTone } from '../../leads/leadDisplay'
import WeakLeadBadge from '../../leads/components/WeakLeadBadge'

export default function MobileLeadCards({ leads, selectedIds, onSelect, onOpen, onCall, timezone, invalidRange, loading, onTask, taskOptions, searchQuery = '', onClearSearch, quickFilter = '', onShowAllFollowUps }) {
  if (!leads.length) return <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-5 py-10 text-center lg:hidden">
    <p className="font-bold text-stone-950">
      {loading
        ? 'Loading your leads...'
        : invalidRange
          ? 'Check your dates'
          : searchQuery
            ? 'No matching leads found'
            : quickFilter === 'overdue'
              ? 'No overdue follow-ups'
              : quickFilter === 'dueToday'
                ? 'No follow-ups due today'
                : 'No leads in this view'}
    </p>
    <p className="mt-2 text-sm leading-6 text-stone-500">
      {loading
        ? 'Getting the latest assignments.'
        : invalidRange
          ? 'The start date must be before the end date.'
          : searchQuery
            ? `No assigned leads match "${searchQuery}". Check the name or phone number.`
            : quickFilter === 'overdue'
              ? 'All caught up! None of your scheduled follow-ups are overdue right now.'
              : quickFilter === 'dueToday'
                ? 'You have no follow-up calls scheduled for today.'
                : 'No leads in this view. Try All Leads or adjust your filters.'}
    </p>
    {!loading && !invalidRange && searchQuery && onClearSearch && <button className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-stone-950" onClick={onClearSearch} type="button">Clear search</button>}
    {!loading && !invalidRange && !searchQuery && quickFilter && onShowAllFollowUps && <button className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-stone-950" onClick={onShowAllFollowUps} type="button">Show all follow-ups</button>}
  </div>

  return <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:hidden">
    {leads.map((lead) => {
      const phone = resolveLeadPhone(lead)
      const scheduled = isScheduledLead(lead)
      const overdue = scheduled && new Date(lead.followUpAt) < new Date()
      const attempted = retryStatuses.includes(lead.status)
      const contacted = !attempted && (Boolean(lead.lastContactAt) || lead.status !== 'New')
      return <article key={lead.id} className={`min-w-0 rounded-2xl border bg-white p-4 shadow-sm ${selectedIds.includes(lead.id) ? 'border-amber-500 ring-1 ring-amber-500' : 'border-stone-200'}`}>
        <div className="flex items-start gap-2">
          <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onOpen(lead, 'details')} type="button">
            <span aria-hidden="true" className={`crm-avatar crm-avatar--${statusTone(lead.status)}`}>{leadInitials(lead.name)}</span>
            <span className="min-w-0">
              <span className="block text-lg font-bold leading-snug text-stone-950 [overflow-wrap:anywhere]">{lead.name}</span>
              <span className="block text-xs font-semibold text-stone-500 [overflow-wrap:anywhere]">{lead.projectName || 'General inquiry'}</span>
              <WeakLeadBadge reasons={lead.weakReasons} />
            </span>
          </button>
          <label className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-stone-50">
            <input className="h-5 w-5 accent-amber-500" aria-label={`Select ${lead.name}`} type="checkbox" checked={selectedIds.includes(lead.id)} onChange={(event) => onSelect(lead.id, event.target.checked)} />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
          <span className={`crm-status crm-status--${statusTone(lead.status)}`}>{lead.status}</span>
          <span className={`crm-status crm-status--${attempted ? 'gold' : contacted ? 'emerald' : 'stone'}`}>{attempted ? 'Attempted' : contacted ? 'Contacted' : 'Not contacted'}</span>
        </div>
        <p className="mt-3 break-words text-sm font-semibold text-stone-700">{phone || 'No phone number'}</p>
        {lead.email && <p className="mt-0.5 break-all text-xs text-stone-500">{lead.email}</p>}
        <p className="mt-1 text-xs leading-5 text-stone-500">Received {formatLeadExportDate(lead.createdAt, timezone) || 'recently'}</p>
        {scheduled && <p className={`mt-3 rounded-xl px-3 py-2 text-xs font-semibold leading-5 ${overdue ? 'bg-rose-50 text-rose-700' : 'bg-blue-50 text-blue-700'}`}>{overdue ? 'Overdue' : 'Follow-up'} · {formatLeadExportDate(lead.followUpAt, timezone)}</p>}
        {!['Sale Closed', 'Closed', 'Lost'].includes(lead.status) && <label className="mt-3 block text-xs font-semibold text-stone-500">Next task<select className="mt-1 min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-stone-700" value={lead.task || 'Contact Lead'} onChange={(event) => onTask(lead, event.target.value)}>{taskOptions.map((task) => <option key={task}>{task}</option>)}</select></label>}
        {lead.status === 'Sale Closed' && <p className="mt-3 text-xs font-semibold text-emerald-700">Commission: {lead.saleCommission || '0%'}</p>}
        <div className={`mt-4 grid gap-2 ${phone ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {phone && <a className="assistant-call flex min-h-11 items-center justify-center" href={`tel:${phone}`} onClick={() => onCall(lead)} aria-label={`Call ${lead.name}`}>Call client</a>}
          <button className="min-h-11 rounded-xl border border-stone-200 px-2 text-sm font-bold text-stone-700 hover:border-amber-400" onClick={() => onOpen(lead, 'details')} type="button">View lead</button>
        </div>
        {!['Sale Closed', 'Closed'].includes(lead.status) && <button className="mt-2 min-h-11 w-full rounded-xl bg-amber-400 px-2 text-sm font-bold text-stone-950" onClick={() => onOpen(lead, 'update')} type="button">{lead.status === 'Lost' ? 'Reopen lead' : 'Update lead'}</button>}
        {canCloseSale(lead) && <button className="mt-2 min-h-11 w-full rounded-xl bg-emerald-50 text-sm font-bold text-emerald-800" onClick={() => onOpen(lead, 'sale')} type="button">Close sale</button>}
      </article>
    })}
  </div>
}
