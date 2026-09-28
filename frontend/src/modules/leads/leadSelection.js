// Selection belongs to the visible page, so filtering or new arrivals cannot
// accidentally update hidden leads. The batch dialog keeps its own snapshot.
export function leadSelectionPage(leads, filterKey, position, selection, pagination = null) {
  const pageSize = 10
  const pages = pagination?.pages || Math.max(1, Math.ceil(leads.length / pageSize))
  const page = pagination?.page || Math.max(1, Math.min(position.key === filterKey ? position.page : 1, pages))
  const pageLeads = pagination ? leads : leads.slice((page - 1) * pageSize, page * pageSize)
  const selectionKey = `${filterKey}:${page}:${pageLeads.map((lead) => lead.id).join(',')}`
  const selectedIds = selection.key === selectionKey ? selection.ids : []
  const selectedLeads = pageLeads.filter((lead) => selectedIds.includes(lead.id))
  return { pages, page, pageLeads, selectionKey, selectedIds, selectedLeads }
}
