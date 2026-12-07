// Page buttons to show: always first and last, a window around the current page,
// and '…' where pages are skipped. e.g. pageNumbers(11, 20) -> [1,'…',9,10,11,12,13,'…',20]
export function pageNumbers(page, pages, around = 2) {
  const total = Math.max(1, pages || 1)
  const current = Math.min(Math.max(1, page || 1), total)
  const start = Math.max(2, current - around)
  const end = Math.min(total - 1, current + around)
  const items = [1]
  if (start > 2) items.push(start === 3 ? 2 : '…')
  for (let n = start; n <= end; n += 1) items.push(n)
  if (end < total - 1) items.push(end === total - 2 ? total - 1 : '…')
  if (total > 1) items.push(total)
  return items
}

export function clampPage(value, pages) {
  const n = Number.parseInt(value, 10)
  if (!Number.isFinite(n)) return null
  return Math.min(Math.max(1, n), Math.max(1, pages || 1))
}
