import { resolveLeadPhone } from '../workflow'
import { whatsappLink } from '../leadDisplay'

// Small Call / WhatsApp buttons for list cards.
export default function LeadContactButtons({ lead }) {
  const phone = resolveLeadPhone(lead)
  if (!phone) return <span className="text-xs text-stone-500">No phone</span>
  const whatsapp = whatsappLink(phone)
  return (
    <span className="crm-contact-buttons">
      <span className="crm-phone-number">{phone}</span>
      <a aria-label={`Call ${lead.name}`} className="is-call" href={`tel:${phone}`}>Call</a>
      {whatsapp && <a aria-label={`WhatsApp ${lead.name}`} className="is-whatsapp" href={whatsapp} rel="noreferrer" target="_blank">WhatsApp</a>}
    </span>
  )
}
