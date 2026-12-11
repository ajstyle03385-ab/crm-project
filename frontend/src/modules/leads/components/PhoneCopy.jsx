import { useState } from 'react'

// Phone number as plain, selectable text with a Copy button beside it.
// Never put this inside a link or button: text there cannot be selected.
export default function PhoneCopy({ phone, className = '' }) {
  const [copied, setCopied] = useState(false)
  if (!phone) return null
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(phone)
    } catch {
      const field = document.createElement('textarea')
      field.value = phone
      document.body.appendChild(field)
      field.select()
      document.execCommand('copy')
      field.remove()
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }
  return (
    <span className={`crm-phone-copy ${className}`}>
      <span className="crm-phone-number">{phone}</span>
      <button aria-label={`Copy ${phone}`} className="crm-phone-copy-btn" onClick={copy} type="button">{copied ? '✓ Copied' : 'Copy'}</button>
    </span>
  )
}
