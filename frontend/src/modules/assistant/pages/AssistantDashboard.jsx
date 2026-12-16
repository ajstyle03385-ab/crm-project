import MobileLeadCards from '../components/MobileLeadCards'
import '../assistant-mobile.css'
import { isScheduledLead, resolveLeadPhone, retryStatuses, canCloseSale } from '../../leads/workflow'
import { useEffect, useMemo, useRef, useState } from 'react'
import ThemeToggle from '../../../Components/ThemeToggle'
import { getAssignedLeadIndex, getAssignedLeadPage, getAssistantSettings, getStaleAssignedLeads, updateAssignedLeadTask } from '../../../services/crmApi'
import StaleLeadLock from '../components/StaleLeadLock'
import PhoneCopy from '../../leads/components/PhoneCopy'
import { useBranding } from '../../../context/BrandingContext'
import BrandLogo from '../../../Components/BrandLogo'
import LeadDetailsModal from '../../leads/components/LeadDetailsModal'
import LeadPagination from '../../leads/components/LeadPagination'
import BulkLeadStatusModal from '../../leads/components/BulkLeadStatusModal'
import { leadSelectionPage } from '../../leads/leadSelection'
import useLeadPage from '../../../hooks/useLeadPage'
import NewLeadModal from '../../leads/components/NewLeadModal'
import useDailyLeadSummary from '../../../hooks/useDailyLeadSummary'
import useLeadArrivals from '../../../hooks/useLeadArrivals'
import { crmDateKey, matchesLeadSummary } from '../../dashboard/dailyLeadSummary'
import DeviceNotificationPrompt from '../../../Components/DeviceNotificationPrompt'
import useLeadRealtimeNotification from '../../../hooks/useLeadRealtimeNotification'
import LeadExportFilters from '../../leads/components/LeadExportFilters'
import { exportLeadLists, exportTimezone, filterExportLeads, formatLeadExportDate, leadDatePreset, matchesLeadSearch } from '../../leads/leadExport'
import { leadInitials, statusTone, timeAgo } from '../../leads/leadDisplay'

const taskOptions = ['Contact Lead', 'Call Back', 'Send Details', 'Site Visit', 'Meeting', 'Payment Follow-up', 'Documentation', 'No Task']
const listLabels = { all: 'All Leads', new: 'New Leads', followUps: 'Follow-ups', pipeline: 'Pipeline', sales: 'Sales Closed', lost: 'Lost / Closed' }

function scrollIntoViewAsync(element, options, scroller = window) {
  const result = element.scrollIntoView(options)
  if (result instanceof Promise) return result
  return new Promise((resolve) => {
    let timeoutId
    const finish = () => {
      window.clearTimeout(timeoutId)
      scroller.removeEventListener('scrollend', finish)
      scroller.removeEventListener('scroll', onScroll)
      resolve()
    }
    const onScroll = () => {
      window.clearTimeout(timeoutId)
      timeoutId = window.setTimeout(finish, 100)
    }
    scroller.addEventListener('scrollend', finish, { once: true })
    scroller.addEventListener('scroll', onScroll, { passive: true })
    timeoutId = window.setTimeout(finish, 100)
  })
}

