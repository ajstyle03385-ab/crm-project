import useIdleSession from './hooks/useIdleSession'
import { startSession, isIdle } from './services/session'
import { useCallback, useEffect, useState } from 'react'
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom'
import AdminDashboard from './modules/dashboard/pages/AdminDashboard'
import AdminLoginPage from './modules/auth/pages/AdminLoginPage'
import AdminSetupPage from './modules/auth/pages/AdminSetupPage'
import Loginpage from './Components/Loginpage/Loginpage'
import { adminLogout, getCurrentAdmin } from './services/authApi'
import PublicCRMForm from './modules/leads/pages/PublicCRMForm'
import AssistantLoginPage from './modules/assistant/pages/AssistantLoginPage'
import AssistantDashboard from './modules/assistant/pages/AssistantDashboard'
import { assistantLogout, getCurrentAssistant } from './services/authApi'
import { BrandingProvider } from './context/BrandingContext'
import { ThemeProvider } from './context/ThemeContext'

function ProtectedAdminRoute({ admin }) {
  if (!admin) return <Navigate to="/admin/login" replace />
  return admin.accountSetupCompleted ? <Outlet /> : <Navigate to="/admin/setup" replace />
}

function ProtectedAssistantRoute({ isAuthenticated }) {
  return isAuthenticated ? <Outlet /> : <Navigate to="/assistant/login" replace />
}

// Pages opened by the public (ad funnels, inquiry forms): no login check, no "verifying session" screen,
// and a staff session on the same browser can never redirect the visitor to a login page.
const isPublicPage = () => window.location.pathname.startsWith('/crm-form/')

function AppRoutes() {
  const navigate = useNavigate()
  const [publicPage] = useState(isPublicPage)
  const [admin, setAdmin] = useState(null)
  const [isCheckingSession, setIsCheckingSession] = useState(!publicPage)
  const [assistant, setAssistant] = useState(null)

  useEffect(() => {
    if (publicPage) return undefined
    let active = true
    Promise.allSettled([getCurrentAdmin(), getCurrentAssistant()])
      .then(([adminResult, assistantResult]) => {
        if (!active) return
        if (adminResult.status === 'fulfilled' && !isIdle('admin')) {
          if (!localStorage.getItem('crm:lastActivity:admin')) startSession('admin')
          setAdmin(adminResult.value.user)
        }
        if (assistantResult.status === 'fulfilled' && !isIdle('assistant')) {
          if (!localStorage.getItem('crm:lastActivity:assistant')) startSession('assistant')
          setAssistant(assistantResult.value.user)
        }
      }).finally(() => {
        if (active) setIsCheckingSession(false)
      })

    return () => {
      active = false
    }
  }, [publicPage])

  const handleAdminLogin = (user) => {
    startSession('admin')
    setAdmin(user)
    navigate(user.accountSetupCompleted ? '/' : '/admin/setup', { replace: true })
  }

  const handleAdminSetupComplete = (user) => {
    setAdmin(user)
    navigate('/settings', { replace: true })
  }

  const handleAssistantLogin = (user) => {
    startSession('assistant')
    setAssistant(user)
    navigate('/assistant', { replace: true })
  }

  const handleAssistantLogout = async () => {
    try {
      await assistantLogout()
    } finally {
      setAssistant(null)
      navigate('/assistant/login', { replace: true })
    }
  }

  const handleAdminLogout = async () => {
    try {
      await adminLogout()
    } finally {
      setAdmin(null)
      navigate('/admin/login', { replace: true })
    }
  }

  const expireAdmin = useCallback(() => {
    setAdmin(null)
    void adminLogout().catch(() => {})
    navigate('/admin/login', { replace: true })
  }, [navigate])
  const expireAssistant = useCallback(() => {
    setAssistant(null)
    void assistantLogout().catch(() => {})
    navigate('/assistant/login', { replace: true })
  }, [navigate])
  useIdleSession('admin', admin, expireAdmin, getCurrentAdmin)
  useIdleSession('assistant', assistant, expireAssistant, getCurrentAssistant)

  if (isCheckingSession) {
    return (
      <div className="crm-theme grid min-h-screen place-items-center text-sm font-semibold text-amber-700">
        Verifying secure session...
      </div>
    )
  }

  return (
    <Routes>
      <Route
        path="/admin/login"
        element={
          admin
            ? <Navigate to={admin.accountSetupCompleted ? '/' : '/admin/setup'} replace />
            : <AdminLoginPage onLogin={handleAdminLogin} onAssistantLogin={handleAssistantLogin} />
        }
      />
      <Route path="/admin/setup" element={!admin ? <Navigate to="/admin/login" replace /> : admin.accountSetupCompleted ? <Navigate to="/settings" replace /> : <AdminSetupPage admin={admin} onComplete={handleAdminSetupComplete} onLogout={handleAdminLogout} />} />
      <Route
        path="/login"
        element={
          admin
            ? <Navigate to={admin.accountSetupCompleted ? '/' : '/admin/setup'} replace />
            : assistant
              ? <Navigate to="/assistant" replace />
              : <Loginpage onAdminLogin={handleAdminLogin} onAssistantLogin={handleAssistantLogin} initialRole="admin" />
        }
      />
      <Route path="/crm-form/:projectSlug" element={<PublicCRMForm />} />
      <Route
        path="/assistant/login"
        element={
          assistant
            ? <Navigate to="/assistant" replace />
            : <AssistantLoginPage onLogin={handleAssistantLogin} onAdminLogin={handleAdminLogin} />
        }
      />
      <Route element={<ProtectedAssistantRoute isAuthenticated={Boolean(assistant)} />}>
        <Route path="/assistant" element={<AssistantDashboard onLogout={handleAssistantLogout} user={assistant} />} />
      </Route>

      <Route element={<ProtectedAdminRoute admin={admin} />}>
        <Route path="/*" element={<AdminDashboard user={admin} onUserUpdated={setAdmin} onLogout={handleAdminLogout} />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function App() {
  return (
    <ThemeProvider><BrandingProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </BrandingProvider></ThemeProvider>
  )
}

export default App
