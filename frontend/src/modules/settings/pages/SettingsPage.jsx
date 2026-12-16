import { useEffect, useState } from 'react'
import { getSettings, saveSettings } from '../../../services/crmApi'
import { useBranding } from '../../../context/BrandingContext'
import AccountSettings from '../components/AccountSettings'

const taskOptions = ['Contact Lead', 'Call Back', 'Send Details', 'Site Visit', 'Meeting', 'Payment Follow-up', 'Documentation', 'No Task']

function SwitchField({ checked, description, label, onChange }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-5 rounded-xl border border-stone-200 bg-white p-4">
      <span><span className="block text-sm font-bold text-stone-900">{label}</span><span className="mt-1 block text-xs leading-5 text-stone-500">{description}</span></span>
      <input checked={checked} className="h-5 w-5 shrink-0 accent-amber-500" onChange={(event) => onChange(event.target.checked)} type="checkbox" />
    </label>
  )
}

// Unlock assistants for a few days: they only see a warning, then the lock returns.
// Saves straight away, apart from the main form.
function StaleLockPause({ pausedUntil, onChange }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const until = pausedUntil && new Date(pausedUntil) > new Date() ? new Date(pausedUntil) : null
  const save = async (days) => {
    setBusy(true)
    setNote('')
    try {
      const value = days ? new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString() : null
      const result = await saveSettings({ staleLockPausedUntil: value })
      onChange(result.settings?.staleLockPausedUntil ?? value)
      setNote(days ? `Unlocked for ${days} day${days === 1 ? '' : 's'}.` : 'Lock is back on.')
    } catch (requestError) {
      setNote(requestError.message)
    } finally {
      setBusy(false)
    }
  }
  const when = until && until.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  return (
    <div className="crm-lock-pause mt-5">
      <p className="text-sm font-bold text-stone-900">{until ? `🔓 Unlocked until ${when}` : 'Unlock assistants for a few days'}</p>
      <p className="mt-1 text-xs text-stone-500">While unlocked, assistants can work but see a warning: “Update your ignored leads, or your workspace will lock again on this date.”</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {[1, 3, 7].map((days) => <button className="crm-button-secondary" disabled={busy} key={days} onClick={() => save(days)} type="button">Unlock {days} day{days === 1 ? '' : 's'}</button>)}
        {until && <button className="crm-button-secondary" disabled={busy} onClick={() => save(0)} type="button">Lock again now</button>}
      </div>
      {note && <p className="mt-2 text-xs font-semibold text-stone-600" role="status">{note}</p>}
    </div>
  )
}

