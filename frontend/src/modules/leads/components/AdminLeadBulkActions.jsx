import BulkLeadStatusModal from './BulkLeadStatusModal'

export default function AdminLeadBulkActions({ selection, loading, leadCount }) {
  const count = selection.selectedLeads.length
  return <>
    <div className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4">
      <label className="flex items-center gap-2 text-sm font-semibold text-stone-700"><input type="checkbox" aria-label="Select all leads on this page" checked={selection.allSelected} ref={(element) => { if (element) element.indeterminate = selection.partiallySelected }} disabled={loading || !leadCount} onChange={(event) => selection.selectAll(event.target.checked)} />Select all on this page <span className="text-xs font-normal text-stone-500">({count} selected)</span></label>
      <div className="flex gap-3"><button className="text-sm font-bold text-stone-600 disabled:opacity-40" disabled={!count} onClick={selection.clear} type="button">Clear selection</button><button className="rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-stone-950 disabled:opacity-40" disabled={loading || !count} onClick={selection.open} type="button">Change status ({count})</button></div>
    </div>
    {selection.feedback && <div className="mb-4 space-y-2"><p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{selection.feedback.message}</p>{selection.feedback.errors && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{selection.feedback.errors}</p>}</div>}
    {selection.bulkLeads && <BulkLeadStatusModal assistantMode={false} leads={selection.bulkLeads} onClose={selection.close} onUpdated={selection.updated} />}
  </>
}
