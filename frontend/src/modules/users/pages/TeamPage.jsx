import { leadQueueLabel, resolveLeadPhone } from '../../leads/workflow'
import { timeAgo } from '../../leads/leadDisplay'
import { useEffect, useState } from 'react'
import { createAssistant, deleteAssistant, getAssistants, getAssistantPerformance, refreshOldAppVersions, updateAssistant, unassignAssistantLeads } from '../../../services/crmApi'

const emptyForm = { name: '', username: '', email: '', phone: '', password: '' }

function AssistantPasswordInput({ className, ...props }) {
  const [visible, setVisible] = useState(false)
  return (
    <span className="relative mt-2 block">
      <input {...props} autoComplete="new-password" className={`${className} pr-20`} type={visible ? 'text' : 'password'} />
      <button aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} className="absolute inset-y-0 right-1 my-1 rounded-lg px-3 text-xs font-bold normal-case tracking-normal text-amber-800 hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-amber-500" onClick={() => setVisible((current) => !current)} type="button">{visible ? 'Hide' : 'Show'}</button>
    </span>
  )
}

function activityDetails(user) {
  if (!user.isActive) return { label: 'Disabled', tone: 'bg-rose-100 text-rose-700' }
  if (user.lastActivityAt === undefined) return { label: 'Loading activity...', tone: 'bg-stone-100 text-stone-600' }
  if (!user.lastActivityAt) return { label: 'No activity yet', tone: 'bg-stone-100 text-stone-600' }
  const hoursAgo = (Date.now() - new Date(user.lastActivityAt).getTime()) / 36e5
  if (hoursAgo <= 24) return { label: 'Active today', tone: 'bg-emerald-100 text-emerald-700' }
  if (hoursAgo <= 168) return { label: 'Active this week', tone: 'bg-blue-100 text-blue-700' }
  return { label: 'Inactive recently', tone: 'bg-amber-100 text-amber-800' }
}

// Is this assistant running the newest app build?
function versionDetails(user, latest) {
  if (!user.appSeenAt) return { label: 'Not seen since tracking began', tone: 'text-stone-500', state: 'unknown' }
  const seen = `seen ${timeAgo(user.appSeenAt)}`
  if (user.appVersion === 'dev') return { label: `Test build · ${seen}`, tone: 'text-stone-500', state: 'unknown' }
  if (latest && user.appVersion === latest) return { label: `✓ Latest · ${seen}`, tone: 'text-emerald-700', state: 'latest' }
  return { label: `⚠ Old version · ${seen}`, tone: 'text-rose-700', state: 'old' }
}

function formatActivityTime(value) {
  return value ? new Date(value).toLocaleString() : 'Never'
}

