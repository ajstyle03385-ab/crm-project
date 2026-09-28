const presets = [['all', 'All dates'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 Days'], ['month', 'This Month'], ['custom', 'Custom']]
const inputClass = 'mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm font-normal text-stone-900 outline-none focus:border-amber-500'

export default function LeadExportFilters({ filters, preset, projects, timezone, count, listLabel, invalidRange, onPreset, onChange, onReset, onExport, dateField = 'createdAt', onDateField }) {
  return (
    <section aria-label={onExport ? 'Lead date filters and CSV export' : 'Lead date filters'} className="mt-6 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-sm font-bold text-stone-950">{onExport ? 'Filter & export leads' : 'Filter leads'}</h2><p className="mt-1 text-xs text-stone-500">Based on {dateField === 'followUpAt' ? 'scheduled follow-up date' : dateField === 'updatedAt' ? 'last updated date' : 'date received in CRM'} ({timezone}). Both dates are included. For one day, use the same From and To date.</p></div>
        <button className="text-xs font-bold text-stone-600 underline" onClick={onReset} type="button">Reset filters</button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold text-stone-700">Date range<select className={inputClass} onChange={(event) => onPreset(event.target.value)} value={preset}>{presets.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="text-xs font-semibold text-stone-700">From<input aria-invalid={invalidRange} aria-describedby={invalidRange ? 'lead-date-error' : undefined} className={inputClass} max={filters.to || undefined} onChange={(event) => onChange({ from: event.target.value })} type="date" value={filters.from} /></label>
        <label className="text-xs font-semibold text-stone-700">To<input aria-invalid={invalidRange} aria-describedby={invalidRange ? 'lead-date-error' : undefined} className={inputClass} min={filters.from || undefined} onChange={(event) => onChange({ to: event.target.value })} type="date" value={filters.to} /></label>
        <label className="text-xs font-semibold text-stone-700">Project<select className={inputClass} onChange={(event) => onChange({ project: event.target.value })} value={filters.project}><option value="">All projects</option>{projects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      </div>
      {onDateField && <label className="mt-3 block text-xs font-semibold text-stone-700">Filter date by<select className={inputClass} value={dateField} onChange={(event) => onDateField(event.target.value)}><option value="createdAt">Date received</option><option value="updatedAt">Last activity / update</option><option value="followUpAt">Scheduled follow-up</option></select></label>}
      {invalidRange && <p className="mt-3 text-sm text-rose-700" id="lead-date-error" role="alert">From date must be on or before To date.</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
        <p className="text-xs text-stone-600" role="status"><span className="font-bold text-stone-950">{count} lead{count === 1 ? '' : 's'}</span> in {listLabel}.{onExport && ' CSV includes exactly the leads shown below.'}</p>
        {onExport && <button className="rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-stone-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50" disabled={invalidRange || count === 0} onClick={onExport} type="button">Download CSV ({count})</button>}
      </div>
    </section>
  )
}
