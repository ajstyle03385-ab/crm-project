function LeadTableRow({ lead, onOpen }) {
  return (
    <tr
      className="cursor-pointer transition hover:bg-amber-50/60 focus-within:bg-amber-50/60"
      onClick={() => onOpen(lead)}
    >
      <td className="px-6 py-4">
        <button className="text-left" onClick={() => onOpen(lead)} type="button">
          <span className="block font-bold text-stone-900">{lead.name}</span>
          <span className="block text-xs text-stone-400">{lead.source || 'CRM Form'}</span>
        </button>
      </td>
      <td className="px-4 py-4 text-stone-600">{lead.email || 'No email'}</td>
      <td className="px-4 py-4 font-medium text-stone-700">{lead.projectName}</td>
      <td className="px-4 py-4 text-stone-600"><span className="block">{lead.phone}</span>{lead.lastContactMethod === 'WhatsApp' && <span className="mt-1 inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-bold text-emerald-700">WhatsApp connected</span>}</td>
      <td className="px-4 py-4 text-stone-600">{lead.budget || 'Not specified'}</td>
      <td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${lead.status === 'Sale Closed' ? 'bg-emerald-600 text-white' : lead.status === 'Lost' || lead.status === 'Closed' ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-800'}`}>{lead.status}</span></td>
      <td className="px-4 py-4"><span className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${lead.task === 'No Task' ? 'bg-stone-100 text-stone-500' : 'bg-blue-50 text-blue-700'}`}>{lead.task || 'Contact Lead'}</span></td>
      <td className="px-4 py-4 text-xs text-stone-400">{new Date(lead.createdAt).toLocaleString()}</td>
      <td className="px-4 py-4 text-right">
        <button
          className="rounded-lg border border-stone-200 px-3 py-2 text-xs font-bold text-stone-700 transition hover:border-amber-400 hover:bg-amber-50"
          onClick={(event) => {
            event.stopPropagation()
            onOpen(lead)
          }}
          type="button"
        >
          Open
        </button>
      </td>
    </tr>
  )
}

export default LeadTableRow