function AssistantDashboard({ user, onLogout }) {
  const { branding } = useBranding()
  const { summary: dailySummary, alert: dailyLeadAlert, dismissAlert: dismissDailyLeadAlert, recordVisit: recordDailyLeadVisit } = useDailyLeadSummary(user?.id, 'assistant')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [arrivalSummary, setArrivalSummary] = useState(null)
  const [leads, setLeads] = useState([])
  const [addLeadOpen, setAddLeadOpen] = useState(false)
  const [leadCreatedMessage, setLeadCreatedMessage] = useState('')
  const [selectedLead, setSelectedLead] = useState(null)
  const [leadDialogMode, setLeadDialogMode] = useState('details')
  const [pendingCall, setPendingCall] = useState(null)
  const [callReminderLeadId, setCallReminderLeadId] = useState('')
  const [error, setError] = useState('')
  const [activeList, setActiveList] = useState('new')
  const [followUpQuickFilter, setFollowUpQuickFilter] = useState('')
  const [resultsHighlight, setResultsHighlight] = useState(false)
  const [leadFilters, setLeadFilters] = useState({ from: '', to: '', project: '' })
  const [datePreset, setDatePreset] = useState('all')
  const [dateField, setDateField] = useState('createdAt')
  const [leadRevision, setLeadRevision] = useState(0)
  const [selection, setSelection] = useState({ key: '', ids: [] })
  const [bulkLeads, setBulkLeads] = useState(null)
  const [bulkMessage, setBulkMessage] = useState('')
  const [newLeadAlert, setNewLeadAlert] = useState(null)
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'granted')
  const [crmSettings, setCrmSettings] = useState({ notifyNewLead: true, notifyFollowUpDue: true, notifyOverdue: true, followUpReminderHours: 24, defaultCommissionPercent: 0 })
  const recordLeadArrivals = useLeadArrivals(user?.id, 'assistant')
  const notifiedFollowUps = useRef(new Set())
  const searchInputRef = useRef(null)
  const preSearchListRef = useRef(null)
  const resultsSectionRef = useRef(null)
  const resultsHeadingRef = useRef(null)
  const scrollRequestIdRef = useRef(0)
  const highlightTimerRef = useRef(null)

  const [staleLock, setStaleLock] = useState({ leads: [], days: 7, total: 0, page: 1, pages: 1, pageSize: 20, startCount: 0, pausedUntil: null })
  const [stalePage, setStalePage] = useState(1)
  useEffect(() => {
    const controller = new AbortController()
    const load = () => getStaleAssignedLeads(stalePage, { signal: controller.signal }).then((result) => {
      const total = result.enabled ? Number(result.total ?? result.leads.length) : 0
      setStaleLock((current) => ({
        leads: result.enabled ? result.leads : [], days: result.days, total, pausedUntil: result.pausedUntil || null,
        page: result.page || 1, pages: result.pages || 1, pageSize: result.pageSize || 20,
        startCount: total ? Math.max(current.startCount, total) : 0,
      }))
      // The last page emptied out after updates: step back to a page that still has leads.
      if (result.enabled && total && !result.leads.length && stalePage > 1) setStalePage(result.pages || 1)
    }).catch(() => {})
    load()
    const interval = window.setInterval(load, 60000)
    return () => { controller.abort(); window.clearInterval(interval) }
  }, [leadRevision, stalePage])
  const locked = staleLock.total > 0 && !staleLock.pausedUntil
  const lockWarning = staleLock.total > 0 && staleLock.pausedUntil
  const [staleListOpen, setStaleListOpen] = useState(false)
  const showStaleList = locked || Boolean(lockWarning && staleListOpen)

  const dialogOpen = Boolean(addLeadOpen || selectedLead || bulkLeads || showStaleList)
  useEffect(() => {
    if (!dialogOpen) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [dialogOpen])

  useEffect(() => {
    if (!pendingCall) return undefined
    const showCallReminder = () => {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return
      setCallReminderLeadId(pendingCall.leadId)
      setPendingCall(null)
    }
    window.addEventListener('focus', showCallReminder)
    document.addEventListener('visibilitychange', showCallReminder)
    // Some desktop dialers leave the CRM focused, so also show a quiet fallback.
    const timeout = window.setTimeout(showCallReminder, 1500)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('focus', showCallReminder)
      document.removeEventListener('visibilitychange', showCallReminder)
    }
  }, [pendingCall])

  const remindAfterCall = (lead) => {
    const phone = resolveLeadPhone(lead)
    if (!phone || ['Sale Closed', 'Lost', 'Closed'].includes(lead.status)) return
    setCallReminderLeadId('')
    setPendingCall({ leadId: lead.id })
  }

  useEffect(() => {
    let active = true
    let pending = false
    const loadLeads = async () => {
      if (pending || document.hidden) return
      pending = true
      try {
        const result = await getAssignedLeadIndex()
        if (!active) return
        const newlyAssigned = recordLeadArrivals(result.leads)
        const dailyNotification = recordDailyLeadVisit(result.leads, branding.timezone)
        if (!dailyNotification && newlyAssigned.length && crmSettings.notifyNewLead) setNewLeadAlert(newlyAssigned[0])
        setLeads(result.leads)
      } catch (requestError) { if (active) setError(requestError.message) }
      finally { pending = false }
    }
    loadLeads()
    const interval = window.setInterval(loadLeads, 30000)
    window.addEventListener('focus', loadLeads)
    document.addEventListener('visibilitychange', loadLeads)
    return () => { active = false; window.clearInterval(interval); window.removeEventListener('focus', loadLeads); document.removeEventListener('visibilitychange', loadLeads) }
  }, [crmSettings.notifyNewLead, branding.timezone, recordDailyLeadVisit, recordLeadArrivals, leadRevision])

  useEffect(() => {
    let active = true
    getAssistantSettings().then((result) => { if (active) setCrmSettings(result.settings) }).catch(() => {})
    return () => { active = false }
  }, [])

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
      if (!isScheduledLead(lead)) return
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

  const handleRealtimeNotification = () => {
    setLeadRevision((value) => value + 1)
  }

  const handleNotificationClickFromSw = (data) => {
    if (data.lead) {
      if (data.type === 'follow_up_due' || data.type === 'follow_up_overdue') {
        setActiveList('followUps')
      } else {
        setActiveList('new')
      }
      setSelectedLead(data.lead)
    }
  }

  useLeadRealtimeNotification({
    role: 'assistant',
    userId: user?.id,
    onNotification: handleRealtimeNotification,
    onNotificationClick: handleNotificationClickFromSw,
  })

  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setError('Browser notifications are not supported on this device')
      return
    }
    const permission = await Notification.requestPermission()
    setNotificationsEnabled(permission === 'granted')
    if (permission !== 'granted') setError('Browser notification permission was not allowed')
  }

  useEffect(() => () => {
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current)
  }, [])

  const triggerResultsHighlight = () => {
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current)
    setResultsHighlight(false)
    window.requestAnimationFrame(() => {
      setResultsHighlight(true)
      highlightTimerRef.current = window.setTimeout(() => setResultsHighlight(false), 1100)
    })
  }

  const scrollToResults = async ({ focusHeading = true } = {}) => {
    const element = resultsSectionRef.current
    if (!element) return
    const requestId = ++scrollRequestIdRef.current
    const prefersReducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    await scrollIntoViewAsync(element, { behavior: prefersReducedMotion ? 'instant' : 'smooth', block: 'start' })
    if (requestId !== scrollRequestIdRef.current) return
    triggerResultsHighlight()
    if (focusHeading) {
      resultsHeadingRef.current?.focus({ preventScroll: true })
    }
  }

  const updated = (lead) => {
    setLeadRevision((value) => value + 1)
    setArrivalSummary(null)
    setFollowUpQuickFilter('')
    setCallReminderLeadId((current) => current === lead.id ? '' : current)
    setPendingCall((current) => current?.leadId === lead.id ? null : current)
    setLeads((current) => current.map((item) => item.id === lead.id ? lead : item))
    setSelectedLead(lead)
    if (lead.status === 'Sale Closed') setActiveList('sales')
    else if (['Lost', 'Closed'].includes(lead.status)) setActiveList('lost')
    else if (isScheduledLead(lead)) setActiveList('followUps')
    else if (lead.status === 'New') setActiveList('new')
    else setActiveList('pipeline')
  }

  const changeTask = async (lead, task) => {
    try {
      const result = await updateAssignedLeadTask(lead.id, task)
      setError('')
      setLeadCreatedMessage('Task saved. Use Update Lead to record the call result and change lead status.')
      setLeadRevision((value) => value + 1)
      setLeads((current) => current.map((item) => item.id === lead.id ? result.lead : item))
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const timezone = exportTimezone(branding.timezone)
  const todayKey = crmDateKey(new Date(), timezone)
  const newLeads = useMemo(() => leads.filter((lead) => lead.status === 'New'), [leads])
  // Newest first, only what the lock screen teaser needs.
  const waitingNewLeads = useMemo(() => newLeads.map((lead) => [Date.parse(lead.createdAt) || 0, lead]).sort((first, second) => second[0] - first[0]).slice(0, 200).map(([, lead]) => lead), [newLeads])
  const followUps = useMemo(() => leads.filter(isScheduledLead), [leads])
  const followUpsDueToday = useMemo(() => followUps
    .filter((lead) => crmDateKey(lead.followUpAt, timezone) === todayKey)
    .sort((first, second) => new Date(first.followUpAt) - new Date(second.followUpAt)), [followUps, timezone, todayKey])
  const allOverdueLeads = useMemo(() => followUps.filter((lead) => new Date(lead.followUpAt) < new Date() && !['Sale Closed', 'Lost'].includes(lead.status)), [followUps])
  const overdue = crmSettings.notifyOverdue ? allOverdueLeads : []
  const effectiveFilters = datePreset === 'custom' ? leadFilters : { ...leadFilters, ...leadDatePreset(datePreset, timezone) }
  const invalidRange = Boolean(effectiveFilters.from && effectiveFilters.to && effectiveFilters.from > effectiveFilters.to)
  const filterDateField = arrivalSummary ? 'createdAt' : dateField
  const { from: filterFrom, to: filterTo, project: filterProject } = effectiveFilters
  const trimmedSearch = search.trim()
  const hasActiveDateOrProject = Boolean(filterFrom || filterTo || filterProject)
  const activeFilterCount = (filterFrom || filterTo ? 1 : 0) + (filterProject ? 1 : 0)
  const allSearchMatchCount = useMemo(() => (trimmedSearch ? leads.filter((lead) => matchesLeadSearch(lead, trimmedSearch)).length : leads.length), [leads, trimmedSearch])
  const filteredLeads = useMemo(() => filterExportLeads(leads, { from: filterFrom, to: filterTo, project: filterProject, query: trimmedSearch }, timezone, filterDateField), [leads, filterFrom, filterTo, filterProject, trimmedSearch, timezone, filterDateField])
  const leadLists = useMemo(() => exportLeadLists(filteredLeads), [filteredLeads])
  const filteredOverdue = useMemo(() => leadLists.followUps.filter((lead) => new Date(lead.followUpAt) < new Date() && !['Sale Closed', 'Lost'].includes(lead.status)), [leadLists.followUps])
  const filteredDueToday = useMemo(() => leadLists.followUps.filter((lead) => crmDateKey(lead.followUpAt, timezone) === todayKey), [leadLists.followUps, timezone, todayKey])
  const visibleLeads = useMemo(() => arrivalSummary ? filteredLeads.filter((lead) => matchesLeadSummary(lead, arrivalSummary.range)) : leadLists[activeList], [arrivalSummary, filteredLeads, leadLists, activeList])
  const scopedSummaryIds = arrivalSummary
    ? visibleLeads.map((lead) => lead.id)
    : followUpQuickFilter === 'overdue'
      ? filteredOverdue.map((lead) => lead.id)
      : followUpQuickFilter === 'dueToday'
        ? filteredDueToday.map((lead) => lead.id)
        : undefined
  const pageKey = JSON.stringify([activeList, followUpQuickFilter, effectiveFilters, arrivalSummary, dateField, search])
  const pageResult = useLeadPage({ ...effectiveFilters, query: search, timezone, dateField: filterDateField, view: arrivalSummary ? 'all' : activeList, pageSize: 10, ...(scopedSummaryIds !== undefined ? { summaryIds: scopedSummaryIds } : {}) }, leadRevision, getAssignedLeadPage)
  const { pagination, loading, error: pageError, setPage } = pageResult
  const { pageLeads, selectionKey, selectedIds, selectedLeads } = leadSelectionPage(pageResult.leads, pageKey, null, selection, pagination)
  useEffect(() => { setSelection({ key: selectionKey, ids: [] }) }, [selectionKey])
  const toggleLead = (id, checked) => setSelection({ key: selectionKey, ids: checked ? [...new Set([...selectedIds, id])] : selectedIds.filter((value) => value !== id) })
  const handleBulkUpdated = (result) => {
    const byId = new Map(result.leads.map((lead) => [lead.id, lead]))
    setLeads((current) => current.map((lead) => byId.get(lead.id) || lead))
    setSelection({ key: '', ids: [] })
    setBulkMessage(result.message)
    setError(result.failed.length ? result.failed.map((item) => `${item.name}: ${item.message}`).join(' ') : '')
    setCallReminderLeadId((current) => byId.has(current) ? '' : current)
    setPendingCall((current) => current && byId.has(current.leadId) ? null : current)
    setLeadRevision((value) => value + 1)
  }
  const projects = useMemo(() => [...new Map(leads.map((lead) => [lead.projectId, lead.projectName])).entries()].sort((first, second) => first[1].localeCompare(second[1])), [leads])
  const handleSearchChange = (nextValue) => {
    const wasSearching = Boolean(search.trim())
    const isSearching = Boolean(nextValue.trim())
    if (!wasSearching && isSearching) {
      preSearchListRef.current = { list: activeList, quickFilter: followUpQuickFilter }
      setArrivalSummary(null)
      setFollowUpQuickFilter('')
      setActiveList('all')
      setDateField('createdAt')
    } else if (wasSearching && !isSearching && preSearchListRef.current) {
      const restored = preSearchListRef.current
      preSearchListRef.current = null
      const restoredList = typeof restored === 'string' ? restored : restored.list
      const restoredQuick = typeof restored === 'string' ? '' : (restored.quickFilter || '')
      setActiveList(restoredList)
      setFollowUpQuickFilter(restoredQuick)
      setDateField(restoredList === 'followUps' ? 'followUpAt' : restoredList === 'pipeline' ? 'updatedAt' : 'createdAt')
    }
    setSearch(nextValue)
  }
  const clearSearch = () => {
    handleSearchChange('')
    searchInputRef.current?.focus()
  }
  const resetLeadFilters = () => {
    preSearchListRef.current = null
    setSearch('')
    setFollowUpQuickFilter('')
    setLeadFilters({ from: '', to: '', project: '' })
    setDatePreset('all')
    setArrivalSummary(null)
  }
  const selectLeadQueue = (queueKey, { scroll = true, resetFilters = false } = {}) => {
    preSearchListRef.current = null
    if (resetFilters) {
      setSearch('')
      setLeadFilters({ from: '', to: '', project: '' })
      setDatePreset('all')
    }
    setArrivalSummary(null)
    if (queueKey === 'overdue') {
      setActiveList('followUps')
      setFollowUpQuickFilter('overdue')
      setDateField('followUpAt')
    } else if (queueKey === 'dueToday') {
      setActiveList('followUps')
      setFollowUpQuickFilter('dueToday')
      setDateField('followUpAt')
    } else {
      setActiveList(queueKey)
      setFollowUpQuickFilter('')
      setDateField(queueKey === 'followUps' ? 'followUpAt' : queueKey === 'pipeline' ? 'updatedAt' : 'createdAt')
    }
    if (scroll) {
      void scrollToResults()
    } else {
      triggerResultsHighlight()
    }
  }
  const viewDailyLeads = () => {
    resetLeadFilters()
    setArrivalSummary(dailySummary)
    dismissDailyLeadAlert()
    setNotificationsOpen(false)
    void scrollToResults()
  }
  const callReminderLead = leads.find((lead) => lead.id === callReminderLeadId && !['Sale Closed', 'Lost', 'Closed'].includes(lead.status))
  const activeViewMeta = arrivalSummary
    ? { title: 'Daily Assigned Summary', subtitle: 'Newly assigned leads from your daily summary.', badgeClass: 'bg-blue-100 text-blue-800', dotClass: 'bg-blue-600' }
    : followUpQuickFilter === 'overdue'
      ? { title: 'Overdue Follow-ups', subtitle: 'Past-due client calls — prioritize contacting these leads.', badgeClass: 'bg-rose-100 text-rose-800', dotClass: 'bg-rose-600' }
      : followUpQuickFilter === 'dueToday'
        ? { title: "Today's Follow-ups", subtitle: 'Scheduled client calls and follow-ups due today.', badgeClass: 'bg-blue-100 text-blue-800', dotClass: 'bg-blue-600' }
        : activeList === 'new'
          ? { title: 'New Leads', subtitle: 'Fresh assigned inquiries waiting for your first call.', badgeClass: 'bg-amber-100 text-amber-900', dotClass: 'bg-amber-500' }
          : activeList === 'followUps'
            ? { title: 'Scheduled Follow-ups', subtitle: 'All overdue, due today, and upcoming follow-up calls.', badgeClass: 'bg-blue-100 text-blue-800', dotClass: 'bg-blue-600' }
            : activeList === 'pipeline'
              ? { title: 'Active Pipeline', subtitle: 'Contacted leads currently in progress without a scheduled date.', badgeClass: 'bg-stone-100 text-stone-700', dotClass: 'bg-stone-600' }
              : activeList === 'sales'
                ? { title: 'Sales Closed', subtitle: 'Converted deals closed in your workspace.', badgeClass: 'bg-emerald-100 text-emerald-800', dotClass: 'bg-emerald-600' }
                : activeList === 'lost'
                  ? { title: 'Lost / Closed Leads', subtitle: 'Closed inquiries — reopen anytime if the client reconnects.', badgeClass: 'bg-rose-100 text-rose-800', dotClass: 'bg-rose-600' }
                  : { title: 'All Assigned Leads', subtitle: 'Complete list of leads assigned to you across every stage.', badgeClass: 'bg-amber-100 text-amber-900', dotClass: 'bg-amber-500' }

  const now = new Date()
  const greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening'
  const todayLabel = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const assistantName = user?.name || 'there'
  const assistantInitials = leadInitials(user?.name || 'A')
  const salesClosed = leads.filter((lead) => lead.status === 'Sale Closed').length
  const dueTodayList = crmSettings.notifyFollowUpDue ? followUpsDueToday.filter((lead) => new Date(lead.followUpAt) >= now) : []
  const todayWork = [
    ...[...overdue].sort((first, second) => new Date(first.followUpAt) - new Date(second.followUpAt)).map((lead) => ({ lead, overdue: true })),
    ...dueTodayList.map((lead) => ({ lead, overdue: false })),
  ]
  const heroStats = [
    { key: 'new', label: 'New leads', value: newLeads.length, active: !arrivalSummary && !followUpQuickFilter && activeList === 'new' },
    { key: 'dueToday', label: 'Due today', value: followUpsDueToday.length, active: !arrivalSummary && followUpQuickFilter === 'dueToday' },
    { key: 'overdue', label: 'Overdue', value: overdue.length, active: !arrivalSummary && followUpQuickFilter === 'overdue', alert: overdue.length > 0 },
    { key: 'all', label: 'All my leads', value: leads.length, active: !arrivalSummary && !followUpQuickFilter && activeList === 'all' },
  ]
  const openLead = (lead, mode = 'details') => { setLeadDialogMode(mode); setSelectedLead(lead) }

  return (
    <main className="crm-theme assistant-dashboard min-h-screen bg-[#f7f6f2]">
      <header className="assistant-topbar">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <BrandLogo branding={branding} className="h-10 w-10 shrink-0 rounded-xl bg-white p-1" fallbackClassName="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-400 font-black text-stone-950" />
          <div className="min-w-0"><p className="truncate font-bold">{branding.companyName}</p><p className="assistant-topbar-sub truncate text-xs">My workspace</p></div>
        </div>
        <div className="flex items-center gap-2">
          <button className="assistant-add-lead hidden lg:inline-flex" onClick={() => setAddLeadOpen(true)} type="button">+ Add lead</button>
          <span className="hidden sm:block"><ThemeToggle /></span>
          <div className="relative">
            <button className="assistant-icon-button relative" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((current) => !current)} type="button">
              <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
              {dailyLeadAlert && <span className="absolute -right-1 -top-1 rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">1</span>}
            </button>
            {notificationsOpen && <div className="fixed inset-x-4 top-24 z-30 sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-64 rounded-xl border border-stone-200 bg-white p-4 text-stone-950 shadow-xl">
              <p className="text-sm font-bold">Notifications</p>
              {dailySummary ? <button className="mt-3 w-full text-left" onClick={viewDailyLeads} type="button"><span className="block text-sm font-semibold">{dailySummary.title}</span><span className="mt-1 block text-xs text-stone-500">New leads assigned to you. View leads.</span></button> : <p className="mt-3 text-xs text-stone-500">No new notifications</p>}
            </div>}
          </div>
          <details className="assistant-profile relative">
            <summary aria-label="Account menu" className="flex cursor-pointer list-none items-center gap-2">
              <span className="crm-profile-avatar grid h-10 w-10 place-items-center rounded-xl text-sm font-bold">{assistantInitials}</span>
              <span className="hidden min-w-0 text-left lg:block"><span className="block max-w-36 truncate text-sm font-semibold">{user?.name}</span><span className="assistant-topbar-sub block text-xs">Assistant</span></span>
            </summary>
            <div className="absolute right-0 top-12 z-40 w-60 rounded-2xl border border-stone-200 bg-white p-3 text-stone-950 shadow-xl">
              <p className="break-words px-2 py-2 text-sm font-bold">{user?.name}</p>
              <div className="px-2 py-2 sm:hidden"><ThemeToggle /></div>
              {!notificationsEnabled && <button className="w-full rounded-xl bg-amber-50 px-3 py-2.5 text-left text-sm font-semibold text-amber-800" onClick={enableNotifications} type="button">Enable notifications</button>}
              <button className="mt-2 w-full rounded-xl bg-stone-100 px-3 py-2.5 text-left text-sm font-semibold" onClick={onLogout} type="button">Log out</button>
            </div>
          </details>
        </div>
      </header>
      {leadCreatedMessage && <p className="mx-4 mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700 sm:mx-8" role="status">{leadCreatedMessage}</p>}
      <NewLeadModal mode="assistant" open={addLeadOpen} onClose={() => setAddLeadOpen(false)} onCreated={({ lead }) => {
        setLeadRevision((value) => value + 1)
        setLeads((current) => [lead, ...current.filter((item) => item.id !== lead.id)])
        setArrivalSummary(null)
        setActiveList('new')
        setLeadCreatedMessage(`Lead added: ${lead.name}. It is assigned to you.`)
      }} />
      {/* While locked the workspace is hidden anyway: skip building it so the lock stays fast. */}
      {!locked && <div className="mx-auto max-w-7xl p-4 sm:p-7">
        {lockWarning && <div className="crm-lock-warning" role="alert">
          <p className="font-bold">⚠ {staleLock.total} of your leads have had no work for {staleLock.days}+ days.</p>
          <p className="mt-1">Update them soon — call the client and save a note or a follow-up. Your workspace will lock again on <b>{new Date(staleLock.pausedUntil).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</b> ({timeAgo(staleLock.pausedUntil)}) if they are still not updated.</p>
          <button className="crm-lock-warning-list" onClick={() => setStaleListOpen(true)} type="button">📋 Show the list of {staleLock.total} leads and update them</button>
        </div>}
        <DeviceNotificationPrompt role="assistant" userId={user?.id} />
        {dailyLeadAlert && <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4" aria-label="Daily assigned lead summary">
          <div role="status"><p className="text-base font-bold text-amber-950">{dailyLeadAlert.title}</p><p className="mt-1 text-sm text-amber-800">New leads assigned to you.</p></div>
          <div className="flex gap-2"><button className="rounded-lg px-3 py-2 text-xs font-bold text-stone-600" onClick={dismissDailyLeadAlert} type="button">Dismiss</button><button className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-white" onClick={viewDailyLeads} type="button">View Leads</button></div>
        </section>}
        {newLeadAlert && (
          <button className="mb-5 flex w-full items-start justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-100 p-4 text-left shadow-lg shadow-amber-500/10" onClick={() => { setActiveList('new'); setSelectedLead(newLeadAlert); setNewLeadAlert(null) }} type="button">
            <span><span className="block text-sm font-bold text-amber-950">New lead assigned!</span><span className="mt-1 block text-xs text-amber-800">{newLeadAlert.name} · {newLeadAlert.projectName} · {newLeadAlert.phone}</span></span>
            <span className="text-xs font-bold text-amber-800">View lead →</span>
          </button>
        )}
        <section className="crm-hero mb-5" aria-label="Your day at a glance">
          <div className="crm-hero-copy">
            <p className="crm-hero-date">{todayLabel}</p>
            <h1 className="crm-hero-title">{greeting}, {assistantName}</h1>
            <p className="crm-hero-sub">{todayWork.length ? `You have ${todayWork.length} follow-up${todayWork.length === 1 ? '' : 's'} to handle today${overdue.length ? `, ${overdue.length} overdue` : ''}.` : 'No follow-ups pending right now. Great work!'} {salesClosed ? `${salesClosed} sale${salesClosed === 1 ? '' : 's'} closed so far.` : ''}</p>
            <div className="crm-hero-stats">
              {heroStats.map((stat) => (
                <button aria-pressed={stat.active} className={`${stat.alert ? 'is-alert' : ''} ${stat.active ? 'is-active' : ''}`} key={stat.key} onClick={() => selectLeadQueue(stat.key, { scroll: true, resetFilters: true })} type="button"><b>{stat.value}</b><span>{stat.label}</span></button>
              ))}
            </div>
          </div>
          <div className="crm-hero-actions">
            <button className="crm-hero-primary" onClick={() => setAddLeadOpen(true)} type="button">+ Add new lead</button>
            <button onClick={() => selectLeadQueue('new', { scroll: true, resetFilters: true })} type="button">Call new leads</button>
            <button onClick={() => selectLeadQueue('followUps', { scroll: true, resetFilters: true })} type="button">All follow-ups</button>
          </div>
        </section>
        {todayWork.length > 0 && (
          <section className="assistant-today mb-5 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Today's work" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="text-lg font-bold text-stone-950">Today&apos;s work</h2><p className="mt-0.5 text-xs text-stone-500">Overdue first, then today&apos;s calls. Call, then update the lead.</p></div>
              <div className="flex flex-wrap gap-2">
                {overdue.length > 0 && <button className="crm-status crm-status--rose" onClick={() => selectLeadQueue('overdue', { scroll: true, resetFilters: true })} type="button">{overdue.length} overdue →</button>}
                {followUpsDueToday.length > 0 && <button className="crm-status crm-status--blue" onClick={() => selectLeadQueue('dueToday', { scroll: true, resetFilters: true })} type="button">{followUpsDueToday.length} due today →</button>}
              </div>
            </div>
            <ul className="assistant-today-list mt-4">
              {todayWork.slice(0, 6).map(({ lead, overdue: late }) => {
                const phone = resolveLeadPhone(lead)
                return (
                  <li className={late ? 'is-overdue' : ''} key={lead.id}>
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span aria-hidden="true" className={`crm-avatar crm-avatar--${late ? 'rose' : 'blue'}`}>{leadInitials(lead.name)}</span>
                      <span className="min-w-0">
                        <button className="block max-w-full truncate text-left font-bold text-stone-950 hover:underline" onClick={() => openLead(lead)} type="button">{lead.name}</button>
                        <PhoneCopy phone={phone} />
                        <span className={`block truncate text-xs font-semibold ${late ? 'text-rose-700' : 'text-blue-700'}`}>{late ? `Overdue · ${new Date(lead.followUpAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : `Today · ${new Date(lead.followUpAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`} · {lead.projectName}</span>
                        {lead.followUpNote && <span className="block truncate text-xs text-stone-500">Note: {lead.followUpNote}</span>}
                      </span>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {phone && <a aria-label={`Call ${lead.name}`} className="assistant-call" href={`tel:${phone}`} onClick={() => remindAfterCall(lead)}>Call</a>}
                      <button className="assistant-update" onClick={() => openLead(lead, 'update')} type="button">Update</button>
                    </div>
                  </li>
                )
              })}
            </ul>
            {todayWork.length > 6 && <button className="mt-3 text-xs font-bold text-amber-700" onClick={() => selectLeadQueue(overdue.length ? 'overdue' : 'dueToday', { scroll: true, resetFilters: true })} type="button">See all {todayWork.length} →</button>}
          </section>
        )}
        <search aria-label="Search assigned leads" className="mt-5 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <label className="sr-only" htmlFor="assistant-lead-search">Search lead by name or phone number</label>
          <span className="sr-only" id="assistant-lead-search-hint">Search client name, phone (03xx or +92), email or project</span>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <svg aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                aria-describedby="assistant-lead-search-hint"
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                className="assistant-search-input min-h-12 w-full rounded-xl border border-stone-200 bg-white pl-10 pr-24 text-base font-normal text-stone-950 outline-none transition focus:border-amber-500 sm:text-sm"
                enterKeyHint="search"
                id="assistant-lead-search"
                name="query"
                onChange={(event) => handleSearchChange(event.target.value)}
                placeholder="Search name, phone, email or project…"
                ref={searchInputRef}
                spellCheck={false}
                type="search"
                value={search}
              />
              {search && (
                <button
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-bold text-stone-700 transition hover:bg-stone-200"
                  onClick={clearSearch}
                  type="button"
                >
                  Clear ×
                </button>
              )}
            </div>
            <button
              aria-controls="assistant-filters"
              aria-expanded={filtersOpen}
              className={`inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-bold transition ${filtersOpen || hasActiveDateOrProject ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-stone-200 bg-white text-stone-700 hover:border-amber-400'}`}
              onClick={() => setFiltersOpen((open) => !open)}
              type="button"
            >
              <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
                <path d="M4 6h16M7 12h10M10 18h4" />
              </svg>
              <span>{filtersOpen ? 'Hide filters' : 'Filters'}</span>
              {activeFilterCount > 0 && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-stone-950">{activeFilterCount}</span>}
            </button>
          </div>
          {trimmedSearch && !loading && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3 text-xs" role="status">
              <p className="text-stone-600">
                <b className="text-stone-950">{pagination.total}</b> matching lead{pagination.total === 1 ? '' : 's'} for <b className="text-stone-950">&ldquo;{trimmedSearch}&rdquo;</b> in <b>{arrivalSummary ? 'Daily summary' : listLabels[activeList]}</b>
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {pagination.total === 1 && pageLeads[0] && (
                  <button
                    className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-300"
                    onClick={() => { setLeadDialogMode('details'); setSelectedLead(pageLeads[0]) }}
                    type="button"
                  >
                    View {pageLeads[0].name} →
                  </button>
                )}
                {hasActiveDateOrProject && allSearchMatchCount > pagination.total && (
                  <button
                    className="font-bold text-amber-700 underline"
                    onClick={() => { setLeadFilters({ from: '', to: '', project: '' }); setDatePreset('all'); setArrivalSummary(null) }}
                    type="button"
                  >
                    Show all {allSearchMatchCount} matches (clear date/project filter)
                  </button>
                )}
                {!arrivalSummary && activeList !== 'all' && leadLists.all.length > pagination.total && (
                  <button
                    className="font-bold text-amber-700 underline"
                    onClick={() => { preSearchListRef.current = null; setArrivalSummary(null); setActiveList('all'); setDateField('createdAt') }}
                    type="button"
                  >
                    View all {leadLists.all.length} in All Leads
                  </button>
                )}
              </div>
            </div>
          )}
        </search>
        {(error || pageError) && <p className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error || pageError}</p>}
        {loading && <p className="mt-4 text-sm text-stone-500">Loading assigned leads...</p>}
        {(
          <>
          <div id="assistant-filters" className={`assistant-filter-panel ${filtersOpen ? 'block' : 'hidden'}`}>
          <LeadExportFilters dateField={arrivalSummary ? 'createdAt' : dateField} onDateField={(value) => { setDateField(value); setArrivalSummary(null) }} filters={effectiveFilters} preset={datePreset} projects={projects} timezone={timezone} count={pagination.total} listLabel={arrivalSummary ? 'Daily summary' : listLabels[activeList]} invalidRange={invalidRange}
            onPreset={(preset) => {
              setLeadFilters((current) => ({ ...current, ...leadDatePreset(preset, timezone) }))
              setDatePreset(preset)
              setArrivalSummary(null)
            }}
            onChange={(change) => {
              setLeadFilters({ ...effectiveFilters, ...change })
              if ('from' in change || 'to' in change) setDatePreset('custom')
              setArrivalSummary(null)
            }}
            onReset={resetLeadFilters}
          />
          </div>
          <div className="assistant-lead-tabs mt-4 flex gap-2 overflow-x-auto rounded-2xl border border-stone-200 bg-white p-2 shadow-sm lg:grid lg:grid-cols-6" aria-label="Lead views">
            {Object.entries(listLabels).map(([key, label]) => {
              const tabActive = !arrivalSummary && activeList === key
              return (
                <button className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-bold transition ${tabActive ? 'is-active' : 'text-stone-500 hover:bg-stone-100 hover:text-stone-950'}`} aria-pressed={tabActive} key={key} onClick={() => selectLeadQueue(key, { scroll: false })} type="button">
                  <span>{label}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] ${tabActive ? 'is-active' : 'bg-stone-100 text-stone-600'}`}>{leadLists[key].length}</span>
                </button>
              )
            })}
          </div>
          {bulkMessage && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{bulkMessage}</p>}
          <div
            className={`assistant-results-anchor mt-4 rounded-2xl border bg-white p-4 shadow-sm transition ${resultsHighlight ? 'assistant-results-highlight' : 'border-stone-200'}`}
            ref={resultsSectionRef}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${activeViewMeta.dotClass}`} />
                  <h2 className="assistant-results-heading text-base font-bold text-stone-950 sm:text-lg" ref={resultsHeadingRef} tabIndex={-1}>
                    {activeViewMeta.title}
                  </h2>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${activeViewMeta.badgeClass}`} role="status">
                    {loading ? 'Updating...' : `${pagination.total} lead${pagination.total === 1 ? '' : 's'}`}
                  </span>
                </div>
                <p className="mt-1 text-xs text-stone-500">{activeViewMeta.subtitle}</p>
              </div>
              {arrivalSummary && (
                <button className="rounded-xl border border-stone-200 px-3 py-2 text-xs font-bold text-stone-700 hover:border-amber-400" onClick={() => setArrivalSummary(null)} type="button">
                  Show all lists
                </button>
              )}
              {!arrivalSummary && activeList === 'followUps' && (
                <div aria-label="Filter follow-ups by urgency" className="flex flex-wrap gap-1.5" role="group">
                  <button
                    aria-pressed={!followUpQuickFilter}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${!followUpQuickFilter ? 'bg-stone-950 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}
                    onClick={() => selectLeadQueue('followUps', { scroll: false })}
                    type="button"
                  >
                    All ({leadLists.followUps.length})
                  </button>
                  <button
                    aria-pressed={followUpQuickFilter === 'overdue'}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${followUpQuickFilter === 'overdue' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'}`}
                    onClick={() => selectLeadQueue('overdue', { scroll: false })}
                    type="button"
                  >
                    Overdue ({filteredOverdue.length})
                  </button>
                  <button
                    aria-pressed={followUpQuickFilter === 'dueToday'}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${followUpQuickFilter === 'dueToday' ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-800 hover:bg-blue-100'}`}
                    onClick={() => selectLeadQueue('dueToday', { scroll: false })}
                    type="button"
                  >
                    Due Today ({filteredDueToday.length})
                  </button>
                </div>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-3">
              <label className="flex min-h-11 items-center gap-3 text-sm text-stone-600">
                <input className="h-5 w-5 accent-amber-500 lg:hidden" aria-label="Select all mobile leads on this page" type="checkbox" checked={pageLeads.length > 0 && selectedLeads.length === pageLeads.length} disabled={!pageLeads.length} onChange={(event) => setSelection({ key: selectionKey, ids: event.target.checked ? pageLeads.map((lead) => lead.id) : [] })} />
                {selectedLeads.length ? `${selectedLeads.length} selected` : `${pagination.total} lead${pagination.total === 1 ? '' : 's'} — Select to bulk update`}
              </label>
              <div className={`${selectedLeads.length ? 'flex' : 'hidden lg:flex'} flex-wrap gap-3`}>
                <button className="text-sm font-bold text-stone-600 disabled:opacity-40" disabled={!selectedLeads.length} onClick={() => setSelection({ key: '', ids: [] })} type="button">Clear selection</button>
                <button className="rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-stone-950 disabled:opacity-40" disabled={!selectedLeads.length} onClick={() => setBulkLeads(selectedLeads)} type="button">Change status ({selectedLeads.length})</button>
              </div>
            </div>
          </div>
          <div className="mt-4" aria-busy={loading}><MobileLeadCards leads={pageLeads} selectedIds={selectedIds} onSelect={toggleLead} onOpen={(lead, mode) => { setLeadDialogMode(mode); setSelectedLead(lead) }} onCall={remindAfterCall} timezone={timezone} invalidRange={invalidRange} loading={loading} onTask={changeTask} taskOptions={taskOptions} searchQuery={trimmedSearch} onClearSearch={clearSearch} quickFilter={followUpQuickFilter} onShowAllFollowUps={() => selectLeadQueue('followUps', { scroll: false })} /></div>
          <div className="mt-4 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400">
                  <tr><th className="px-4 py-3" scope="col"><input aria-label="Select all leads on this page" type="checkbox" checked={pageLeads.length > 0 && selectedLeads.length === pageLeads.length} ref={(element) => { if (element) element.indeterminate = selectedLeads.length > 0 && selectedLeads.length < pageLeads.length }} disabled={!pageLeads.length} onChange={(event) => setSelection({ key: selectionKey, ids: event.target.checked ? pageLeads.map((lead) => lead.id) : [] })} /></th><th className="px-5 py-3" scope="col">Lead name</th><th className="px-4 py-3" scope="col">Phone number</th><th className="px-4 py-3" scope="col">Project</th><th className="px-4 py-3" scope="col">Contact</th><th className="px-4 py-3" scope="col">Status</th><th className="px-4 py-3" scope="col">Task</th><th className="px-5 py-3 text-right" scope="col">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {pageLeads.map((lead) => {
                    const phone = resolveLeadPhone(lead)
                    const contacted = !retryStatuses.includes(lead.status) && (Boolean(lead.lastContactAt) || lead.status !== 'New')
                    return (
                      <tr className="transition hover:bg-amber-50/40" key={lead.id}>
                        <td className="px-4 py-4"><input aria-label={`Select ${lead.name}`} type="checkbox" checked={selectedIds.includes(lead.id)} onChange={(event) => toggleLead(lead.id, event.target.checked)} /></td>
                        <td className="px-5 py-4">
                          <button className="flex items-center gap-3 text-left" onClick={() => openLead(lead)} type="button">
                            <span aria-hidden="true" className={`crm-avatar crm-avatar--${statusTone(lead.status)}`}>{leadInitials(lead.name)}</span>
                            <span className="min-w-0">
                              <span className="block font-bold text-stone-950 hover:text-amber-700">{lead.name}</span>
                              {lead.email && <span className="mt-0.5 block text-xs font-normal text-stone-500">{lead.email}</span>}
                              <span className="mt-0.5 block whitespace-nowrap text-[11px] font-normal text-stone-500">Received: {formatLeadExportDate(lead.createdAt, timezone) || 'Unknown'}</span>
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-4">{phone ? (
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            <span className="font-semibold text-stone-700">{phone}</span>
                            <a aria-label={`Call ${lead.name}`} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-2 text-xs font-bold text-stone-700 hover:border-amber-400 hover:text-amber-700" href={`tel:${phone}`} onClick={() => remindAfterCall(lead)}>
                              <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" /></svg>
                              Call
                            </a>
                          </div>
                        ) : <span className="text-xs text-stone-500">Not provided</span>}</td>
                        <td className="px-4 py-4 text-stone-600">{lead.projectName}</td>
                        <td className="px-4 py-4"><span className={`crm-status crm-status--${retryStatuses.includes(lead.status) ? 'gold' : contacted ? 'emerald' : 'stone'}`}>{retryStatuses.includes(lead.status) ? 'Attempted' : contacted ? 'Contacted' : 'Uncontacted'}</span></td>
                        <td className="px-4 py-4"><span className={`crm-status crm-status--${statusTone(lead.status)}`}>{lead.status}</span></td>
                        <td className="px-4 py-4">
                          {lead.status === 'Sale Closed' ? (
                            <div className="min-w-40 rounded-lg bg-emerald-50 px-3 py-2">
                              <p className="text-[10px] font-bold text-emerald-800">Closed by: {lead.saleClosedByName || user?.name || 'Assistant'}</p>
                              <p className="mt-1 text-[10px] font-bold text-emerald-700">Commission: {lead.saleCommission || '0%'}</p>
                            </div>
                          ) : <select aria-label={`Task for ${lead.name}`} className="w-full min-w-36 rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-xs font-semibold text-stone-700 outline-none focus:border-amber-500" disabled={lead.status === 'Lost'} onChange={(event) => changeTask(lead, event.target.value)} value={lead.task || 'Contact Lead'}>
                            {taskOptions.map((task) => <option key={task}>{task}</option>)}
                          </select>}
                          {isScheduledLead(lead) && <p className={`mt-1 text-[9px] font-bold ${crmSettings.notifyOverdue && new Date(lead.followUpAt) < new Date() ? 'text-rose-600' : 'text-blue-600'}`}>{crmSettings.notifyOverdue && new Date(lead.followUpAt) < new Date() ? 'Overdue · ' : 'Due · '}{new Date(lead.followUpAt).toLocaleString()}</p>}
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex flex-wrap justify-end gap-2">
                            <button className="rounded-lg border border-stone-200 px-3 py-2 text-[10px] font-bold text-stone-700" onClick={() => { setLeadDialogMode('details'); setSelectedLead(lead) }} type="button">View Details</button>
                            {!['Sale Closed', 'Closed'].includes(lead.status) && <button className="rounded-lg bg-amber-400 px-3 py-2 text-[10px] font-bold text-stone-950" onClick={() => { setLeadDialogMode('update'); setSelectedLead(lead) }} type="button">{lead.status === 'Lost' ? 'Reopen Lead' : 'Update Lead'}</button>}
                            {canCloseSale(lead) && <button className="rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-bold text-white" onClick={() => { setLeadDialogMode('sale'); setSelectedLead(lead) }} type="button">Close Sale</button>}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                  {pageLeads.length === 0 && (
                    <tr>
                      <td className="px-5 py-12 text-center text-sm text-stone-500" colSpan="8">
                        {invalidRange ? (
                          'Choose a valid date range to view leads.'
                        ) : trimmedSearch ? (
                          <div className="space-y-3">
                            <p className="font-bold text-stone-900">No assigned leads match &ldquo;{trimmedSearch}&rdquo;</p>
                            <p className="text-xs text-stone-500">Check the client name or phone number, or clear the search to see all assigned leads.</p>
                            <button className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-300" onClick={clearSearch} type="button">Clear search</button>
                          </div>
                        ) : followUpQuickFilter === 'overdue' ? (
                          <div className="space-y-3">
                            <p className="font-bold text-stone-900">No overdue follow-ups</p>
                            <p className="text-xs text-stone-500">All caught up! None of your scheduled follow-ups are overdue right now.</p>
                            <button className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-300" onClick={() => selectLeadQueue('followUps', { scroll: false })} type="button">Show all follow-ups</button>
                          </div>
                        ) : followUpQuickFilter === 'dueToday' ? (
                          <div className="space-y-3">
                            <p className="font-bold text-stone-900">No follow-ups due today</p>
                            <p className="text-xs text-stone-500">You have no scheduled follow-up calls for today.</p>
                            <button className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-300" onClick={() => selectLeadQueue('followUps', { scroll: false })} type="button">Show all follow-ups</button>
                          </div>
                        ) : (
                          'No leads match this list and filters. Try another date range, project, or the All Leads tab.'
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <LeadPagination pagination={pagination} onPageChange={setPage} loading={loading} />
          </div>
          </>
        )}
      </div>}
      {!locked && <nav className="assistant-mobile-nav border-t border-stone-200 bg-white" aria-label="Assistant quick navigation">
        {[['new', 'New leads'], ['followUps', 'Follow-ups'], ['all', 'All leads']].map(([key, label]) => <button aria-pressed={!arrivalSummary && activeList === key} className={`text-xs font-bold ${!arrivalSummary && activeList === key ? 'bg-amber-100 text-amber-900' : 'text-stone-600'}`} key={key} type="button" onClick={() => selectLeadQueue(key, { scroll: true, resetFilters: true })}><span className="block text-base">{key === 'new' ? newLeads.length : key === 'followUps' ? followUps.length : leads.length}</span><span>{label}</span></button>)}
        <button className="bg-amber-400 text-sm font-bold text-stone-950" type="button" onClick={() => setAddLeadOpen(true)}>+ Add lead</button>
      </nav>}
      {bulkLeads && <BulkLeadStatusModal leads={bulkLeads} defaultCommission={crmSettings.defaultCommissionPercent} onClose={() => setBulkLeads(null)} onUpdated={handleBulkUpdated} />}
      {showStaleList && <StaleLeadLock onClose={locked ? undefined : () => setStaleListOpen(false)} pausedUntil={locked ? null : staleLock.pausedUntil} days={staleLock.days} leads={staleLock.leads} onPage={setStalePage} page={staleLock.page} pageSize={staleLock.pageSize} pages={staleLock.pages} total={staleLock.total} waitingLeads={waitingNewLeads} waitingTotal={newLeads.length} onCall={remindAfterCall} onLogout={onLogout} onOpen={(lead, mode) => { setLeadDialogMode(mode); setSelectedLead(lead) }} startCount={staleLock.startCount} userName={user?.name?.split(' ')[0]} />}
      <LeadDetailsModal key={`${selectedLead?.id || ''}:${leadDialogMode}`} assistantMode defaultCommission={crmSettings.defaultCommissionPercent} mode={leadDialogMode} lead={selectedLead} onClose={() => { setSelectedLead(null); setLeadDialogMode('details') }} onUpdated={updated} onRequestUpdate={() => setLeadDialogMode('update')} onCall={remindAfterCall} />
      {callReminderLead && !(selectedLead?.id === callReminderLead.id && leadDialogMode === 'update') && (
        <section className="assistant-call-reminder fixed bottom-4 left-4 right-4 z-[60] rounded-2xl border border-amber-200 bg-white p-4 shadow-2xl sm:left-auto sm:w-96" aria-label="Call update reminder">
          <div role="status">
            <p className="text-sm font-bold text-stone-950">Update lead after your call</p>
            <p className="mt-1 text-sm leading-6 text-stone-600">{callReminderLead.name}: Please record what was discussed, or note if the client did not answer.</p>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button className="rounded-lg px-3 py-2 text-xs font-bold text-stone-600" onClick={() => { setCallReminderLeadId(''); setPendingCall(null) }} type="button">Later</button>
            <button className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-white hover:bg-amber-500" onClick={() => { setLeadDialogMode('update'); setSelectedLead(callReminderLead); setCallReminderLeadId(''); setPendingCall(null) }} type="button">Update Lead</button>
          </div>
        </section>
      )}
    </main>
  )
}

export default AssistantDashboard
