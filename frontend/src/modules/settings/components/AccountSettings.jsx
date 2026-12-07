import { useState } from 'react'
import { updateAdminAccount } from '../../../services/authApi'

export default function AccountSettings({ user, onUserUpdated }) {
  const [username, setUsername] = useState(user?.username || '')
  const [email, setEmail] = useState(user?.email || '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.')
      return
    }
    setSaving(true)
    try {
      const result = await updateAdminAccount({ username, email, currentPassword, newPassword })
      setUsername(result.user.username)
      setEmail(result.user.email || '')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      onUserUpdated?.(result.user)
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const inputClass = 'mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3 font-normal outline-none focus:border-amber-500'
  return (
    <form className="mt-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6" onSubmit={submit}>
      <h3 className="text-lg font-bold text-stone-950">Account &amp; Login</h3>
      <p className="mt-1 text-sm text-stone-500">Change your login username, notification email or password. Confirm with your current password. Other sessions will be signed out; this session stays signed in.</p>
      <fieldset disabled={saving} className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-stone-700">Username<input autoComplete="username" className={inputClass} maxLength={40} minLength={3} onChange={(event) => setUsername(event.target.value)} pattern="[a-zA-Z0-9_.\-]{3,40}" required value={username} /><span className="mt-1 block text-xs font-normal text-stone-500">3–40 letters, numbers, dots, dashes or underscores.</span></label>
        <label className="text-sm font-semibold text-stone-700">Email<input autoComplete="email" className={inputClass} maxLength={254} onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /><span className="mt-1 block text-xs font-normal text-stone-500">New lead alerts, login alerts and password reset links go here.</span></label>
        <label className="text-sm font-semibold text-stone-700">Current password<input autoComplete="current-password" className={inputClass} onChange={(event) => setCurrentPassword(event.target.value)} required type="password" value={currentPassword} /></label>
        <label className="text-sm font-semibold text-stone-700">New password<input autoComplete="new-password" className={inputClass} minLength={8} onChange={(event) => setNewPassword(event.target.value)} type="password" value={newPassword} /><span className="mt-1 block text-xs font-normal text-stone-500">At least 8 characters. Leave blank to keep your password.</span></label>
        <label className="text-sm font-semibold text-stone-700">Confirm new password<input autoComplete="new-password" className={inputClass} onChange={(event) => setConfirmPassword(event.target.value)} required={Boolean(newPassword)} type="password" value={confirmPassword} /></label>
      </fieldset>
      {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>}
      {message && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700" role="status">{message}</p>}
      <button className="mt-5 rounded-xl bg-stone-950 px-6 py-3 text-sm font-bold text-white disabled:opacity-50" disabled={saving} type="submit">{saving ? 'Updating account...' : 'Update Account'}</button>
    </form>
  )
}
