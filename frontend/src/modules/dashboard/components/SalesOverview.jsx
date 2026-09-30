import './sales-overview.css'

export default function SalesOverview({ months, timeframe, onTimeframeChange }) {
  const total = months.reduce((sum, month) => sum + month.count, 0)
  const closed = months.reduce((sum, month) => sum + month.closed, 0)
  const maximum = Math.max(...months.map((month) => month.count), 1)
  const step = Math.max(1, Math.ceil(maximum / 4))
  const ceiling = step * 4
  return <article className="sales-overview rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="sales-overview-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id="sales-overview-title" className="text-lg font-bold text-stone-900">Sales overview</h2><p className="mt-1 text-xs leading-5 text-stone-500">Monthly leads received and their sales progress</p></div>
      <select aria-label="Sales overview period" value={timeframe} onChange={(event) => onTimeframeChange(event.target.value)} className="min-h-11 rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm font-semibold text-stone-800">
        <option value="6months">Last 6 months</option><option value="year">This year</option>
      </select>
    </div>
    <dl className="my-6 grid grid-cols-3 gap-3 border-b border-stone-200 pb-5">
      {[['Leads received', total.toLocaleString()], ['Sales closed', closed.toLocaleString()], ['Close rate', `${total ? Math.round(closed / total * 100) : 0}%`]].map(([label, value]) => <div key={label}><dt className="text-xs leading-5 text-stone-500">{label}</dt><dd className="mt-1 text-xl font-bold tabular-nums text-stone-950 sm:text-2xl">{value}</dd></div>)}
    </dl>
    <div className="sales-overview-scroll" tabIndex={timeframe === 'year' ? 0 : undefined} aria-label="Monthly lead chart">
      <div className={`sales-overview-plot ${timeframe === 'year' ? 'sales-overview-year' : ''}`}>
        <div className="sales-overview-grid" aria-hidden="true">{[4, 3, 2, 1, 0].map((tick) => <div key={tick}><span>{(step * tick).toLocaleString()}</span><i /></div>)}</div>
        <div className="sales-overview-bars">
          {months.map((month) => <div className="sales-overview-column" key={month.fullLabel}>
            <div className="sales-overview-track">
              <div className={`sales-overview-bar ${month.isCurrentMonth ? 'is-current' : ''}`} style={{ height: `${month.count / ceiling * 100}%` }}>
                <span className="sales-overview-value">{month.count.toLocaleString()}</span>
              </div>
            </div>
            <span className={`sales-overview-month ${month.isCurrentMonth ? 'is-current' : ''}`}>{month.label}</span>
          </div>)}
        </div>
      </div>
    </div>
    <p className="mt-4 text-xs leading-5 text-stone-500">{total ? 'Bars show received leads. Sales closed counts those leads currently marked Sale Closed.' : 'No leads received in this period. New leads will appear here automatically.'}</p>
    <details className="mt-3 text-xs text-stone-600"><summary className="cursor-pointer py-2 font-semibold">View monthly breakdown</summary><div className="overflow-x-auto"><table className="mt-2 w-full text-left"><caption className="sr-only">Monthly leads and sales breakdown</caption><thead><tr>{['Month', 'Received', 'Closed', 'Close rate'].map((label) => <th className="px-2 py-3" scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{months.map((month) => <tr className="border-t border-stone-200" key={month.fullLabel}><th className="px-2 py-3 font-medium" scope="row">{month.fullLabel}</th><td className="px-2 py-3">{month.count}</td><td className="px-2 py-3">{month.closed}</td><td className="px-2 py-3">{month.rate}%</td></tr>)}</tbody></table></div></details>
  </article>
}
