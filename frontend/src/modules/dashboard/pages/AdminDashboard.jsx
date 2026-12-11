import SalesOverview from '../components/SalesOverview'
import { isScheduledLead, isLeadActivity } from '../../leads/workflow'
import { useCallback, useEffect, useRef, useState } from 'react'
import ThemeToggle from '../../../Components/ThemeToggle'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import ProjectsPage from '../../projects/pages/ProjectsPage'
import LeadsPage from '../../leads/pages/LeadsPage'
import FollowUpsPage from '../../leads/pages/FollowUpsPage'
import LeadActivityPage from '../../leads/pages/LeadActivityPage'
import ReportsPage from '../../reports/pages/ReportsPage'
import TeamPage from '../../users/pages/TeamPage'
import SettingsPage from '../../settings/pages/SettingsPage'
import ArchivedLeadsPage from '../../leads/pages/ArchivedLeadsPage'
import { getAssistants, getLeads, getProjects, getSettings } from '../../../services/crmApi'
import LeadDetailsModal from '../../leads/components/LeadDetailsModal'
import NewLeadModal from '../../leads/components/NewLeadModal'
import { useBranding } from '../../../context/BrandingContext'
import BrandLogo from '../../../Components/BrandLogo'
import SecurityPage from '../../security/pages/SecurityPage'
import useDailyLeadSummary from '../../../hooks/useDailyLeadSummary'
import useLeadArrivals from '../../../hooks/useLeadArrivals'
import DeviceNotificationPrompt from '../../../Components/DeviceNotificationPrompt'
import { leadInitials, statusTone } from '../../leads/leadDisplay'
import useLeadRealtimeNotification from '../../../hooks/useLeadRealtimeNotification'

const navigation = [
  { label: 'Dashboard', icon: 'grid', path: '/', group: 'Overview' },
  { label: 'Reports', icon: 'chart', path: '/reports', group: 'Overview' },
  { label: 'Leads', icon: 'users', path: '/leads', group: 'Leads' },
  { label: 'Follow-ups', icon: 'calendar', path: '/follow-ups', group: 'Leads' },
  { label: 'Lead Activity', icon: 'activity', path: '/pipeline', group: 'Leads' },
  { label: 'Archived', icon: 'archive', path: '/archived-leads', group: 'Leads' },
  { label: 'Projects', icon: 'building', path: '/projects', group: 'Manage' },
  { label: 'Team', icon: 'team', path: '/team', group: 'Manage' },
  { label: 'Security', icon: 'shield', path: '/security', group: 'Manage' },
]
const navigationGroups = ['Overview', 'Leads', 'Manage']
const settingsNavigation = { label: 'Settings', icon: 'settings', path: '/settings' }

const iconPaths = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  building: <><path d="M3 21h18M5 21V5l7-3 7 3v16M9 9h2m2 0h2m-6 4h2m2 0h2m-6 4h2m2 0h2" /></>,
  home: <><path d="m3 11 9-8 9 8" /><path d="M5 10v11h14V10M9 21v-6h6v6" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18" /></>,
  briefcase: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2" /></>,
  team: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2" /><path d="M3 21v-2a6 6 0 0 1 12 0v2M15 16a4 4 0 0 1 6 3.5V21" /></>,
  chart: <><path d="M4 19V9M10 19V5M16 19v-7M22 19H2" /></>,
  activity: <><path d="M22 12h-4l-3 8L9 4l-3 8H2" /></>,
  archive: <><rect x="3" y="4" width="18" height="5" rx="1.5" /><path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  logout: <><path d="M15 17l5-5-5-5M20 12H9M12 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.5" /></>,
  shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1 1.55V21h-4v-.08a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3v-4h.08a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3h4v.08a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.55 1H21v4h-.08a1.7 1.7 0 0 0-1.52 1Z" /></>,
}

function Icon({ name, className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {iconPaths[name]}
    </svg>
  )
}

