import { Fragment, useEffect, useRef, useState } from 'react'
import ThemeToggle from '../../../Components/ThemeToggle'
import { getAssignedLeads, getAssistantSettings, updateAssignedLeadActivity, updateAssignedLeadTask } from '../../../services/crmApi'
import { useBranding } from '../../../context/BrandingContext'
import BrandLogo from '../../../Components/BrandLogo'
import LeadDetailsModal from '../../leads/components/LeadDetailsModal'
import LeadInformation from '../../leads/components/LeadInformation'

const taskOptions = ['Contact Lead', 'Call Back', 'Send Details', 'Site Visit', 'Meeting', 'Payment Follow-up', 'Documentation', 'No Task']

function AssistantDashboard({ user, onLogout }) {
  const { branding } = useBranding()
  const [leads, setLeads] = useState([])
  const [selectedLead, setSelectedLead] = useState(null)
  const [saleClosingLeadId, setSaleClosingLeadId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeList, setActiveList] = useState('new')
  const [newLeadAlert, setNewLeadAlert] = useState(null)
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'granted')
  const [editingLeadId, setEditingLeadId] = useState('')
  const [inlineForm, setInlineForm] = useState({ contactNote: '', status: 'Contacted', scheduleFollowUp: false, followUpAt: '', followUpNote: '' })
  const [crmSettings, setCrmSettings] = useState({ notifyNewLead: true, notifyFollowUpDue: true, notifyOverdue: true, followUpReminderHours: 24, defaultCommissionPercent: 0 })
  const knownLeadIds = useRef(new Set())
  const hasLoadedLeads = useRef(false)
  const notifiedFollowUps = useRef(new Set())

  useEffect(() => {
    const loadLeads = () => getAssignedLeads().then((result) => {
      const incomingLeads = result.leads
      if (hasLoadedLeads.current) {
        const newlyAssigned = incomingLeads.filter((lead) => !knownLeadIds.current.has(lead.id))
        if (newlyAssigned.length > 0) {
          const newestLead = newlyAssigned[0]
          if (crmSettings.notifyNewLead) setNewLeadAlert(newestLead)
          setActiveList('new')
          if (crmSettings.notifyNewLead && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification('New lead assigned', {
              body: `${newestLead.name} · ${newestLead.projectName} · ${newestLead.phone}`,
            })
          }
        }
      }
      knownLeadIds.current = new Set(incomingLeads.map((lead) => lead.id))
      hasLoadedLeads.current = true
      setLeads(incomingLeads)
    }).catch((requestError) => setError(requestError.message)).finally(() => setLoading(false))
    loadLeads()
    getAssistantSettings().then((result) => setCrmSettings(result.settings)).catch(() => {})
    const interval = window.setInterval(loadLeads, 10000)
    window.addEventListener('focus', loadLeads)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', loadLeads)
    }
  }, [crmSettings.notifyNewLead])

  useEffect(() => {
    if (!newLeadAlert) return undefined
    const timeout = window.setTimeout(() => setNewLeadAlert(null), 8000)
    return () => window.clearTimeout(timeout)
  }, [newLeadAlert])

  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const now = Date.now()
    const reminderWindow = Number(crmSettings.followUpReminderHours || 24) * 60 * 60 * 1000
    leads.forEach((lead) => {
      if (!lead.followUpAt || ['Sale Closed', 'Lost'].includes(lead.status)) return
      const dueAt = new Date(lead.followUpAt).getTime()
      const isOverdue = dueAt < now
      const shouldNotify = (isOverdue && crmSettings.notifyOverdue)
        || (!isOverdue && dueAt - now <= reminderWindow && crmSettings.notifyFollowUpDue)
      const notificationKey = `${lead.id}:${isOverdue ? 'overdue' : 'due'}:${lead.followUpAt}`
      if (!shouldNotify || notifiedFollowUps.current.has(notificationKey)) return
      notifiedFollowUps.current.add(notificationKey)
      const notification = new Notification(isOverdue ? `Follow-up overdue: ${lead.name}` : `Follow-up due: ${lead.name}`, {
        body: `${lead.name} · ${lead.projectName} · ${new Date(lead.followUpAt).toLocaleString()}`,
      })
      notification.onclick = () => {
        window.focus()
        setActiveList('followUps')
        setSelectedLead(lead)
        notification.close()
      }
    })
  }, [leads, crmSettings.followUpReminderHours, crmSettings.notifyFollowUpDue, crmSettings.notifyOverdue])

  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setError('Browser notifications are not supported on this device')
      return
    }
    const permission = await Notification.requestPermission()
    setNotificationsEnabled(permission === 'granted')
    if (permission !== 'granted') setError('Browser notification permission was not allowed')
  }

  const updated = (lead) => {
    setLeads((current) => current.map((item) => item.id === lead.id ? lead : item))
    setSelectedLead(lead)
    if (lead.status === 'Sale Closed') setActiveList('sales')
    else if (lead.followUpAt) setActiveList('followUps')
    else if (lead.status === 'New') setActiveList('new')
    else setActiveList('pipeline')
  }

  const changeTask = async (lead, task) => {
    try {
      const result = await updateAssignedLeadTask(lead.id, task)
      setLeads((current) => current.map((item) => item.id === lead.id ? result.lead : item))
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const openLeadDetails = (lead) => {
    setSaleClosingLeadId('')
    setSelectedLead(lead)
  }

  const openInlineUpdate = (lead) => {
    if (editingLeadId === lead.id) {
      setEditingLeadId('')
      return
    }
    setEditingLeadId(lead.id)
    setInlineForm({
      contactNote: '',
      status: lead.status === 'New' ? 'Contacted' : lead.status,
      scheduleFollowUp: Boolean(lead.followUpAt),
      followUpAt: lead.followUpAt ? new Date(lead.followUpAt).toISOString().slice(0, 16) : '',
      followUpNote: lead.followUpNote || '',
    })
  }

  const saveInlineUpdate = async (lead) => {
    if (!inlineForm.contactNote.trim()) {
      setError('Please write the conversation description')
      return
    }
    if (inlineForm.scheduleFollowUp && !inlineForm.followUpAt) {
      setError('Please select the follow-up date and time')
      return
    }
    setError('')
    try {
      const result = await updateAssignedLeadActivity(lead.id, {
        contactNote: inlineForm.contactNote,
        status: inlineForm.status,
        rating: lead.rating || 0,
        closeReason: '',
        scheduleFollowUp: inlineForm.scheduleFollowUp,
        followUpAt: inlineForm.scheduleFollowUp ? new Date(inlineForm.followUpAt).toISOString() : null,
        followUpNote: inlineForm.scheduleFollowUp ? inlineForm.followUpNote : '',
      })
      const updatedLead = result.lead
      setLeads((current) => current.map((item) => item.id === updatedLead.id ? updatedLead : item))
      if (updatedLead.followUpAt) setActiveList('followUps')
      else if (updatedLead.status === 'New') setActiveList('new')
      else setActiveList('pipeline')
      setEditingLeadId('')
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const newLeads = leads.filter((lead) => lead.status === 'New' && !lead.followUpAt)
  const followUps = leads.filter((lead) => lead.followUpAt && !['Sale Closed', 'Lost'].includes(lead.status))
  const followUpsDueToday = followUps
    .filter((lead) => new Date(lead.followUpAt).toDateString() === new Date().toDateString())
    .sort((first, second) => new Date(first.followUpAt) - new Date(second.followUpAt))
  const pipeline = leads.filter((lead) => lead.status !== 'New' && !lead.followUpAt && !['Sale Closed', 'Lost'].includes(lead.status))
  const salesClosed = leads.filter((lead) => lead.status === 'Sale Closed')
  const overdue = crmSettings.notifyOverdue ? followUps.filter((lead) => new Date(lead.followUpAt) < new Date() && !['Sale Closed', 'Lost'].includes(lead.status)) : []
  const leadLists = {
    new: newLeads,
    followUps,
    pipeline,
    sales: salesClosed,
  }
  const visibleLeads = leadLists[activeList]
  const summaryCards = [
    { label: 'New leads', value: newLeads.length, color: 'bg-amber-50 text-amber-800', list: 'new' },
    { label: 'Total assigned', value: leads.length, color: 'bg-stone-100 text-stone-700' },
    { label: 'Due today', value: followUpsDueToday.length, color: 'bg-blue-50 text-blue-800', list: 'followUps' },
    { label: 'Overdue', value: overdue.length, color: 'bg-rose-50 text-rose-700', list: 'followUps', lead: overdue[0] },
  ]

  return (
    <main className="crm-theme min-h-screen bg-[#f7f6f2]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-[#171714] px-4 py-4 text-white sm:px-8">
        <div className="flex min-w-0 items-center gap-3"><BrandLogo branding={branding} className="h-10 w-10 shrink-0 rounded-xl bg-white p-1" fallbackClassName="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-400 font-black text-stone-950" /><div className="min-w-0"><p className="truncate font-bold">{branding.companyName} Assistant CRM</p><p className="text-xs text-stone-500">{user?.name}</p></div></div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {!notificationsEnabled && <button className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-stone-950" onClick={enableNotifications} type="button">Enable notifications</button>}
          <button className="rounded-lg bg-white/10 px-4 py-2 text-xs font-bold" onClick={onLogout} type="button">Logout</button>
        </div>
      </header>
      <div className="mx-auto max-w-7xl p-4 sm:p-7">
        {newLeadAlert && (
          <button className="mb-5 flex w-full items-start justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-100 p-4 text-left shadow-lg shadow-amber-500/10" onClick={() => { setActiveList('new'); openLeadDetails(newLeadAlert); setNewLeadAlert(null) }} type="button">
            <span><span className="block text-sm font-bold text-amber-950">New lead assigned!</span><span className="mt-1 block text-xs text-amber-800">{newLeadAlert.name} · {newLeadAlert.projectName} · {newLeadAlert.phone}</span></span>
            <span className="text-xs font-bold text-amber-800">View lead →</span>
          </button>
        )}
        {crmSettings.notifyOverdue && overdue.length > 0 && (
          <section className="mb-5 rounded-2xl border border-rose-300 bg-rose-50 p-4 shadow-lg shadow-rose-500/10" aria-live="assertive">
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-sm font-bold text-rose-950">Overdue follow-up alert</p><p className="mt-1 text-xs text-rose-700">{overdue.length} assigned lead{overdue.length === 1 ? ' is' : 's are'} waiting for follow-up.</p></div>
              <button className="shrink-0 rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white" onClick={() => setActiveList('followUps')} type="button">View all</button>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {overdue.map((lead) => (
                <button className="rounded-xl border border-rose-200 bg-white p-3 text-left transition hover:border-rose-500" key={lead.id} onClick={() => { setActiveList('followUps'); setSelectedLead(lead) }} type="button">
                  <span className="block text-sm font-bold text-stone-950">{lead.name}</span>
                  <span className="mt-1 block text-xs font-semibold text-rose-700">Overdue since {new Date(lead.followUpAt).toLocaleString()} · {lead.projectName}</span>
                  {lead.followUpNote && <span className="mt-1 block text-xs text-stone-500">Note: {lead.followUpNote}</span>}
                </button>
              ))}
            </div>
          </section>
        )}
        {crmSettings.notifyFollowUpDue && followUpsDueToday.length > 0 && (
          <section className="mb-5 rounded-2xl border border-blue-300 bg-blue-50 p-4 shadow-lg shadow-blue-500/10" aria-live="polite">
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-sm font-bold text-blue-950">Today&apos;s follow-up reminder</p><p className="mt-1 text-xs text-blue-700">You need to contact {followUpsDueToday.length} lead{followUpsDueToday.length === 1 ? '' : 's'} today.</p></div>
              <button className="shrink-0 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white" onClick={() => setActiveList('followUps')} type="button">View all</button>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {followUpsDueToday.map((lead) => (
                <button className="rounded-xl border border-blue-200 bg-white p-3 text-left transition hover:border-blue-500" key={lead.id} onClick={() => { setActiveList('followUps'); setSelectedLead(lead) }} type="button">
                  <span className="block text-sm font-bold text-stone-950">Follow up with {lead.name}</span>
                  <span className="mt-1 block text-xs font-semibold text-blue-700">{new Date(lead.followUpAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {lead.projectName} · {lead.phone}</span>
                  {lead.followUpNote && <span className="mt-1 block text-xs text-stone-500">Note: {lead.followUpNote}</span>}
                </button>
              ))}
            </div>
          </section>
        )}
        <div>
          <h1 className="text-2xl font-bold text-stone-950">My Assigned Leads</h1>
          <p className="mt-1 text-sm text-stone-500">Contact, update and schedule follow-ups for your assigned clients.</p>
          {!loading && (
            <p className={`mt-3 inline-flex rounded-xl px-4 py-2 text-sm font-bold ${newLeads.length ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`} aria-live="polite">
              {newLeads.length
                ? `You have ${newLeads.length} new lead${newLeads.length === 1 ? '' : 's'} waiting for contact.`
                : 'You have no new leads waiting for contact.'}
            </p>
          )}
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {summaryCards.map((card) => (
            <button
              className="rounded-2xl border border-stone-200 bg-white p-5 text-left shadow-sm transition hover:border-amber-400 disabled:cursor-default disabled:hover:border-stone-200"
              disabled={!card.list}
              key={card.label}
              onClick={() => {
                if (card.list) setActiveList(card.list)
                if (card.lead) setSelectedLead(card.lead)
              }}
              type="button"
            >
              <span className={`rounded-lg px-2.5 py-1 text-[10px] font-bold uppercase ${card.color}`}>{card.label}</span>
              <p className="mt-4 text-3xl font-black text-stone-950">{card.value}</p>
            </button>
          ))}
        </div>
        {error && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
        {loading ? <p className="mt-6 text-sm text-stone-500">Loading assigned leads...</p> : (
          <>
          <div className="mt-6 grid gap-2 rounded-2xl border border-stone-200 bg-white p-2 shadow-sm sm:grid-cols-4">
            {[
              ['new', 'New Leads', newLeads.length],
              ['followUps', 'Follow-ups', followUps.length],
              ['pipeline', 'Pipeline', pipeline.length],
              ['sales', 'Sales Closed', salesClosed.length],
            ].map(([key, label, count]) => (
              <button className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm font-bold transition ${activeList === key ? 'bg-stone-950 text-white' : 'text-stone-500 hover:bg-stone-100 hover:text-stone-950'}`} key={key} onClick={() => setActiveList(key)} type="button">
                <span>{label}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] ${activeList === key ? 'bg-amber-400 text-stone-950' : 'bg-stone-100 text-stone-600'}`}>{count}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400">
                  <tr><th className="px-5 py-3">Lead name</th><th className="px-4 py-3">Phone number</th><th className="px-4 py-3">Project</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Task</th><th className="px-5 py-3 text-right">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {visibleLeads.map((lead) => {
                    const contacted = Boolean(lead.lastContactAt) || lead.status !== 'New'
                    return (
                      <Fragment key={lead.id}>
                      <tr className="transition hover:bg-amber-50/40" key={lead.id}>
                        <td className="px-5 py-4 font-bold text-stone-950"><button className="text-left underline decoration-stone-300 underline-offset-4 hover:text-amber-700" onClick={() => openLeadDetails(lead)} type="button">{lead.name}</button></td>
                        <td className="px-4 py-4">{lead.phone?.trim() ? <a className="font-semibold text-stone-700 hover:text-amber-700" href={`tel:${lead.phone}`}>{lead.phone}</a> : <span className="text-xs text-stone-500">Not provided</span>}</td>
                        <td className="px-4 py-4 text-stone-600">{lead.projectName}</td>
                        <td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${contacted ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{contacted ? 'Contacted' : 'Uncontacted'}</span></td>
                        <td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${lead.status === 'Sale Closed' ? 'bg-emerald-600 text-white' : lead.status === 'Lost' ? 'bg-rose-600 text-white' : 'bg-stone-100 text-stone-700'}`}>{lead.status}</span></td>
                        <td className="px-4 py-4">
                          {lead.status === 'Sale Closed' ? (
                            <div className="min-w-40 rounded-lg bg-emerald-50 px-3 py-2">
                              <p className="text-[10px] font-bold text-emerald-800">Closed by: {lead.saleClosedByName || user?.name || 'Assistant'}</p>
                              <p className="mt-1 text-[10px] font-bold text-emerald-700">Commission: {lead.saleCommission || '0%'}</p>
                            </div>
                          ) : <select aria-label={`Task for ${lead.name}`} className="w-full min-w-36 rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-xs font-semibold text-stone-700 outline-none focus:border-amber-500" disabled={lead.status === 'Lost'} onChange={(event) => changeTask(lead, event.target.value)} value={lead.task || 'Contact Lead'}>
                            {taskOptions.map((task) => <option key={task}>{task}</option>)}
                          </select>}
                          {lead.followUpAt && <p className={`mt-1 text-[9px] font-bold ${crmSettings.notifyOverdue && new Date(lead.followUpAt) < new Date() ? 'text-rose-600' : 'text-blue-600'}`}>{crmSettings.notifyOverdue && new Date(lead.followUpAt) < new Date() ? 'Overdue · ' : 'Due · '}{new Date(lead.followUpAt).toLocaleString()}</p>}
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex flex-wrap justify-end gap-2">
                            <button className="rounded-lg border border-stone-200 px-3 py-2 text-[10px] font-bold text-stone-700" onClick={() => openLeadDetails(lead)} type="button">View Details</button>
                            {lead.status !== 'Sale Closed' && lead.status !== 'Lost' && <button className="rounded-lg border border-stone-200 px-3 py-2 text-[10px] font-bold text-stone-700" onClick={() => openInlineUpdate(lead)} type="button">{editingLeadId === lead.id ? 'Close Update' : 'Update List'}</button>}
                            {lead.status !== 'Sale Closed' && lead.status !== 'Lost' && <button className="rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-bold text-white" onClick={() => { setSaleClosingLeadId(lead.id); setSelectedLead(lead) }} type="button">Close sale</button>}
                          </div>
                        </td>
                      </tr>
                      {editingLeadId === lead.id && (
                        <tr className="bg-amber-50/40">
                          <td className="px-5 py-5" colSpan="7">
                            <section className="mb-6 border-b border-stone-200 pb-6" aria-label={`Lead information for ${lead.name}`}>
                              <h3 className="mb-3 text-base font-bold text-stone-950">Client details &amp; history</h3>
                              <LeadInformation lead={lead} assistantMode />
                            </section>
                            <div className="grid gap-4 lg:grid-cols-2">
                              <label className="text-xs font-bold uppercase tracking-wider text-stone-500 lg:col-span-2">
                                Conversation description *
                                <textarea className="mt-2 min-h-24 w-full rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm font-medium normal-case tracking-normal outline-none focus:border-amber-500" onChange={(event) => setInlineForm((current) => ({ ...current, contactNote: event.target.value }))} placeholder="What did the client say? Record requirements, response and agreed next step..." value={inlineForm.contactNote} />
                              </label>
                              <label className="text-xs font-bold uppercase tracking-wider text-stone-500">
                                Lead status
                                <select className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-semibold normal-case tracking-normal outline-none focus:border-amber-500" onChange={(event) => setInlineForm((current) => ({ ...current, status: event.target.value }))} value={inlineForm.status}>
                                  {['New', 'Contacted', 'Follow-up', 'Qualified', 'Negotiation', 'Lost'].map((status) => <option key={status}>{status}</option>)}
                                </select>
                              </label>
                              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                                <span><span className="block text-sm font-bold text-amber-950">Schedule follow-up?</span><span className="mt-1 block text-xs font-normal text-amber-700">Check to enter follow-up details.</span></span>
                                <input checked={inlineForm.scheduleFollowUp} className="h-5 w-5 accent-amber-500" onChange={(event) => setInlineForm((current) => ({ ...current, scheduleFollowUp: event.target.checked }))} type="checkbox" />
                              </label>
                              {inlineForm.scheduleFollowUp && (
                                <>
                                  <label className="text-xs font-bold uppercase tracking-wider text-stone-500">
                                    Follow-up date &amp; time *
                                    <input className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-medium normal-case tracking-normal outline-none focus:border-amber-500" min={new Date().toISOString().slice(0, 16)} onChange={(event) => setInlineForm((current) => ({ ...current, followUpAt: event.target.value }))} type="datetime-local" value={inlineForm.followUpAt} />
                                  </label>
                                  <label className="text-xs font-bold uppercase tracking-wider text-stone-500">
                                    Follow-up details
                                    <input className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm font-medium normal-case tracking-normal outline-none focus:border-amber-500" onChange={(event) => setInlineForm((current) => ({ ...current, followUpNote: event.target.value }))} placeholder="What should be discussed next?" value={inlineForm.followUpNote} />
                                  </label>
                                </>
                              )}
                              <div className="flex justify-end gap-2 lg:col-span-2">
                                <button className="rounded-xl px-4 py-3 text-xs font-bold text-stone-500" onClick={() => setEditingLeadId('')} type="button">Cancel</button>
                                <button className="rounded-xl bg-amber-400 px-6 py-3 text-xs font-bold text-stone-950" onClick={() => saveInlineUpdate(lead)} type="button">{inlineForm.scheduleFollowUp ? 'Update & Schedule Follow-up' : 'Update Lead List'}</button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    )
                  })}
                  {visibleLeads.length === 0 && <tr><td className="px-5 py-12 text-center text-sm text-stone-400" colSpan="7">No leads in this list. Leads move here automatically when their status or follow-up changes.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          </>
        )}
      </div>
      <LeadDetailsModal assistantMode defaultCommission={crmSettings.defaultCommissionPercent} initialStatus={selectedLead?.id === saleClosingLeadId ? 'Sale Closed' : ''} lead={selectedLead} onClose={() => { setSelectedLead(null); setSaleClosingLeadId('') }} onUpdated={updated} />
    </main>
  )
}

export default AssistantDashboard
