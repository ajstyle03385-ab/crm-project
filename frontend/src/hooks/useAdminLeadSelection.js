import { useEffect, useState } from 'react'
import { leadSelectionPage } from '../modules/leads/leadSelection'

export default function useAdminLeadSelection(leads, pagination, filters, onLeadUpdated, refresh) {
  const [selection, setSelection] = useState({ key: '', ids: [] })
  const [bulkLeads, setBulkLeads] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const { selectionKey, selectedIds, selectedLeads } = leadSelectionPage(leads, JSON.stringify(filters), null, selection, pagination)
  useEffect(() => { setSelection({ key: selectionKey, ids: [] }) }, [selectionKey])
  const clear = () => setSelection({ key: selectionKey, ids: [] })
  return {
    selectedIds, selectedLeads, bulkLeads, feedback,
    allSelected: leads.length > 0 && selectedLeads.length === leads.length,
    partiallySelected: selectedLeads.length > 0 && selectedLeads.length < leads.length,
    toggle: (id, checked) => setSelection({ key: selectionKey, ids: checked ? [...new Set([...selectedIds, id])] : selectedIds.filter((value) => value !== id) }),
    selectAll: (checked) => setSelection({ key: selectionKey, ids: checked ? leads.map((lead) => lead.id) : [] }),
    clear, open: () => setBulkLeads(selectedLeads), close: () => setBulkLeads(null),
    updated: (result) => {
      clear()
      setFeedback({ message: result.message, errors: result.failed.map((item) => `${item.name}: ${item.message}`).join(' ') })
      result.leads.forEach((lead) => onLeadUpdated?.(lead))
      refresh()
    },
  }
}