function StatCard({ title, value, change, icon, detail, positive = true }) {
  return (
    <article className="crm-stat-card group rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex items-start justify-between">
        <div className="grid h-11 w-11 place-items-center rounded-xl bg-amber-50 text-amber-700">
          <Icon name={icon} />
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${positive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
          {change}
        </span>
      </div>
      <p className="mt-5 text-sm font-medium text-stone-500">{title}</p>
      <p className="mt-1 text-3xl font-bold tracking-tight text-stone-950">{value}</p>
      <p className="mt-2 text-xs text-stone-400">{detail}</p>
    </article>
  )
}

function AdminDashboard({ user, onLogout, onUserUpdated }) {
  const { branding } = useBranding()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [projectExpanded, setProjectExpanded] = useState(false)
  const [dashboardProjects, setDashboardProjects] = useState([])
  const [dashboardLeads, setDashboardLeads] = useState([])
  const [dashboardAssistants, setDashboardAssistants] = useState([])
  const [selectedLead, setSelectedLead] = useState(null)
  const [newLeadOpen, setNewLeadOpen] = useState(false)
  const [leadRefreshKey, setLeadRefreshKey] = useState(0)
  const [salesTimeframe, setSalesTimeframe] = useState('6months')
  const [adminSettings, setAdminSettings] = useState({ notifySaleClosed: true })
  const [saleClosedAlert, setSaleClosedAlert] = useState(null)
  const [newLeadAlert, setNewLeadAlert] = useState(null)
  const { alert: dailyLeadAlert, dismissAlert: dismissDailyLeadAlert, recordVisit: recordDailyLeadVisit } = useDailyLeadSummary(user?.id, 'admin')
  const [notifications, setNotifications] = useState([])
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [topSearch, setTopSearch] = useState('')
  const knownClosedLeadIds = useRef(new Set())
  const recordLeadArrivals = useLeadArrivals(user?.id, 'admin')
  const knownFollowUpDueCount = useRef(0)
  const knownOverdueCount = useRef(0)
  const hasLoadedClosedLeads = useRef(false)
  const location = useLocation()
  const navigate = useNavigate()
  const visibleProjects = projectExpanded ? dashboardProjects : dashboardProjects.slice(0, 4)
  const isDashboardHome = location.pathname === '/'
  const activeModule = [...navigation, settingsNavigation].find((item) => item.path === location.pathname)
  const pendingFollowUps = dashboardLeads.filter(isScheduledLead)
  const overdueFollowUpCount = pendingFollowUps.filter((lead) => new Date(lead.followUpAt) < new Date()).length
  const followUpsDueToday = pendingFollowUps.filter((lead) => new Date(lead.followUpAt).toDateString() === new Date().toDateString()).length
  const closedLeads = dashboardLeads.filter((lead) => lead.status === 'Sale Closed')
  const overallCloseRate = dashboardLeads.length ? Math.round((closedLeads.length / dashboardLeads.length) * 100) : 0
  const selectedReceivedDate = new URLSearchParams(location.search).get('date') || ''
  const now = new Date()
  const greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening'
  const todayKey = now.toLocaleDateString('en-CA')
  const todayLabel = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const newLeadsToday = dashboardLeads.filter((lead) => new Date(lead.createdAt).toDateString() === now.toDateString()).length
  const adminName = user?.name || 'Admin'
  const adminInitials = adminName.split(' ').filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'A'
  const submitTopSearch = (event) => {
    event.preventDefault()
    const query = topSearch.trim()
    navigate(query ? `/leads?q=${encodeURIComponent(query)}` : '/leads')
    setTopSearch('')
  }

  const monthsCount = salesTimeframe === 'year' ? 12 : 6
  const monthlyLeadData = Array.from({ length: monthsCount }, (_, index) => {
    const date = new Date()
    date.setDate(1)
    date.setMonth(salesTimeframe === 'year' ? index : date.getMonth() - (monthsCount - 1 - index))
    const monthLeads = dashboardLeads.filter((lead) => {
      const received = new Date(lead.createdAt)
      return received.getMonth() === date.getMonth() && received.getFullYear() === date.getFullYear()
    })
    const count = monthLeads.length
    const closed = monthLeads.filter((lead) => lead.status === 'Sale Closed').length
    const rate = count ? Math.round((closed / count) * 100) : 0
    return {
      label: date.toLocaleDateString(undefined, { month: 'short' }),
      fullLabel: date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      count,
      closed,
      rate,
      isCurrentMonth: date.getMonth() === new Date().getMonth() && date.getFullYear() === new Date().getFullYear(),
    }
  })
  const assistantPerformance = dashboardAssistants.map((assistant) => {
    const assigned = dashboardLeads.filter((lead) => lead.assignedTo === assistant.id)
    const closed = assigned.filter((lead) => lead.status === 'Sale Closed').length
    return {
      ...assistant,
      leads: assigned.length,
      closed,
      rate: assigned.length ? Math.round((closed / assigned.length) * 100) : 0,
      initials: assistant.name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase(),
    }
  }).sort((first, second) => second.closed - first.closed || second.leads - first.leads)
  const assistantNames = Object.fromEntries(dashboardAssistants.map((assistant) => [assistant.id, assistant.name]))
  const navigationBadges = {
    '/leads': dashboardLeads.length,
    '/pipeline': dashboardLeads.filter(isLeadActivity).length,
    '/follow-ups': dashboardLeads.filter(isScheduledLead).length,
  }

  const handleNotificationClick = (notification) => {
    setNotificationsOpen(false)
    const targetLeadId = String(notification.lead?.id || notification.lead?._id || '')
    setNotifications((current) => current.filter((item) => {
      if (item.id === notification.id) return false
      const itemLeadId = String(item.lead?.id || item.lead?._id || '')
      if (targetLeadId && itemLeadId === targetLeadId) return false
      return true
    }))
    if (notification.type === 'daily-leads') {
      dismissDailyLeadAlert()
      navigate(notification.url)
      return
    }
    if (notification.lead) {
      if (
        notification.type === 'follow-up-due' ||
        notification.type === 'follow-up-overdue' ||
        notification.type === 'follow_up_due' ||
        notification.type === 'follow_up_overdue'
      ) {
        navigate('/follow-ups')
      } else {
        navigate('/leads')
      }
      setSelectedLead(notification.lead)
    }
  }

  const toggleNotifications = async () => {
    setNotificationsOpen((current) => !current)
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      await Notification.requestPermission()
    }
  }

  const refreshDashboard = useCallback(() => (
    Promise.all([getProjects(), getLeads(), getAssistants(), getSettings()])
      .then(([projectData, leadData, assistantData, settingsData]) => {
        const newArrivals = recordLeadArrivals(leadData.leads)
        const dailySummary = recordDailyLeadVisit(leadData.leads, settingsData.settings.timezone)
        if (dailySummary) setNotifications((current) => [dailySummary, ...current.filter((item) => item.type !== 'daily-leads')])
        const colors = ['from-amber-300 to-amber-600', 'from-orange-300 to-orange-600', 'from-yellow-200 to-yellow-600', 'from-stone-300 to-stone-600', 'from-lime-200 to-amber-500']
        setDashboardProjects(projectData.projects.map((project, index) => ({
          ...project,
          leads: leadData.leads.filter((lead) => lead.projectId === project.id).length,
          sold: leadData.leads.filter((lead) => lead.projectId === project.id && lead.status === 'Sale Closed').length,
          progress: (() => {
            const projectLeads = leadData.leads.filter((lead) => lead.projectId === project.id)
            const projectClosed = projectLeads.filter((lead) => lead.status === 'Sale Closed').length
            return projectLeads.length ? Math.round((projectClosed / projectLeads.length) * 100) : 0
          })(),
          color: colors[index % colors.length],
        })).sort((first, second) => second.leads - first.leads))
        if (!dailySummary) {
          const newWebsiteLead = newArrivals[0]
          if (newWebsiteLead) {
            setNewLeadAlert(newWebsiteLead)
            setNotifications((current) => {
              const leadId = String(newWebsiteLead.id || newWebsiteLead._id || '')
              const alreadyExists = current.some((item) => {
                const itemLeadId = String(item.lead?.id || item.lead?._id || '')
                return (leadId && itemLeadId === leadId) || item.id === `new-lead-${leadId}` || item.id === `lead-${leadId}` || item.id.includes(leadId)
              })
              if (alreadyExists) return current
              return [
                {
                  id: `new-lead-${leadId}`,
                  title: 'New lead',
                  message: `${newWebsiteLead.name} · ${newWebsiteLead.projectName}`,
                  lead: newWebsiteLead,
                  type: 'new-lead',
                },
                ...current,
              ]
            })
          }
        }

        const currentClosedLeads = leadData.leads.filter((lead) => lead.status === 'Sale Closed')
        if (hasLoadedClosedLeads.current && settingsData.settings.notifySaleClosed !== false) {
          const newlyClosed = currentClosedLeads.find((lead) => !knownClosedLeadIds.current.has(lead.id))
          if (newlyClosed) {
            setSaleClosedAlert(newlyClosed)
            setNotifications((current) => [
              {
                id: `sale-closed-${newlyClosed.id}`,
                title: 'Sale closed',
                message: `${newlyClosed.name} · ${newlyClosed.projectName} has been marked as sold`,
                lead: newlyClosed,
                type: 'sale-closed',
              },
              ...current.filter((item) => item.id !== `sale-closed-${newlyClosed.id}`),
            ])
          }
        }

        const dueTodayLeads = leadData.leads.filter((lead) => {
          const followUpAt = lead.followUpAt ? new Date(lead.followUpAt) : null
          return isScheduledLead(lead) && followUpAt >= new Date() && followUpAt.toDateString() === new Date().toDateString()
        })
        if (settingsData.settings.notifyFollowUpDue !== false && dueTodayLeads.length > knownFollowUpDueCount.current) {
          setNotifications((current) => [
            ...dueTodayLeads.map((lead) => ({
              id: `follow-up-due-${lead.id}-${lead.followUpAt}`,
              title: `Follow-up due: ${lead.name}`,
              message: `${lead.projectName} · ${new Date(lead.followUpAt).toLocaleString()}`,
              lead,
              type: 'follow-up-due',
            })).filter((notification) => !current.some((item) => item.id === notification.id)),
            ...current,
          ])
        }
        knownFollowUpDueCount.current = dueTodayLeads.length

        const overdueLeads = leadData.leads.filter((lead) => {
          const followUpAt = lead.followUpAt ? new Date(lead.followUpAt) : null
          return isScheduledLead(lead) && followUpAt < new Date()
        })
        if (settingsData.settings.notifyOverdue !== false && overdueLeads.length > knownOverdueCount.current) {
          setNotifications((current) => [
            ...overdueLeads.map((lead) => ({
              id: `follow-up-overdue-${lead.id}-${lead.followUpAt}`,
              title: `Follow-up overdue: ${lead.name}`,
              message: `${lead.projectName} · ${new Date(lead.followUpAt).toLocaleString()}`,
              lead,
              type: 'follow-up-overdue',
            })).filter((notification) => !current.some((item) => item.id === notification.id)),
            ...current,
          ])
        }
        knownOverdueCount.current = overdueLeads.length

        knownClosedLeadIds.current = new Set(currentClosedLeads.map((lead) => lead.id))
        hasLoadedClosedLeads.current = true
        setDashboardLeads(leadData.leads)
        setDashboardAssistants(assistantData.users.filter((assistant) => assistant.isActive))
        setAdminSettings(settingsData.settings)
        return leadData.leads
      })
      .catch(() => {
        // Individual modules show API errors; dashboard keeps its safe empty state.
      })
  ), [recordDailyLeadVisit, recordLeadArrivals])

  useEffect(() => {
    refreshDashboard()
    const interval = window.setInterval(refreshDashboard, 10000)
    window.addEventListener('focus', refreshDashboard)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshDashboard)
    }
  }, [refreshDashboard])

  useEffect(() => {
    if (!saleClosedAlert) return undefined
    const timeout = window.setTimeout(() => setSaleClosedAlert(null), 10000)
    return () => window.clearTimeout(timeout)
  }, [saleClosedAlert])

  useEffect(() => {
    if (!newLeadAlert) return undefined
    const timeout = window.setTimeout(() => setNewLeadAlert(null), 10000)
    return () => window.clearTimeout(timeout)
  }, [newLeadAlert])

  const handleRealtimeNotification = useCallback((data) => {
    if (data.lead) {
      const leadId = String(data.lead.id || data.lead._id || '')
      setNotifications((current) => [
        {
          id: data.id || `lead-${leadId}-${Date.now()}`,
          title: data.title || 'Lead notification',
          message: data.body || `${data.lead.name} · ${data.lead.projectName}`,
          lead: data.lead,
          type: data.type,
        },
        ...current.filter((item) => {
          const itemLeadId = String(item.lead?.id || item.lead?._id || '')
          if (leadId && itemLeadId === leadId) return false
          if (leadId && (item.id === `new-lead-${leadId}` || item.id === `lead-${leadId}` || item.id.includes(leadId))) return false
          if (data.id && item.id === data.id) return false
          return true
        }),
      ])
    }
    refreshDashboard()
  }, [refreshDashboard])

  const handleNotificationClickFromSw = useCallback((data) => {
    if (data.url) {
      navigate(data.url)
    }
    if (data.lead) {
      if (data.type === 'follow_up_due' || data.type === 'follow_up_overdue') {
        navigate('/follow-ups')
      } else if (data.type === 'new_lead' || data.type === 'lead_assigned') {
        navigate('/leads')
      }
      setSelectedLead(data.lead)
    }
  }, [navigate])

  useLeadRealtimeNotification({
    role: 'admin',
    userId: user?.id,
    onNotification: handleRealtimeNotification,
    onNotificationClick: handleNotificationClickFromSw,
  })

  const handleLeadUpdated = (updatedLead) => {
    setDashboardLeads((current) => current.map((lead) => lead.id === updatedLead.id ? updatedLead : lead))
    setSelectedLead(updatedLead)
  }

  const syncLeadUpdated = (updatedLead) => {
    setDashboardLeads((current) => updatedLead.archivedAt ? current.filter((lead) => lead.id !== updatedLead.id) : current.map((lead) => lead.id === updatedLead.id ? updatedLead : lead))
  }

  const handleLeadCreated = async () => {
    const leads = await refreshDashboard()
    setLeadRefreshKey((current) => current + 1)
    return leads
  }

  const handleReceivedDateChange = (event) => {
    const date = event.target.value
    if (date) navigate(`/leads?date=${encodeURIComponent(date)}`)
  }

  const showAllLeadResults = () => navigate('/leads')

  const pipelineStatuses = [
    ['New', 'bg-amber-400'],
    ['No Answer', 'bg-sky-400'],
    ['Call Disconnected', 'bg-violet-400'],
    ['Already in Contact', 'bg-cyan-500'],
    ['Contacted', 'bg-yellow-600'],
    ['Follow-up', 'bg-blue-500'],
    ['Qualified', 'bg-stone-400'],
    ['Negotiation', 'bg-orange-700'],
    ['Sale Closed', 'bg-emerald-500'],
    ['Lost', 'bg-rose-500'],
  ]

  return (
    <div className="crm-theme min-h-screen bg-[#f7f6f2] text-stone-900">
      {sidebarOpen && <button className="fixed inset-0 z-30 bg-stone-950/50 lg:hidden" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}

      <aside className={`print:hidden fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-[#171714] text-stone-300 transition-transform duration-300 lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-20 items-center gap-3 border-b border-white/10 px-7">
          <BrandLogo branding={branding} className="h-10 w-10 rounded-xl bg-white p-1" fallback={<Icon name="building" className="h-5 w-5" />} fallbackClassName="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-yellow-300 to-amber-600 text-stone-950 shadow-lg shadow-amber-500/20" />
          <div>
            <p className="truncate font-bold tracking-tight text-white">{branding.companyName}</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-400">Admin CRM</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-4 py-6">
          {navigationGroups.map((group, groupIndex) => (
          <div key={group}>
          <p className={`mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-stone-600 ${groupIndex ? 'mt-6' : ''}`}>{group}</p>
          <div className="space-y-1">
            {navigation.filter((item) => item.group === group).map((item) => (
              <NavLink
                key={item.label}
                to={item.path}
                end={item.path === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) => `flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium transition ${isActive ? 'bg-amber-400 text-stone-950 shadow-lg shadow-amber-500/10' : 'text-stone-400 hover:bg-white/5 hover:text-white'}`}
              >
                {({ isActive }) => (
                  <>
                    <Icon name={item.icon} className="h-[18px] w-[18px]" />
                    <span className="flex-1 text-left">{item.label}</span>
                    {navigationBadges[item.path] !== undefined && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${isActive ? 'bg-stone-950 text-white' : 'bg-white/10 text-stone-300'}`}>{navigationBadges[item.path]}</span>}
                  </>
                )}
              </NavLink>
            ))}
          </div>
          </div>
          ))}

          <p className="mb-2 mt-6 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-stone-600">System</p>
          <NavLink className={({ isActive }) => `flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium transition ${isActive ? 'bg-amber-400 text-stone-950' : 'text-stone-400 hover:bg-white/5 hover:text-white'}`} onClick={() => setSidebarOpen(false)} to="/settings">
            <Icon name="settings" className="h-[18px] w-[18px]" />
            Settings
          </NavLink>
        </nav>

        <div className="m-4 rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="flex items-center gap-3">
            <div className="crm-profile-avatar grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-sm font-bold">{adminInitials}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{adminName}</p>
              <p className="truncate text-xs text-stone-500">Administrator</p>
            </div>
            <button aria-label="Logout" title="Logout" onClick={onLogout} className="grid h-9 w-9 place-items-center rounded-xl text-stone-500 transition hover:bg-white/10 hover:text-white" type="button">
              <Icon name="logout" className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>
      </aside>

      <div className="print:pl-0 lg:pl-72">
        {newLeadAlert && (
          <button className="fixed right-5 top-24 z-50 max-w-sm rounded-2xl border border-amber-300 bg-amber-50 p-4 text-left shadow-xl" onClick={() => { setSelectedLead(newLeadAlert); setNewLeadAlert(null) }} type="button">
            <span className="block text-sm font-bold text-amber-950">New lead received!</span>
            <span className="mt-1 block text-xs text-amber-800">{newLeadAlert.name} · {newLeadAlert.projectName} · {newLeadAlert.phone}</span>
          </button>
        )}
        {saleClosedAlert && adminSettings.notifySaleClosed !== false && (
          <button className="fixed right-5 top-24 z-50 max-w-sm rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-left shadow-xl" onClick={() => { setSelectedLead(saleClosedAlert); setSaleClosedAlert(null) }} type="button">
            <span className="block text-sm font-bold text-emerald-950">Sale closed!</span>
            <span className="mt-1 block text-xs text-emerald-800">{saleClosedAlert.name} · {saleClosedAlert.projectName} · Closed by {saleClosedAlert.saleClosedByName || 'team member'}</span>
          </button>
        )}
        <header className="crm-topbar print:hidden sticky top-0 z-20 flex h-20 items-center justify-between border-b border-stone-200/80 bg-[#f7f6f2]/90 px-4 backdrop-blur-xl sm:px-7 lg:px-9">
          <div className="flex items-center gap-4">
            <button className="grid h-10 w-10 place-items-center rounded-xl border border-stone-200 bg-white lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open navigation">
              <span className="text-xl">☰</span>
            </button>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-stone-950 sm:text-2xl">
                {isDashboardHome ? 'Dashboard' : activeModule?.label || 'Admin CRM'}
              </h1>
              <p className="hidden text-xs text-stone-500 sm:block">
                {isDashboardHome ? `${branding.companyName} · live overview` : `Manage your ${activeModule?.label.toLowerCase() || 'workspace'} from here.`}
              </p>
            </div>
          </div>
          <form className="crm-top-search mx-4 hidden max-w-md flex-1 items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 lg:flex" onSubmit={submitTopSearch} role="search">
            <Icon name="search" className="h-4 w-4 shrink-0 text-stone-400" />
            <input aria-label="Search leads" className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none" onChange={(event) => setTopSearch(event.target.value)} placeholder="Search leads by name, phone or project…" value={topSearch} />
            <kbd className="hidden rounded-md border border-stone-200 px-1.5 py-0.5 text-[10px] font-semibold text-stone-400 xl:block">Enter</kbd>
          </form>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <label className="hidden items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 shadow-sm transition hover:border-amber-300 sm:flex">
              <Icon name="calendar" className="h-4 w-4 shrink-0" />
              <span className="sr-only">Filter leads by received date</span>
              <input aria-label="Filter leads by received date" className="bg-transparent text-xs font-semibold outline-none" onChange={handleReceivedDateChange} type="date" value={selectedReceivedDate} />
            </label>
            {selectedReceivedDate && <button className="hidden rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800 sm:block" onClick={showAllLeadResults} type="button">All results</button>}
            <div className="relative">
              <button
                className="relative grid h-10 w-10 place-items-center rounded-xl border border-stone-200 bg-white text-stone-600 shadow-sm"
                aria-label="Notifications"
                type="button"
                onClick={toggleNotifications}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
                {notifications.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">
                    {notifications.length}
                  </span>
                )}
              </button>
              {notificationsOpen && (
                <div className="absolute right-0 top-full z-30 mt-2 w-80 overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-xl">
                  <div className="border-b border-stone-100 px-4 py-3 text-sm font-semibold text-stone-900">Notifications</div>
                  <div className="max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-sm text-stone-500">No new notifications</div>
                    ) : notifications.map((notification) => (
                      <button
                        key={notification.id}
                        type="button"
                        onClick={() => handleNotificationClick(notification)}
                        className="w-full text-left px-4 py-3 hover:bg-stone-50"
                      >
                        <p className="text-sm font-semibold text-stone-950">{notification.title}</p>
                        <p className="mt-1 text-xs text-stone-500">{notification.message}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button className="hidden rounded-xl bg-stone-950 px-4 py-2.5 text-xs font-bold text-white shadow-lg transition hover:bg-amber-500 hover:text-stone-950 sm:block" onClick={() => setNewLeadOpen(true)}>+ Add New Lead</button>
          </div>
        </header>

        <main className="print:p-0 p-4 sm:p-7 lg:p-9">
          {dailyLeadAlert && (
            <section className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 p-4" aria-label="Daily lead summary">
              <div role="status"><p className="text-base font-bold text-amber-950">{dailyLeadAlert.title}</p><p className="mt-1 text-sm text-amber-800">{dailyLeadAlert.message}</p></div>
              <div className="flex gap-2">
                <button className="rounded-lg px-3 py-2 text-xs font-bold text-stone-600" onClick={() => dismissDailyLeadAlert()} type="button">Dismiss</button>
                <button className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-white" onClick={() => handleNotificationClick(dailyLeadAlert)} type="button">View Leads</button>
              </div>
            </section>
          )}
          <DeviceNotificationPrompt role="admin" userId={user?.id} />
          {!isDashboardHome ? (
            location.pathname === '/projects'
              ? <ProjectsPage onProjectsChanged={refreshDashboard} />
              : location.pathname === '/leads'
                ? <LeadsPage onLeadUpdated={syncLeadUpdated} refreshKey={leadRefreshKey} />
                : location.pathname === '/archived-leads'
                  ? <ArchivedLeadsPage />
                : location.pathname === '/follow-ups'
                  ? <FollowUpsPage onLeadUpdated={syncLeadUpdated} />
                  : location.pathname === '/pipeline'
                    ? <LeadActivityPage onLeadUpdated={syncLeadUpdated} />
                    : location.pathname === '/reports'
                      ? <ReportsPage />
                      : location.pathname === '/security'
                        ? <SecurityPage />
                      : location.pathname === '/team'
                        ? <TeamPage />
                        : location.pathname === '/settings'
                          ? <SettingsPage onSaved={setAdminSettings} user={user} onUserUpdated={onUserUpdated} />
                : <ModulePlaceholder module={activeModule} />
          ) : (
            <>
          <section className="crm-hero mb-7" aria-label="Today at a glance">
            <div className="crm-hero-copy">
              <p className="crm-hero-date">{todayLabel}</p>
              <h2>{greeting}, {adminName}</h2>
              <p className="crm-hero-sub">Here is your business today across {dashboardProjects.length} project{dashboardProjects.length === 1 ? '' : 's'}.</p>
              <div className="crm-hero-stats">
                <button onClick={() => navigate(`/leads?date=${todayKey}`)} type="button"><b>{newLeadsToday}</b><span>New today</span></button>
                <button onClick={() => navigate('/follow-ups?due=today')} type="button"><b>{followUpsDueToday}</b><span>Follow-ups due</span></button>
                <button className={overdueFollowUpCount ? 'is-alert' : ''} onClick={() => navigate('/follow-ups?due=overdue')} type="button"><b>{overdueFollowUpCount}</b><span>Overdue</span></button>
                <button onClick={() => navigate('/reports')} type="button"><b>{overallCloseRate}%</b><span>Close rate</span></button>
              </div>
            </div>
            <div className="crm-hero-actions">
              <button className="crm-hero-primary" onClick={() => setNewLeadOpen(true)} type="button"><Icon name="plus" className="h-4 w-4" /> Add new lead</button>
              <button onClick={() => navigate('/follow-ups?due=today')} type="button"><Icon name="calendar" className="h-4 w-4" /> Today’s follow-ups</button>
              <button onClick={() => navigate('/reports')} type="button"><Icon name="chart" className="h-4 w-4" /> Reports</button>
            </div>
          </section>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Total Leads" value={dashboardLeads.length} change="Live" icon="users" detail="Submitted through CRM forms" />
            <StatCard title="Active Projects" value={dashboardProjects.length} change="Live" icon="building" detail="With automatic CRM forms" />
            <StatCard title="Closed Leads" value={closedLeads.length} change={`${overallCloseRate}%`} icon="briefcase" detail="Close rate across all CRM leads" />
            <StatCard title="Pending Follow-ups" value={pendingFollowUps.length} change="Live" icon="calendar" detail={`${followUpsDueToday} due today · ${overdueFollowUpCount} overdue`} positive={overdueFollowUpCount === 0} />
          </section>

          <section className="mt-7 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
            <SalesOverview months={monthlyLeadData} timeframe={salesTimeframe} onTimeframeChange={setSalesTimeframe} />

            <article className="rounded-2xl bg-[#171714] p-6 text-white shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold">Lead pipeline</h2>
                  <p className="mt-1 text-xs text-stone-500">Current lead distribution</p>
                </div>
                <span className="text-xs font-semibold text-amber-400">{dashboardLeads.length} total</span>
              </div>
              <div className="mt-7 space-y-5">
                {pipelineStatuses.map(([label, color]) => {
                  const count = dashboardLeads.filter((lead) => lead.status === label).length
                  const width = dashboardLeads.length ? Math.max((count / dashboardLeads.length) * 100, count ? 5 : 0) : 0
                  return (
                  <button className="block w-full text-left" key={label} onClick={() => navigate('/leads')} type="button">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="text-stone-300">{label}</span>
                      <span className="font-bold text-white">{count}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className={`h-full rounded-full ${color}`} style={{ width: `${width}%` }} />
                    </div>
                  </button>
                )})}
              </div>
            </article>
          </section>

          <section className="mt-7">
            <div className="mb-4 flex items-end justify-between">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-stone-950">Active projects</h2>
                <p className="mt-1 text-xs text-stone-500">Monitor inventory, leads and sales across all projects.</p>
              </div>
              <button onClick={() => setProjectExpanded((current) => !current)} className="cursor-pointer text-xs font-bold text-amber-700 hover:text-stone-950">
                {projectExpanded ? 'Show less' : `View all ${dashboardProjects.length}`} →
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {visibleProjects.map((project, index) => (
                <button key={project.name} className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white text-left shadow-sm transition hover:-translate-y-1 hover:shadow-xl" onClick={() => navigate(`/leads?project=${project.id}`)} type="button">
                  <div className={`relative h-24 bg-gradient-to-br ${project.color}`}>
                    <div className="absolute inset-0 opacity-15" style={{ backgroundImage: 'linear-gradient(30deg, #000 12%, transparent 12.5%, transparent 87%, #000 87.5%, #000), linear-gradient(150deg, #000 12%, transparent 12.5%, transparent 87%, #000 87.5%, #000)' }} />
                    <span className="absolute left-4 top-4 rounded-full bg-stone-950/80 px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest text-white">Active</span>
                    <span className="absolute bottom-3 right-4 text-4xl font-black text-white/35">0{index + 1}</span>
                  </div>
                  <div className="p-4">
                    <h3 className="font-bold text-stone-950">{project.name}</h3>
                    <p className="mt-1 flex items-center gap-1 text-xs text-stone-500"><span>⌖</span> {project.location}</p>
                    <div className="mt-4 flex justify-between border-t border-stone-100 pt-3 text-xs">
                      <span className="text-stone-500"><b className="text-stone-900">{project.leads}</b> Leads</span>
                      <span className="text-stone-500"><b className="text-stone-900">{project.sold}</b> Sold</span>
                    </div>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-stone-100">
                      <div className="h-full rounded-full bg-amber-500" style={{ width: `${project.progress}%` }} />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="mt-7 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
            <article className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-stone-100 p-5 sm:px-6">
                <div>
                  <h2 className="text-lg font-bold text-stone-950">Recent leads</h2>
                  <p className="mt-1 text-xs text-stone-500">Latest inquiries from all sources</p>
                </div>
                <button className="text-xs font-bold text-amber-700" onClick={() => navigate('/leads')}>View all →</button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left">
                  <thead className="bg-stone-50 text-[10px] uppercase tracking-wider text-stone-400">
                    <tr><th className="px-6 py-3 font-bold">Lead</th><th className="px-4 py-3 font-bold">Project</th><th className="px-4 py-3 font-bold">Assigned to</th><th className="px-4 py-3 font-bold">Status</th><th className="px-4 py-3 font-bold">Received</th></tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {dashboardLeads.slice(0, 5).map((lead) => (
                      <tr key={lead.id} className="cursor-pointer text-xs transition hover:bg-amber-50/40" onClick={() => setSelectedLead(lead)}>
                        <td className="px-6 py-4"><div className="flex items-center gap-3"><span aria-hidden="true" className={`crm-avatar crm-avatar--${statusTone(lead.status)}`}>{leadInitials(lead.name)}</span><div><p className="font-bold text-stone-900">{lead.name}</p><p className="mt-0.5 text-[10px] text-stone-400">{lead.source}</p></div></div></td>
                        <td className="px-4 py-4 font-medium text-stone-600">{lead.projectName}</td>
                        <td className="px-4 py-4 text-stone-600">{assistantNames[lead.assignedTo] || 'Unassigned'}</td>
                        <td className="px-4 py-4"><span className={`crm-status crm-status--${statusTone(lead.status)}`}>{lead.status}</span></td>
                        <td className="px-4 py-4 text-stone-400"><span className="block">{new Date(lead.createdAt).toLocaleString()}</span>{lead.metaCreatedAt && <span className="mt-1 block text-[10px] text-blue-500">Meta: {new Date(lead.metaCreatedAt).toLocaleString()}</span>}</td>
                      </tr>
                    ))}
                    {dashboardLeads.length === 0 && <tr><td colSpan="5" className="px-6 py-10 text-center text-sm text-stone-400">No CRM leads submitted yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </article>

            <article className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between">
                <div><h2 className="text-lg font-bold text-stone-950">Assistant performance</h2><p className="mt-1 text-xs text-stone-500">Live assigned workload and outcomes</p></div>
                <button className="text-xs font-bold text-amber-700" onClick={() => navigate('/team')}>Team →</button>
              </div>
              <div className="mt-5 space-y-5">
                {assistantPerformance.slice(0, 5).map((agent, index) => (
                  <div key={agent.name} className="flex items-center gap-3">
                    <span className="w-4 text-xs font-bold text-stone-300">#{index + 1}</span>
                    <div className="grid h-10 w-10 place-items-center rounded-full bg-stone-950 text-[10px] font-bold text-amber-300">{agent.initials}</div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-stone-900">{agent.name}</p>
                      <p className="truncate text-[10px] text-stone-400">{agent.leads} leads assigned</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-stone-900">{agent.closed} closed</p>
                      <p className="text-[10px] text-emerald-600">{agent.rate}% conversion</p>
                    </div>
                  </div>
                ))}
                {assistantPerformance.length === 0 && <p className="py-6 text-center text-sm text-stone-400">No active assistants yet.</p>}
              </div>
              <div className="mt-6 rounded-xl bg-amber-50 p-4">
                <p className="text-xs font-bold text-amber-900">Overall close rate</p>
                <div className="mt-2 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-amber-100"><div className="h-full rounded-full bg-amber-500" style={{ width: `${overallCloseRate}%` }} /></div>
                  <span className="text-xs font-bold text-amber-800">{overallCloseRate}%</span>
                </div>
              </div>
            </article>
          </section>
            </>
          )}
        </main>
      </div>
      <LeadDetailsModal lead={selectedLead} onClose={() => setSelectedLead(null)} onUpdated={handleLeadUpdated} />
      <NewLeadModal open={newLeadOpen} onClose={() => setNewLeadOpen(false)} onCreated={handleLeadCreated} />
    </div>
  )
}

function ModulePlaceholder({ module }) {
  if (!module) {
    return (
      <section className="grid min-h-[65vh] place-items-center rounded-2xl border border-dashed border-stone-300 bg-white">
        <div className="text-center">
          <p className="text-5xl font-black text-amber-400">404</p>
          <h2 className="mt-3 text-xl font-bold text-stone-950">Module not found</h2>
          <NavLink to="/" className="mt-4 inline-block text-sm font-bold text-amber-700">Back to dashboard →</NavLink>
        </div>
      </section>
    )
  }

  return (
    <section className="min-h-[65vh] rounded-2xl border border-stone-200/80 bg-white p-6 shadow-sm sm:p-9">
      <div className="flex flex-col gap-5 border-b border-stone-100 pb-7 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="grid h-12 w-12 place-items-center rounded-xl bg-amber-50 text-amber-700">
            <Icon name={module.icon} className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-stone-950">{module.label}</h2>
            <p className="mt-1 text-sm text-stone-500">This module&apos;s data and controls will appear here.</p>
          </div>
        </div>
        <button className="rounded-xl bg-stone-950 px-5 py-3 text-sm font-bold text-white transition hover:bg-amber-500 hover:text-stone-950">
          + Add {module.label === 'Leads' ? 'New Lead' : module.label.slice(0, -1)}
        </button>
      </div>

      <div className="grid min-h-80 place-items-center">
        <div className="max-w-md text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[#171714] text-amber-400">
            <Icon name={module.icon} className="h-8 w-8" />
          </div>
          <h3 className="mt-5 text-lg font-bold text-stone-950">{module.label} module is ready for development</h3>
          <p className="mt-2 text-sm leading-6 text-stone-500">
            Sidebar and header will remain fixed. We will build the complete {module.label.toLowerCase()} functionality inside this content area.
          </p>
        </div>
      </div>
    </section>
  )
}

export default AdminDashboard
