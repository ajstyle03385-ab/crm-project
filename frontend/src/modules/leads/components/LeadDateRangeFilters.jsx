import { leadDatePreset } from '../leadExport'

export default function LeadDateRangeFilters({ from = '', to = '', timezone, label, onChange }) {
  const invalid = Boolean(from && to && from > to)
  const inputClass = 'mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm font-normal'
  return <section aria-label={`${label} filters`} className="mt-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
    <p className="text-sm font-bold text-stone-700">{label}</p>
    <p className="mt-1 text-xs text-stone-500">{timezone} · Both dates included. Use the same From and To date for one day.</p>
    <div className="mt-3 flex flex-wrap gap-2">{[['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'], ['month', 'This month']].map(([preset, title]) => <button className="rounded-lg bg-stone-100 px-3 py-2 text-xs font-bold text-stone-700" key={preset} onClick={() => onChange(leadDatePreset(preset, timezone))} type="button">{title}</button>)}<button className="px-3 py-2 text-xs font-bold text-amber-800 underline" onClick={() => onChange({ from: '', to: '' })} type="button">All dates</button></div>
    <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-xs font-bold text-stone-700">From<input className={inputClass} type="date" value={from} max={to || undefined} aria-invalid={invalid} onChange={(event) => onChange({ from: event.target.value, to })} /></label><label className="text-xs font-bold text-stone-700">To<input className={inputClass} type="date" value={to} min={from || undefined} aria-invalid={invalid} onChange={(event) => onChange({ from, to: event.target.value })} /></label></div>
    {invalid && <p className="mt-2 text-sm text-rose-700" role="alert">From date must be on or before To date.</p>}
  </section>
}