function TeamPage() {
  const [users, setUsers] = useState([])
  const [latestVersion, setLatestVersion] = useState('')
  const [refreshState, setRefreshState] = useState({ sending: false, text: '' })
  const sendRefresh = async () => {
    setRefreshState({ sending: true, text: '' })
    try {
      const result = await refreshOldAppVersions()
      const parts = [result.reached.length ? `Refresh sent to ${result.reached.join(', ')}.` : '', result.unreachable.length ? `No notification device for ${result.unreachable.join(', ')} — ask them to press Ctrl + Shift + R once.` : '']
      setRefreshState({ sending: false, text: result.targeted ? parts.filter(Boolean).join(' ') : 'Everyone is already on the latest version.' })
    } catch (requestError) {
      setRefreshState({ sending: false, text: requestError.message })
    }
  }
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [editingPasswordId, setEditingPasswordId] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [editingProfileUser, setEditingProfileUser] = useState(null)
  const [editProfileForm, setEditProfileForm] = useState({ name: '', username: '', email: '', phone: '' })
  const [savedPasswords, setSavedPasswords] = useState({})
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [performanceUser, setPerformanceUser] = useState(null)

  useEffect(() => {
    let active = true
    // Show accounts immediately; historical activity must not block the team cards.
    getAssistants().then((result) => {
      if (active) { setUsers(result.users); setLatestVersion(result.currentAppVersion || ''); setLoading(false) }
      return getAssistants({ activity: true })
    }).then((result) => { if (active) setUsers((current) => current.map((user) => {
      const activity = result.users.find((item) => item.id === user.id)
      return activity ? { ...user, lastLoginAt: activity.lastLoginAt, lastLeadActivityAt: activity.lastLeadActivityAt, lastActivityAt: activity.lastActivityAt, updatesLast7Days: activity.updatesLast7Days } : user
    })) }).catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const result = await createAssistant(form)
      setUsers((current) => [result.user, ...current])
      setSavedPasswords((current) => ({ ...current, [result.user.id]: form.password }))
      setMessage('Assistant created. Login details are shown on their card below.')
      setForm(emptyForm)
      setShowForm(false)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const startEditProfile = (user) => {
    setEditingProfileUser(user)
    setEditProfileForm({
      name: user.name || '',
      username: user.username || '',
      email: user.email || '',
      phone: user.phone || '',
    })
    setError('')
  }

  const saveProfile = async (event) => {
    event.preventDefault()
    if (!editingProfileUser) return
    setSaving(true)
    setError('')
    try {
      const result = await updateAssistant(editingProfileUser.id, {
        name: editProfileForm.name,
        username: editProfileForm.username,
        email: editProfileForm.email,
        phone: editProfileForm.phone,
      })
      setUsers((current) => current.map((item) => item.id === editingProfileUser.id ? { ...item, ...result.user } : item))
      setEditingProfileUser(null)
      setMessage('Assistant profile and login username updated.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (user) => {
    try {
      const result = await updateAssistant(user.id, { isActive: !user.isActive })
      setUsers((current) => current.map((item) => item.id === user.id ? { ...item, ...result.user } : item))
      setMessage(`${user.name} ${result.user.isActive ? 'activated' : 'disabled'}. Project team membership is preserved.`)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const savePassword = async (user) => {
    if (newPassword.length < 8) {
      setError('New password must contain at least 8 characters')
      return
    }
    setSaving(true)
    setError('')
    try {
      await updateAssistant(user.id, { password: newPassword })
      setSavedPasswords((current) => ({ ...current, [user.id]: newPassword }))
      setMessage(`Password updated for ${user.name}. You can reveal it on their card below.`)
      setEditingPasswordId('')
      setNewPassword('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const removeUser = async (user) => {
    const confirmed = window.confirm(`Delete ${user.name}? Their assigned leads will become unassigned.`)
    if (!confirmed) return
    setError('')
    try {
      await deleteAssistant(user.id)
      setUsers((current) => current.filter((item) => item.id !== user.id))
      setSavedPasswords((current) => { const next = { ...current }; delete next[user.id]; return next })
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  return (
    <section>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-stone-950">Assistants</h2>
          <p className="mt-1 text-sm text-stone-500">Create secure assistant accounts, configure notification emails, and manage access.</p>
        </div>
        <button className="rounded-xl bg-stone-950 px-5 py-3 text-sm font-bold text-white transition hover:bg-stone-800" onClick={() => setShowForm((current) => !current)} type="button">
          {showForm ? 'Close' : '+ Add Assistant'}
        </button>
      </div>
      {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
      {message && <p className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700" role="status">{message}</p>}

      {showForm && (
        <form className="mt-6 grid gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-3" onSubmit={submit}>
          <label className="text-sm font-semibold text-stone-700">
            Full name *
            <input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Ali Khan" required value={form.name} />
          </label>
          <label className="text-sm font-semibold text-stone-700">
            Username *
            <input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))} placeholder="e.g. alikhan" required value={form.username} />
          </label>
          <label className="text-sm font-semibold text-stone-700">
            Email address (for lead alerts)
            <input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} placeholder="assistant@example.com" type="email" value={form.email} />
          </label>
          <label className="text-sm font-semibold text-stone-700">
            Phone number
            <input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} placeholder="0300 1234567" type="tel" value={form.phone} />
          </label>
          <label className="text-sm font-semibold text-stone-700 sm:col-span-2 lg:col-span-2">
            Temporary password *
            <AssistantPasswordInput className="w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" minLength="8" onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} placeholder="Minimum 8 characters" required value={form.password} />
          </label>
          <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-3">
            <button className="rounded-xl bg-amber-400 px-6 py-3.5 text-sm font-bold text-stone-950 transition hover:bg-amber-300 disabled:opacity-50" disabled={saving} type="submit">
              {saving ? 'Creating...' : 'Create Assistant Account'}
            </button>
            <p className="text-xs text-stone-500">New leads assigned to this assistant will automatically trigger email alerts if an email is provided.</p>
          </div>
        </form>
      )}

      {/* Edit Profile Modal */}
      {editingProfileUser && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/60 p-4 backdrop-blur-sm" onMouseDown={() => setEditingProfileUser(null)}>
          <form className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onMouseDown={(e) => e.stopPropagation()} onSubmit={saveProfile}>
            <div className="flex items-center justify-between border-b border-stone-100 pb-4">
              <div>
                <h3 className="text-lg font-bold text-stone-950">Edit Assistant Profile</h3>
                <p className="text-xs text-stone-500">@{editingProfileUser.username}</p>
              </div>
              <button className="grid h-8 w-8 place-items-center rounded-lg bg-stone-100 text-stone-500 hover:bg-stone-200" onClick={() => setEditingProfileUser(null)} type="button">×</button>
            </div>
            <div className="mt-4 space-y-4">
              <label className="block text-sm font-semibold text-stone-700">
                Full name
                <input className="mt-1.5 w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm outline-none focus:border-amber-500" onChange={(e) => setEditProfileForm((cur) => ({ ...cur, name: e.target.value }))} required value={editProfileForm.name} />
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                Login username
                <input autoComplete="off" className="mt-1.5 w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm outline-none focus:border-amber-500" maxLength={40} minLength={3} onChange={(e) => setEditProfileForm((cur) => ({ ...cur, username: e.target.value }))} required value={editProfileForm.username} />
                <span className="mt-1 block text-xs text-stone-500">Use this username for assistant login. 3-40 letters, numbers, dots, dashes or underscores.</span>
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                Notification email
                <input className="mt-1.5 w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm outline-none focus:border-amber-500" onChange={(e) => setEditProfileForm((cur) => ({ ...cur, email: e.target.value }))} placeholder="assistant@example.com" type="email" value={editProfileForm.email} />
                <span className="mt-1 block text-xs text-stone-400">All incoming lead alerts for this assistant are delivered here.</span>
              </label>
              <label className="block text-sm font-semibold text-stone-700">
                Phone number
                <input className="mt-1.5 w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm outline-none focus:border-amber-500" onChange={(e) => setEditProfileForm((cur) => ({ ...cur, phone: e.target.value }))} placeholder="0300 1234567" type="tel" value={editProfileForm.phone} />
              </label>
            </div>
            {error && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>}
            <div className="mt-6 flex items-center justify-end gap-3 border-t border-stone-100 pt-4">
              <button className="rounded-xl px-4 py-2.5 text-sm font-bold text-stone-500 hover:bg-stone-100" onClick={() => setEditingProfileUser(null)} type="button">Cancel</button>
              <button className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-stone-950 transition hover:bg-amber-300 disabled:opacity-50" disabled={saving} type="submit">
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {(() => {
        const active = users.filter((user) => user.isActive)
        const states = active.map((user) => ({ user, ...versionDetails(user, latestVersion) }))
        const old = states.filter((item) => item.state === 'old')
        const latest = states.filter((item) => item.state === 'latest').length
        const unknown = states.filter((item) => item.state === 'unknown')
        if (!active.length) return null
        return (
          <div className={`mt-6 rounded-2xl border p-4 text-sm ${old.length ? 'border-rose-200 bg-rose-50' : 'border-emerald-200 bg-emerald-50'}`} role="status">
            <p className={`font-bold ${old.length ? 'text-rose-800' : 'text-emerald-800'}`}>App version: {latest} of {active.length} active assistant{active.length === 1 ? '' : 's'} on the latest version</p>
            {old.length > 0 && <p className="mt-1 text-rose-700">Old version: <b>{old.map((item) => item.user.name).join(', ')}</b>. Their app reloads by itself when idle; if it does not, ask them to press Ctrl + Shift + R (Mac: Cmd + Shift + R).</p>}
            {unknown.length > 0 && <p className="mt-1 text-stone-600">Not seen yet: {unknown.map((item) => item.user.name).join(', ')} (shows after they next open the CRM).</p>}
            {(old.length > 0 || unknown.length > 0) && <div className="mt-3 flex flex-wrap items-center gap-3">
              <button className="rounded-xl bg-stone-950 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50" disabled={refreshState.sending} onClick={sendRefresh} type="button">{refreshState.sending ? 'Sending…' : '🔄 Send refresh to old versions'}</button>
              <span className="text-xs text-stone-600">Sends a "CRM updated — tap to refresh" notification. Their open CRM usually reloads by itself when it arrives; tapping it always loads the new version.</span>
            </div>}
            {refreshState.text && <p className="mt-2 text-sm font-semibold text-stone-800" role="status">{refreshState.text}</p>}
          </div>
        )
      })()}

      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {users.map((user) => {
          const activity = activityDetails(user)
          return (
            <article className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm" key={user.id}>
              <div className="flex items-start justify-between">
                <div className="grid h-11 w-11 place-items-center rounded-full bg-stone-950 text-xs font-bold text-amber-300">
                  {user.name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase()}
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${activity.tone}`}>{activity.label}</span>
              </div>
              
              <div className="mt-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Full name</p>
                <h3 className="mt-1 break-words font-bold text-stone-950">{user.name}</h3>
                <div className="mt-3 rounded-xl border border-amber-100 bg-amber-50/50 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Login username</p>
                  <p className="mt-1 break-all font-mono text-sm font-bold text-stone-900">{user.username}</p>
                  <SavedAssistantPassword key={savedPasswords[user.id] ? `${user.id}-available` : user.id} password={savedPasswords[user.id]} onClear={() => setSavedPasswords((current) => { const next = { ...current }; delete next[user.id]; return next })} />
                </div>
                
                <div className="mt-2 space-y-1">
                  {user.email ? (
                    <div className="flex items-center gap-1.5 text-xs text-stone-700">
                      <span className="text-stone-400">✉️</span>
                      <span className="truncate font-medium text-stone-800">{user.email}</span>
                      <span className="ml-auto shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">Alerts ON</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-xs text-amber-700">
                      <span>⚠️</span>
                      <span className="text-[11px] font-medium">No email (Lead alerts off)</span>
                      <button className="ml-auto text-[11px] font-bold text-amber-800 underline hover:text-amber-950" onClick={() => startEditProfile(user)} type="button">Add</button>
                    </div>
                  )}

                  {user.phone && (
                    <div className="flex items-center gap-1.5 text-xs text-stone-500">
                      <span>📞</span>
                      <span>{user.phone}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-3 text-xs">
                <div>
                  <p className="text-[10px] font-bold uppercase text-stone-400">Last activity</p>
                  <p className="mt-1 font-semibold text-stone-700">{formatActivityTime(user.lastActivityAt)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-stone-400">7-day updates</p>
                  <p className="mt-1 font-black text-stone-900">{user.updatesLast7Days || 0}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-[10px] font-bold uppercase text-stone-400">App version</p>
                  {(() => { const version = versionDetails(user, latestVersion); return <p className={`mt-1 font-semibold ${version.tone}`}>{version.label}</p> })()}
                </div>
              </div>

              {editingPasswordId === user.id && (
                <div className="mt-4 rounded-xl bg-stone-50 p-3">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    New password
                    <AssistantPasswordInput className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-amber-500" minLength="8" onChange={(event) => setNewPassword(event.target.value)} placeholder="Minimum 8 characters" value={newPassword} />
                  </label>
                  <p className="mt-2 text-xs leading-5 text-stone-500">Existing passwords cannot be displayed. Enter a new password and use Show to check it before saving.</p>
                  <div className="mt-2 flex gap-2">
                    <button className="flex-1 rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-stone-950 disabled:opacity-50" disabled={saving} onClick={() => savePassword(user)} type="button">
                      {saving ? 'Saving...' : 'Save password'}
                    </button>
                    <button className="rounded-lg px-3 py-2 text-xs font-bold text-stone-500" onClick={() => { setEditingPasswordId(''); setNewPassword('') }} type="button">Cancel</button>
                  </div>
                </div>
              )}

              <button className="mt-4 w-full rounded-xl bg-stone-950 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-stone-800" onClick={() => setPerformanceUser(user)} type="button">
                View Performance
              </button>
              
              <div className="mt-2 grid grid-cols-3 gap-2">
                <button className="rounded-xl border border-stone-200 bg-white px-2 py-2.5 text-xs font-bold text-stone-700 hover:bg-stone-50" onClick={() => startEditProfile(user)} type="button">
                  Edit Profile
                </button>
                <button className="rounded-xl border border-stone-200 px-2 py-2.5 text-xs font-bold text-stone-700 hover:bg-stone-50" onClick={() => toggleActive(user)} type="button">
                  {user.isActive ? 'Disable' : 'Activate'}
                </button>
                <button className="rounded-xl border border-amber-200 bg-amber-50 px-2 py-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100" onClick={() => { setEditingPasswordId(user.id); setNewPassword('') }} type="button">
                  Change Password
                </button>
                <button className="col-span-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white" onClick={() => removeUser(user)} type="button">
                  Delete assistant
                </button>
              </div>
            </article>
          )
        })}
        {loading && <p className="p-8 text-sm text-stone-500">Loading team...</p>}
        {!loading && users.length === 0 && <p className="text-sm text-stone-400">No assistant accounts created yet.</p>}
      </div>

      {performanceUser && <PerformanceModal onClose={() => setPerformanceUser(null)} user={users.find((user) => user.id === performanceUser.id) || performanceUser} />}
    </section>
  )
}

function SavedAssistantPassword({ password, onClear }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => { setVisible(false) }, [password])
  return (
    <div className="mt-3 border-t border-amber-100 pt-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Password</p>
      {password ? <>
        <div className="mt-1 flex items-center gap-2">
          <code className="min-w-0 flex-1 break-all text-sm text-stone-900">{visible ? password : '••••••••'}</code>
          <button aria-label={visible ? 'Hide saved password' : 'Show saved password'} aria-pressed={visible} className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-amber-800" onClick={() => setVisible((current) => !current)} type="button">{visible ? 'Hide' : 'Show'}</button>
        </div>
        <p className="mt-2 text-xs leading-5 text-stone-500">Just set on this page. Available until you leave or refresh.</p>
        <button className="mt-2 text-xs font-bold text-stone-600 underline" onClick={onClear} type="button">Clear password preview</button>
      </> : <p className="mt-1 text-xs leading-5 text-stone-500">Saved securely. Use Change Password to set and view a new one.</p>}
    </div>
  )
}

function PerformanceModal({ onClose, user }) {
  const [performance, setPerformance] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true
    let pending = false
    const load = async () => {
      if (pending || document.hidden) return
      pending = true
      try {
        const result = await getAssistantPerformance(user.id)
        if (active) { setPerformance(result.performance); setLoadError('') }
      } catch (error) { if (active) setLoadError(error.message) }
      finally { pending = false }
    }
    load()
    const timer = window.setInterval(load, 15000)
    window.addEventListener('focus', load)
    document.addEventListener('visibilitychange', load)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', load)
      document.removeEventListener('visibilitychange', load)
    }
  }, [user.id, revision])
  const [unassigning, setUnassigning] = useState(false)
  const [unassignMessage, setUnassignMessage] = useState('')
  const [unassignError, setUnassignError] = useState('')
  const unassignAll = async () => {
    if (unassigning) return
    const confirmed = window.confirm(`Unassign ALL leads from ${user.name} (@${user.username})?\n\nThis includes completed and archived leads. Lead records, notes and sale details will stay saved.\n\nPress OK to unassign, or Cancel to keep the current assignments.`)
    if (!confirmed) return
    setUnassigning(true)
    setUnassignMessage('')
    setUnassignError('')
    try {
      const result = await unassignAssistantLeads(user.id)
      setUnassignMessage(result.message)
      setPerformance(null)
      setRevision((value) => value + 1)
    } catch (error) {
      setUnassignError(error.message)
    } finally { setUnassigning(false) }
  }
  const statuses = ['New', 'No Answer', 'Call Disconnected', 'Already in Contact', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost', 'Closed']

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/60 p-4 backdrop-blur-sm" onMouseDown={() => { if (!unassigning) onClose() }}>
      <section className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-[#f7f6f2] shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
        <header className="sticky top-0 z-10 flex items-start justify-between border-b border-stone-200 bg-white p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-amber-700">Assistant performance</p>
            <h2 className="mt-1 text-2xl font-bold text-stone-950">{user.name}</h2>
            <p className="mt-1 text-xs text-stone-500">
              @{user.username} {user.email && `· ✉️ ${user.email}`} {user.phone && `· 📞 ${user.phone}`} · {user.isActive ? 'Active account' : 'Inactive account'}
            </p>
          </div>
          <button aria-label="Close performance" className="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-xl text-stone-500" disabled={unassigning} onClick={onClose} type="button">×</button>
        </header>
        <div className="p-6">
          <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-bold text-stone-950">Unassign all leads</h3>
                <p className="mt-1 text-xs leading-5 text-stone-600">Remove this assistant from all their leads, including completed and archived leads. Lead records, notes and sale details stay saved.</p>
                {user.isActive && <p className="mt-1 text-xs leading-5 text-amber-800">This assistant is active and can still receive new leads. Disable their account first if you want to stop new assignments.</p>}
              </div>
              <button className="shrink-0 rounded-xl bg-amber-400 px-4 py-3 text-sm font-bold text-stone-950 disabled:opacity-50" disabled={unassigning} onClick={unassignAll} type="button">{unassigning ? 'Unassigning...' : 'Unassign All Leads'}</button>
            </div>
            {unassignMessage && <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700" role="status">{unassignMessage}</p>}
            {unassignError && <p className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700" role="alert">{unassignError}</p>}
          </div>
          {loadError && <p className="mb-4 text-sm text-rose-700" role="alert">{loadError} <button className="underline" onClick={() => setRevision((value) => value + 1)} type="button">Retry</button></p>}
          {!performance && !loadError && <p className="p-4 text-sm text-stone-500">Loading performance...</p>}
          {performance && <><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[['Assigned leads', performance.assigned, 'text-stone-950'], ['Lead updates', performance.updates, 'text-blue-700'], ['Follow-ups', performance.followUps, 'text-amber-700'], ['Overdue', performance.overdue, 'text-rose-700'], ['Pipeline', performance.pipeline, 'text-stone-700'], ['Sales closed', performance.sales, 'text-emerald-700'], ['Conversion', `${performance.conversion}%`, 'text-emerald-700'], ['Rating average', `${performance.ratingAverage}/5`, 'text-amber-700']].map(([label, value, color]) => (
              <article className="rounded-xl border border-stone-200 bg-white p-4" key={label}>
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">{label}</p>
                <p className={`mt-2 text-2xl font-black ${color}`}>{value}</p>
              </article>
            ))}
          </div>
          {performance.responseSummary && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-white p-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Response rating (%)</p>
                  <p className="mt-1 text-2xl font-black text-stone-950">{performance.responseSummary.responseScore ?? performance.responseSummary.responseRate}%</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                  (performance.responseSummary.responseScore ?? 0) >= 75
                    ? 'bg-emerald-100 text-emerald-800'
                    : (performance.responseSummary.responseScore ?? 0) >= 50
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-rose-100 text-rose-800'
                }`}>
                  {(performance.responseSummary.responseScore ?? 0) >= 75 ? 'Fast (Jaldi)' : (performance.responseSummary.responseScore ?? 0) >= 50 ? 'On Time' : 'Late'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-white p-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Lead work rating (%)</p>
                  <p className="mt-1 text-2xl font-black text-stone-950">{performance.responseSummary.responseRate}%</p>
                </div>
                <span className="text-xs font-semibold text-stone-500">
                  {performance.responseSummary.responded} / {performance.assigned} worked
                </span>
              </div>
            </div>
          )}
          <div className="mt-5 rounded-2xl border border-stone-200 bg-white p-5">
            <h3 className="font-bold text-stone-950">Assistant tab breakdown</h3>
            <p className="mt-1 text-xs leading-5 text-stone-500">All assigned leads, without date or project filters. New leads stay in New until a call outcome is saved, even if a follow-up date was previously set.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[['New', 'new'], ['Follow-ups', 'followUps'], ['Pipeline', 'pipeline'], ['Sales closed', 'sales'], ['Lost / Closed', 'lost']].map(([label, key]) => (
                <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2.5 text-xs" key={key}>
                  <span className="font-semibold text-stone-600">{label}</span>
                  <span className="font-black text-stone-950">{performance.queues?.[key] ?? '?'}</span>
                </div>
              ))}
            </div>
            <details className="mt-4">
            <summary className="cursor-pointer text-xs font-semibold text-stone-600">Saved status details</summary>
            <p className="mt-2 text-xs text-stone-500">These are recorded outcomes, not assistant tab counts. New always matches the New tab. Other active statuses may appear in Follow-ups when a date is scheduled.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {statuses.map((status) => (
                <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2.5 text-xs" key={status}>
                  <span className="font-semibold text-stone-600">{status}</span>
                  <span className="font-black text-stone-950">{performance.statuses[status] || 0}</span>
                </div>
              ))}
            </div>
            </details>
          </div>
          <div className="mt-5 overflow-hidden rounded-2xl border border-stone-200 bg-white">
            <div className="border-b border-stone-100 p-4"><h3 className="font-bold text-stone-950">Recent assigned leads</h3></div>
            <div className="divide-y divide-stone-100">
              {performance.recentLeads.map((lead) => (
                <div className="flex flex-wrap items-center justify-between gap-4 p-4" key={lead.id}>
                  <div><p className="text-sm font-bold text-stone-900">{lead.name}</p><p className="mt-0.5 text-xs text-stone-500">{lead.projectName} · {resolveLeadPhone(lead) || lead.email || 'No contact'}</p></div>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${lead.status === 'Sale Closed' ? 'bg-emerald-600 text-white' : lead.status === 'Lost' ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-800'}`}>{leadQueueLabel(lead)}</span>
                </div>
              ))}
              {performance.assigned === 0 && <p className="p-8 text-center text-sm text-stone-400">No leads assigned to this assistant.</p>}
            </div>
          </div>
          </>}
        </div>
      </section>
    </div>
  )
}

export default TeamPage
