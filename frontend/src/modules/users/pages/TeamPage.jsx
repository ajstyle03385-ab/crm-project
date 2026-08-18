import { useEffect, useState } from 'react'
import { createAssistant, deleteAssistant, getAssistants, getLeads, updateAssistant } from '../../../services/crmApi'

const emptyForm = { name: '', username: '', password: '' }

function activityDetails(user) {
  if (!user.isActive) return { label: 'Disabled', tone: 'bg-rose-100 text-rose-700' }
  if (!user.lastActivityAt) return { label: 'No activity yet', tone: 'bg-stone-100 text-stone-600' }
  const hoursAgo = (Date.now() - new Date(user.lastActivityAt).getTime()) / 36e5
  if (hoursAgo <= 24) return { label: 'Active today', tone: 'bg-emerald-100 text-emerald-700' }
  if (hoursAgo <= 168) return { label: 'Active this week', tone: 'bg-blue-100 text-blue-700' }
  return { label: 'Inactive recently', tone: 'bg-amber-100 text-amber-800' }
}

function formatActivityTime(value) {
  return value ? new Date(value).toLocaleString() : 'Never'
}

function TeamPage() {
  const [users, setUsers] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [editingPasswordId, setEditingPasswordId] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [leads, setLeads] = useState([])
  const [performanceUser, setPerformanceUser] = useState(null)

  const loadUsers = () => Promise.all([getAssistants(), getLeads()]).then(([userResult, leadResult]) => {
    setUsers(userResult.users)
    setLeads(leadResult.leads)
  }).catch((requestError) => setError(requestError.message))
  useEffect(() => { loadUsers() }, [])

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const result = await createAssistant(form)
      setUsers((current) => [result.user, ...current])
      setForm(emptyForm)
      setShowForm(false)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (user) => {
    try {
      const result = await updateAssistant(user.id, { isActive: !user.isActive })
      setUsers((current) => current.map((item) => item.id === user.id ? result.user : item))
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
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  return (
    <section>
      <div className="flex items-end justify-between gap-4">
        <div><h2 className="text-2xl font-bold text-stone-950">Assistants</h2><p className="mt-1 text-sm text-stone-500">Create secure accounts and control access to assigned leads.</p></div>
        <button className="rounded-xl bg-stone-950 px-5 py-3 text-sm font-bold text-white" onClick={() => setShowForm((current) => !current)} type="button">{showForm ? 'Close' : '+ Add Assistant'}</button>
      </div>
      {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
      {showForm && (
        <form className="mt-6 grid gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:grid-cols-3" onSubmit={submit}>
          <label className="text-sm font-semibold text-stone-700">Full name<input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required value={form.name} /></label>
          <label className="text-sm font-semibold text-stone-700">Username<input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))} required value={form.username} /></label>
          <label className="text-sm font-semibold text-stone-700">Temporary password<input className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500" minLength="8" onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} required type="password" value={form.password} /></label>
          <button className="rounded-xl bg-amber-400 px-5 py-3 text-sm font-bold text-stone-950 disabled:opacity-50 sm:col-span-3" disabled={saving} type="submit">{saving ? 'Creating...' : 'Create Assistant Account'}</button>
        </form>
      )}
      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {users.map((user) => {
          const activity = activityDetails(user)
          return (
          <article className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm" key={user.id}>
            <div className="flex items-start justify-between"><div className="grid h-11 w-11 place-items-center rounded-full bg-stone-950 text-xs font-bold text-amber-300">{user.name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</div><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${activity.tone}`}>{activity.label}</span></div>
            <h3 className="mt-4 font-bold text-stone-950">{user.name}</h3>
            <p className="mt-1 text-xs text-stone-500">@{user.username}</p>
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-3 text-xs">
              <div><p className="text-[10px] font-bold uppercase text-stone-400">Last activity</p><p className="mt-1 font-semibold text-stone-700">{formatActivityTime(user.lastActivityAt)}</p></div>
              <div><p className="text-[10px] font-bold uppercase text-stone-400">7-day updates</p><p className="mt-1 font-black text-stone-900">{user.updatesLast7Days || 0}</p></div>
            </div>
            {editingPasswordId === user.id && (
              <div className="mt-4 rounded-xl bg-stone-50 p-3">
                <label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">New password<input className="mt-2 w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-amber-500" minLength="8" onChange={(event) => setNewPassword(event.target.value)} placeholder="Minimum 8 characters" type="password" value={newPassword} /></label>
                <div className="mt-2 flex gap-2">
                  <button className="flex-1 rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-stone-950 disabled:opacity-50" disabled={saving} onClick={() => savePassword(user)} type="button">{saving ? 'Saving...' : 'Save password'}</button>
                  <button className="rounded-lg px-3 py-2 text-xs font-bold text-stone-500" onClick={() => { setEditingPasswordId(''); setNewPassword('') }} type="button">Cancel</button>
                </div>
              </div>
            )}
            <button className="mt-5 w-full rounded-xl bg-stone-950 px-3 py-2.5 text-xs font-bold text-white" onClick={() => setPerformanceUser(user)} type="button">View Performance</button>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button className="rounded-xl border border-stone-200 px-3 py-2.5 text-xs font-bold text-stone-700" onClick={() => toggleActive(user)} type="button">{user.isActive ? 'Disable' : 'Activate'}</button>
              <button className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800" onClick={() => { setEditingPasswordId(user.id); setNewPassword('') }} type="button">Reset password</button>
              <button className="col-span-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-600 hover:text-white" onClick={() => removeUser(user)} type="button">Delete user</button>
            </div>
          </article>
          )
        })}
        {users.length === 0 && <p className="text-sm text-stone-400">No assistant accounts created yet.</p>}
      </div>
      {performanceUser && <PerformanceModal leads={leads} onClose={() => setPerformanceUser(null)} user={performanceUser} />}
    </section>
  )
}

function PerformanceModal({ leads, onClose, user }) {
  const assigned = leads.filter((lead) => lead.assignedTo === user.id)
  const followUps = assigned.filter((lead) => lead.followUpAt && !['Sale Closed', 'Lost'].includes(lead.status))
  const overdue = followUps.filter((lead) => new Date(lead.followUpAt) < new Date())
  const pipeline = assigned.filter((lead) => !lead.followUpAt && !['Sale Closed', 'Lost'].includes(lead.status))
  const sales = assigned.filter((lead) => lead.status === 'Sale Closed')
  const updates = leads.flatMap((lead) => lead.interactionHistory || []).filter((activity) => activity.updatedById === user.id)
  const conversion = assigned.length ? Math.round((sales.length / assigned.length) * 100) : 0
  const statuses = ['New', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Sale Closed', 'Lost']

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <section className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-[#f7f6f2] shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
        <header className="sticky top-0 z-10 flex items-start justify-between border-b border-stone-200 bg-white p-6">
          <div><p className="text-xs font-bold uppercase tracking-wider text-amber-700">Assistant performance</p><h2 className="mt-1 text-2xl font-bold text-stone-950">{user.name}</h2><p className="mt-1 text-xs text-stone-500">@{user.username} · {user.isActive ? 'Active account' : 'Inactive account'}</p></div>
          <button className="grid h-10 w-10 place-items-center rounded-xl bg-stone-100 text-xl text-stone-500" onClick={onClose} type="button">×</button>
        </header>
        <div className="p-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[['Assigned leads', assigned.length, 'text-stone-950'], ['Lead updates', updates.length, 'text-blue-700'], ['Follow-ups', followUps.length, 'text-amber-700'], ['Overdue', overdue.length, 'text-rose-700'], ['Pipeline', pipeline.length, 'text-stone-700'], ['Sales closed', sales.length, 'text-emerald-700'], ['Conversion', `${conversion}%`, 'text-emerald-700'], ['Rating average', assigned.filter((lead) => lead.rating).length ? `${(assigned.filter((lead) => lead.rating).reduce((sum, lead) => sum + lead.rating, 0) / assigned.filter((lead) => lead.rating).length).toFixed(1)}/5` : '0/5', 'text-amber-700']].map(([label, value, color]) => <article className="rounded-xl border border-stone-200 bg-white p-4" key={label}><p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">{label}</p><p className={`mt-2 text-2xl font-black ${color}`}>{value}</p></article>)}
          </div>
          <div className="mt-5 rounded-2xl border border-stone-200 bg-white p-5">
            <h3 className="font-bold text-stone-950">Status breakdown</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {statuses.map((status) => <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2.5 text-xs" key={status}><span className="font-semibold text-stone-600">{status}</span><span className="font-black text-stone-950">{assigned.filter((lead) => lead.status === status).length}</span></div>)}
            </div>
          </div>
          <div className="mt-5 overflow-hidden rounded-2xl border border-stone-200 bg-white">
            <div className="border-b border-stone-100 p-4"><h3 className="font-bold text-stone-950">Recent assigned leads</h3></div>
            <div className="divide-y divide-stone-100">
              {assigned.slice(0, 8).map((lead) => <div className="flex items-center justify-between gap-4 p-4" key={lead.id}><div><p className="text-sm font-bold text-stone-900">{lead.name}</p><p className="mt-0.5 text-xs text-stone-500">{lead.projectName} · {lead.phone}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${lead.status === 'Sale Closed' ? 'bg-emerald-600 text-white' : lead.status === 'Lost' ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-800'}`}>{lead.status}</span></div>)}
              {assigned.length === 0 && <p className="p-8 text-center text-sm text-stone-400">No leads assigned to this assistant.</p>}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

export default TeamPage
