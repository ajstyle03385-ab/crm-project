import { resolveLeadPhone } from '../workflow'
import { whatsappLink } from '../leadDisplay'
import PhoneCopy from './PhoneCopy'

// Small Call / WhatsApp buttons for list cards.
export default function LeadContactButtons({ lead }) {
  const phone = resolveLeadPhone(lead)
  if (!phone) return <span className="text-xs text-stone-500">No phone</span>
  const whatsapp = whatsappLink(phone)
  return (
    <span className="crm-contact-buttons">
      <PhoneCopy phone={phone} />
      <a aria-label={`Call ${lead.name}`} className="is-call" href={`tel:${phone}`}>Call</a>
      {whatsapp && <a aria-label={`WhatsApp ${lead.name}`} className="is-whatsapp" href={whatsapp} rel="noreferrer" target="_blank">WhatsApp</a>}
    </span>
  )
}