function SettingsPage({ onSaved, user, onUserUpdated }) {
  const { updateBranding } = useBranding()
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    getSettings().then((result) => {
      setForm(result.settings)
    }).catch((requestError) => setError(requestError.message))
  }, [])

  if (!form) return <p className="text-sm text-stone-500" role={error ? 'alert' : 'status'}>{error || 'Loading CRM settings...'}</p>

  const update = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
    setDirty(true)
    setMessage('')
  }
  const uploadLogo = (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Please select a PNG, JPG or WebP image.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Logo image must be smaller than 5 MB.')
      return
    }
    const image = new Image()
    image.onload = () => {
      const scale = Math.min(1, 512 / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
      update('companyLogo', canvas.toDataURL('image/webp', 0.86))
      setError('')
      URL.revokeObjectURL(image.src)
    }
    image.onerror = () => setError('Could not read this image. Please choose another logo.')
    image.src = URL.createObjectURL(file)
    event.target.value = ''
  }
  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const result = await saveSettings(form)
      setForm(result.settings)
      updateBranding(result.settings)
      onSaved?.(result.settings)
      setDirty(false)
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
    <form onSubmit={submit}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Administration</p><h2 className="mt-1 text-3xl font-bold text-stone-950">CRM Settings</h2><p className="mt-1 text-sm text-stone-500">Configure company information, assignment rules, alerts and sale defaults.</p></div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <button className="rounded-xl bg-stone-950 px-6 py-3 text-sm font-bold text-white disabled:opacity-50" disabled={saving || !dirty} type="submit">{saving ? 'Saving...' : dirty ? 'Save Settings' : 'Settings Saved'}</button>
          {message && <p className="max-w-sm rounded-lg bg-emerald-50 px-3 py-2 text-center text-xs font-bold text-emerald-700" role="status">✓ {message}</p>}
        </div>
      </div>
      {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}

      <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <h3 className="text-lg font-bold text-stone-950">Company Profile</h3>
        <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 sm:flex-row sm:items-center">
          <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl border border-stone-200 bg-white text-3xl font-black text-stone-400">
            {form.companyLogo ? <img alt="Company logo preview" className="h-full w-full object-contain p-2" src={form.companyLogo} /> : (form.companyName || 'C').charAt(0).toUpperCase()}
          </div>
          <div className="flex-1">
            <p className="text-sm font-bold text-stone-900">Company logo</p>
            <p className="mt-1 text-xs leading-5 text-stone-500">This logo appears in the browser tab, admin panel and assistant panel. PNG, JPG or WebP; up to 5 MB.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <label className="cursor-pointer rounded-xl bg-stone-950 px-4 py-2.5 text-xs font-bold text-white">{form.companyLogo ? 'Change logo' : 'Upload logo'}<input accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={uploadLogo} type="file" /></label>
              {form.companyLogo && <button className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-xs font-bold text-stone-700" onClick={() => update('companyLogo', '')} type="button">Remove logo</button>}
            </div>
          </div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {[['companyName', 'Company name', 'NGC'], ['companyPhone', 'Phone', '0300 0000000'], ['companyEmail', 'Email', 'info@company.com'], ['companyAddress', 'Office address', 'Office address']].map(([field, label, placeholder]) => <label className="text-sm font-semibold text-stone-700" key={field}>{label}<input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-500" onChange={(event) => update(field, event.target.value)} placeholder={placeholder} value={form[field] || ''} /></label>)}
          <label className="text-sm font-semibold text-stone-700">Currency<select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3 outline-none" onChange={(event) => update('currency', event.target.value)} value={form.currency}><option>PKR</option></select></label>
          <label className="text-sm font-semibold text-stone-700">Timezone<select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3 outline-none" onChange={(event) => update('timezone', event.target.value)} value={form.timezone}><option value="Asia/Karachi">Asia/Karachi</option></select></label>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <h3 className="text-lg font-bold text-stone-950">Lead Assignment</h3>
        <div className="mt-5 space-y-3">
          <SwitchField checked={form.autoAssignment} description="Assign new leads one by one in rotation across eligible assistants. New assistants join the rotation without catch-up leads. Project teams and open-lead limits still apply." label="Automatic lead assignment" onChange={(value) => update('autoAssignment', value)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-stone-700">Maximum open leads per assistant<input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-500" min="0" onChange={(event) => update('maxOpenLeadsPerAssistant', Number(event.target.value))} type="number" value={form.maxOpenLeadsPerAssistant} /><span className="mt-1 block text-xs font-normal text-stone-400">Use 0 for no limit.</span></label>
            <label className="text-sm font-semibold text-stone-700">Default task for new leads<select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3 outline-none" onChange={(event) => update('defaultTask', event.target.value)} value={form.defaultTask}>{taskOptions.map((task) => <option key={task}>{task}</option>)}</select></label>
          </div>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <h3 className="text-lg font-bold text-stone-950">Notifications &amp; Follow-ups</h3>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <SwitchField checked={form.notifyNewLead} description="Send an instant email alert to the assigned assistant when a new lead arrives." label="Assistant new lead alerts" onChange={(value) => update('notifyNewLead', value)} />
          <SwitchField checked={form.notifyAdminNewLead !== false} description="Send an email alert to the CRM Admin whenever a new lead arrives." label="Admin new lead alerts" onChange={(value) => update('notifyAdminNewLead', value)} />
          <SwitchField checked={form.notifyFollowUpDue} description="Email the assigned assistant within 5 minutes before a follow-up, while the service is running." label="Follow-up due alerts" onChange={(value) => update('notifyFollowUpDue', value)} />
          <SwitchField checked={form.notifyOverdue} description="Highlight missed follow-ups and send one email after they are an hour overdue." label="Overdue alerts" onChange={(value) => update('notifyOverdue', value)} />
          <SwitchField checked={form.notifySaleClosed} description="Notify admin when an assistant closes a sale." label="Sale closed alerts" onChange={(value) => update('notifySaleClosed', value)} />
          <label className="text-sm font-semibold text-stone-700 sm:col-span-2">Follow-up reminder hours<input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-500" max="168" min="1" onChange={(event) => update('followUpReminderHours', Number(event.target.value))} type="number" value={form.followUpReminderHours} /></label>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <h3 className="text-lg font-bold text-stone-950">Lead Discipline</h3>
        <p className="mt-1 text-sm text-stone-500">Stop assistants from ignoring leads. Applies to assistant accounts only.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <SwitchField checked={form.staleLockEnabled !== false} description="When an assistant has open leads with no work for the set number of days (and no future follow-up), their workspace stays locked until those leads are updated." label="Lock workspace for ignored leads" onChange={(value) => update('staleLockEnabled', value)} />
          <label className="text-sm font-semibold text-stone-700">Lock after this many days without an update<input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-500" max="60" min="1" onChange={(event) => update('staleLockDays', Number(event.target.value))} type="number" value={form.staleLockDays ?? 7} /><span className="mt-1 block text-xs font-normal text-stone-400">Default 7. Always on for assistants: notes need 15+ letters, Lost needs a real reason (20+ letters), and follow-ups can be at most 30 days ahead.</span></label>
        </div>
        <StaleLockPause pausedUntil={form.staleLockPausedUntil} onChange={(value) => setForm((current) => ({ ...current, staleLockPausedUntil: value }))} />
      </section>

      <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <h3 className="text-lg font-bold text-stone-950">Sale Defaults</h3>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold text-stone-700">Default commission percentage<div className="relative mt-2"><input className="w-full rounded-xl border border-stone-200 px-4 py-3 pr-10 font-normal outline-none focus:border-amber-500" max="100" min="0" onChange={(event) => update('defaultCommissionPercent', Number(event.target.value))} step="0.01" type="number" value={form.defaultCommissionPercent} /><span className="absolute right-4 top-1/2 -translate-y-1/2 font-bold text-stone-500">%</span></div></label>
          <SwitchField checked={form.requirePaymentStatus} description="Require Pending, Partial or Paid when closing a sale." label="Require payment status" onChange={(value) => update('requirePaymentStatus', value)} />
        </div>
      </section>

      <button className="mt-6 w-full rounded-xl bg-amber-400 px-6 py-4 text-sm font-bold text-stone-950 disabled:opacity-50" disabled={saving} type="submit">{saving ? 'Saving settings...' : 'Save All Settings'}</button>
    </form>
    <AccountSettings user={user} onUserUpdated={onUserUpdated} />
    </div>
  )
}

export default SettingsPage
