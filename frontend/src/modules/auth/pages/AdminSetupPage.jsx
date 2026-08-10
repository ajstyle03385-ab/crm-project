import { useState } from 'react'
import { completeAdminSetup } from '../../../services/authApi'
import { useBranding } from '../../../context/BrandingContext'

function AdminSetupPage({ admin, onComplete, onLogout }) {
  const { updateBranding } = useBranding()
  const [form, setForm] = useState({ companyName: '', name: admin?.name || '', username: admin?.username || '', email: admin?.email || '', phone: admin?.phone || '', currentPassword: '', newPassword: '', confirmPassword: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [completed, setCompleted] = useState(null)
  const update = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
    setFieldErrors((current) => ({ ...current, [field]: '' }))
  }

  const validate = () => {
    const next = {}
    for (const field of ['companyName', 'name', 'username', 'email', 'phone', 'currentPassword', 'newPassword', 'confirmPassword']) {
      if (!form[field].trim()) next[field] = 'This field is required'
    }
    if (form.username && !/^[a-zA-Z0-9_.-]{3,40}$/.test(form.username)) next.username = 'Use 3–40 letters, numbers, dots, dashes or underscores'
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email)) next.email = 'Enter a valid email address'
    if (form.phone && !/^[+0-9()\-\s]{7,20}$/.test(form.phone)) next.phone = 'Enter a valid phone number'
    if (form.newPassword && form.newPassword.length < 8) next.newPassword = 'Password must contain at least 8 characters'
    if (form.confirmPassword && form.newPassword !== form.confirmPassword) next.confirmPassword = 'Passwords do not match'
    return next
  }

  const fieldForServerError = (message) => {
    const normalized = message.toLowerCase()
    if (normalized.includes('username')) return 'username'
    if (normalized.includes('email')) return 'email'
    if (normalized.includes('phone')) return 'phone'
    if (normalized.includes('current default password')) return 'currentPassword'
    if (normalized.includes('new password') || normalized.includes('8 characters')) return 'newPassword'
    return ''
  }

  const submit = async (event) => {
    event.preventDefault(); setError('')
    const validationErrors = validate()
    setFieldErrors(validationErrors)
    if (Object.keys(validationErrors).length) return
    setSaving(true)
    try {
      const result = await completeAdminSetup(form)
      updateBranding(result.settings)
      setCompleted(result)
    } catch (requestError) {
      const field = fieldForServerError(requestError.message)
      if (field) setFieldErrors((current) => ({ ...current, [field]: requestError.message }))
      else setError(requestError.message)
    } finally { setSaving(false) }
  }

  if (completed) return <main className="grid min-h-screen place-items-center bg-[#11110f] p-5"><section className="w-full max-w-xl rounded-3xl bg-white p-8 text-center shadow-2xl"><div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-3xl text-emerald-700">✓</div><h1 className="mt-5 text-3xl font-bold text-stone-950">{completed.settings.companyName} is ready</h1><p className="mt-3 text-sm leading-6 text-stone-500">Your company branding and administrator account are saved. Now review assignment rules, notifications, follow-ups and sale defaults in CRM Settings.</p><button className="mt-7 w-full rounded-xl bg-amber-400 px-5 py-4 text-sm font-bold text-stone-950" onClick={() => onComplete(completed.user)} type="button">Continue to CRM Settings →</button></section></main>

  return <main className="min-h-screen bg-[#11110f] p-4 sm:p-8"><form className="mx-auto max-w-3xl rounded-3xl bg-[#faf9f5] p-6 shadow-2xl sm:p-10" noValidate onSubmit={submit}><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">One-time account setup</p><h1 className="mt-2 text-3xl font-bold text-stone-950">Set up your company CRM</h1><p className="mt-2 text-sm text-stone-500">These details replace the default account and company branding everywhere.</p></div><button className="text-xs font-bold text-stone-500" onClick={onLogout} type="button">Logout</button></div>{error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm font-semibold text-rose-700">{error}</p>}<div className="mt-7 grid gap-4 sm:grid-cols-2">
    {[['companyName','Company name','Your company name','text'],['name','Admin full name','Account owner','text'],['username','New admin username','admin','text'],['email','Admin email','admin@company.com','email'],['phone','Admin phone','0300 0000000','tel'],['currentPassword','Current default password','Enter deployment password','password'],['newPassword','New password','Minimum 8 characters','password'],['confirmPassword','Confirm new password','Repeat new password','password']].map(([field,label,placeholder,type]) => <label className={`text-sm font-semibold text-stone-700 ${field === 'companyName' ? 'sm:col-span-2' : ''}`} key={field}>{label}<input aria-describedby={fieldErrors[field] ? `${field}-error` : undefined} aria-invalid={Boolean(fieldErrors[field])} autoComplete={field === 'currentPassword' ? 'current-password' : field === 'newPassword' || field === 'confirmPassword' ? 'new-password' : undefined} className={`mt-2 w-full rounded-xl border bg-white px-4 py-3.5 font-normal outline-none ${fieldErrors[field] ? 'border-rose-400 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10' : 'border-stone-200 focus:border-amber-500'}`} onChange={(event) => update(field,event.target.value)} placeholder={placeholder} type={type} value={form[field]} />{fieldErrors[field] && <span className="mt-1.5 block text-xs font-semibold text-rose-600" id={`${field}-error`}>{fieldErrors[field]}</span>}</label>)}
  </div><p className="mt-5 rounded-xl bg-amber-50 p-4 text-xs leading-5 text-amber-900">After completion, the default username/password will stop working. Your company name will automatically appear on login, dashboard, public forms and reports.</p><button className="mt-5 w-full rounded-xl bg-stone-950 px-5 py-4 text-sm font-bold text-white disabled:opacity-50" disabled={saving} type="submit">{saving ? 'Saving account...' : 'Complete One-Time Setup'}</button></form></main>
}

export default AdminSetupPage
