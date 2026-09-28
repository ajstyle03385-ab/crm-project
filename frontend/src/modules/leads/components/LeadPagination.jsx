export default function LeadPagination({ pagination, onPageChange, loading }) {
  const { page, pages, total, pageSize } = pagination
  return <nav aria-label="Lead pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 p-4 text-sm text-stone-600">
    <span>{total ? `${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, total)} of ${total}` : '0 results'}</span>
    <div className="flex items-center gap-3">
      <button className="rounded-lg border border-stone-200 bg-white px-3 py-2 disabled:opacity-40" disabled={loading || page <= 1} onClick={() => onPageChange(page - 1)} type="button">Previous</button>
      <span>Page {page} of {pages}</span>
      <button className="rounded-lg border border-stone-200 bg-white px-3 py-2 disabled:opacity-40" disabled={loading || page >= pages} onClick={() => onPageChange(page + 1)} type="button">Next</button>
    </div>
  </nav>
}
