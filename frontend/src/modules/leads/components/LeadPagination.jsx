import { useState } from 'react'
import { clampPage, pageNumbers } from '../pageNumbers'

const buttonBase = 'min-w-9 rounded-lg border px-3 py-2 disabled:opacity-40'
const idle = `${buttonBase} border-stone-200 bg-white text-stone-700 hover:bg-stone-50`
const active = `${buttonBase} border-stone-900 bg-stone-900 font-bold text-white`

export default function LeadPagination({ pagination, onPageChange, loading }) {
  const { page, pages, total, pageSize } = pagination
  const [jump, setJump] = useState('')
  const go = (target) => {
    if (loading || !target || target === page) return
    onPageChange(target)
  }
  const submitJump = (event) => {
    event.preventDefault()
    go(clampPage(jump, pages))
    setJump('')
  }

  return <nav aria-label="Lead pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 p-4 text-sm text-stone-600">
    <span>{total ? `${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, total)} of ${total}` : '0 results'}</span>
    <div className="flex flex-wrap items-center gap-2">
      <button className={idle} disabled={loading || page <= 1} onClick={() => go(page - 1)} type="button">Previous</button>
      {pageNumbers(page, pages).map((item, index) => item === '…'
        ? <span aria-hidden="true" className="px-1 text-stone-400" key={`gap-${index}`}>…</span>
        : <button aria-current={item === page ? 'page' : undefined} aria-label={`Page ${item}`} className={item === page ? active : idle} disabled={loading && item !== page} key={item} onClick={() => go(item)} type="button">{item}</button>)}
      <button className={idle} disabled={loading || page >= pages} onClick={() => go(page + 1)} type="button">Next</button>
      {pages > 1 && <form className="flex items-center gap-2" onSubmit={submitJump}>
        <label className="whitespace-nowrap" htmlFor="lead-page-jump">Go to</label>
        <input className="w-16 rounded-lg border border-stone-200 bg-white px-2 py-2 text-stone-900" id="lead-page-jump" inputMode="numeric" max={pages} min={1} onChange={(event) => setJump(event.target.value)} placeholder={String(page)} type="number" value={jump} />
        <button className={idle} disabled={loading || !jump} type="submit">Go</button>
      </form>}
    </div>
  </nav>
}
