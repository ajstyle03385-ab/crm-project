import { resolveLeadPhone } from '../workflow'
import { leadInitials, statusTone } from '../leadDisplay'
import WeakLeadBadge from './WeakLeadBadge'

function LeadTableRow({ lead, onOpen, selected = false, onSelect }) {
  const phone = resolveLeadPhone(lead)
  return (
    <tr
      className="cursor-pointer transition hover:bg-amber-50/60 focus-within:bg-amber-50/60"
      onClick={() => onOpen(lead)}
    >
      {onSelect && <td className="px-4 py-4" onClick={(event) => event.stopPropagation()}><input aria-label={`Select ${lead.name}`} type="checkbox" checked={selected} onChange={(event) => onSelect(lead.id, event.target.checked)} /></td>}
      <td className="px-6 py-4">
        <button className="flex items-center gap-3 text-left" onClick={() => onOpen(lead)} type="button">
          <span aria-hidden="true" className={`crm-avatar crm-avatar--${statusTone(lead.status)}`}>{leadInitials(lead.name)}</span>
          <span className="min-w-0">
            <span className="block font-bold text-stone-900">{lead.name} <WeakLeadBadge reasons={lead.weakReasons} /></span>
            <span className="block text-xs text-stone-400">{lead.source || 'CRM Form'}</span>
          </span>
        </button>
      </td>
      <td className="px-4 py-4 text-stone-600">{lead.email || 'No email'}</td>
      <td className="px-4 py-4 font-medium text-stone-700">{lead.projectName}</td>
      <td className="px-4 py-4 text-stone-600">
        {phone ? phone : (
          <span className="text-xs font-semibold text-amber-800">
            No phone
            {lead.source === 'Meta Lead Ads' && <span className="block text-[10px] font-normal text-stone-400">Not in Meta form</span>}
          </span>
        )}
      </td>
      <td className="px-4 py-4 text-stone-600">{lead.budget || 'Not specified'}</td>
      <td className="px-4 py-4"><span className={`crm-status crm-status--${statusTone(lead.status)}`}>{lead.status}</span></td>
      <td className="px-4 py-4"><span className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${lead.task === 'No Task' ? 'bg-stone-100 text-stone-500' : 'bg-blue-50 text-blue-700'}`}>{lead.task || 'Contact Lead'}</span></td>
      <td className="px-4 py-4 text-xs text-stone-400"><span className="block">CRM: {new Date(lead.createdAt).toLocaleString()}</span>{lead.metaCreatedAt && <span className="mt-1 block text-[10px] text-blue-500">Meta: {new Date(lead.metaCreatedAt).toLocaleString()}</span>}</td>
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
