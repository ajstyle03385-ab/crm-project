import { useState } from 'react'
import {
  adminLogin,
  assistantLogin,
  changeAdminPassword,
  requestAdminPasswordReset,
  resetAdminPassword,
} from '../../services/authApi'
import { useBranding } from '../../context/BrandingContext'
import BrandLogo from '../BrandLogo'
import ThemeToggle from '../ThemeToggle'
import { rememberAndSubscribeDevice } from '../../utils/webPushClient'

function Loginpage({ onAdminLogin, onAssistantLogin, initialRole = 'admin' }) {
  const { branding } = useBranding()
  const [role, setRole] = useState(initialRole) // 'admin' | 'assistant'

  // Common Form States
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberDevice, setRememberDevice] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  // Admin Password Change / Reset States
  const [isChangingPassword, setIsChangingPassword] = useState(false)
  const [isForgotPassword, setIsForgotPassword] = useState(false)
  const [resetToken] = useState(() => new URLSearchParams(window.location.search).get('resetToken') || '')
  const [resetForm, setResetForm] = useState({ newPassword: '', confirmPassword: '' })
  const [changeForm, setChangeForm] = useState({
    username: '',
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })

  const switchRole = (newRole) => {
    setRole(newRole)
    setError('')
    setMessage('')
    setIsChangingPassword(false)
    setIsForgotPassword(false)
  }

  const handleAdminSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    setIsSubmitting(true)

    try {
      const result = await adminLogin(username.trim(), password)
      if (rememberDevice) {
        void rememberAndSubscribeDevice({ role: 'admin', userId: result.user.id }).catch(() => {})
      }
      if (onAdminLogin) onAdminLogin(result.user)
    } catch (requestError) {
      setError(requestError.message || 'Admin login failed')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleAssistantSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    setIsSubmitting(true)

    try {
      const result = await assistantLogin(username.trim(), password)
      if (rememberDevice) {
        void rememberAndSubscribeDevice({ role: 'assistant', userId: result.user.id }).catch(() => {})
      }
      if (onAssistantLogin) onAssistantLogin(result.user)
    } catch (requestError) {
      setError(requestError.message || 'Assistant login failed')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handlePasswordChange = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')

    if (changeForm.newPassword.length < 8) {
      setError('New password must contain at least 8 characters.')
      return
    }

    if (changeForm.newPassword !== changeForm.confirmPassword) {
      setError('New password and confirmation do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      const result = await changeAdminPassword({
        username: changeForm.username.trim(),
        currentPassword: changeForm.currentPassword,
        newPassword: changeForm.newPassword,
      })
      setChangeForm({
        username: '',
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      })
      setMessage(`${result.message}. You can now sign in.`)
      setIsChangingPassword(false)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleForgotPassword = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    setIsSubmitting(true)
    try {
      const result = await requestAdminPasswordReset(username.trim())
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handlePasswordReset = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    if (resetForm.newPassword.length < 8) {
      setError('New password must contain at least 8 characters.')
      return
    }
    if (resetForm.newPassword !== resetForm.confirmPassword) {
      setError('New password and confirmation do not match.')
      return
    }
    setIsSubmitting(true)
    try {
      const result = await resetAdminPassword(resetToken, resetForm.newPassword)
      setMessage(result.message)
      window.history.replaceState({}, '', '/admin/login')
      window.setTimeout(() => window.location.assign('/admin/login'), 1500)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="crm-theme crm-login relative min-h-screen overflow-hidden p-4 sm:p-7">
      <div className="crm-login-glow pointer-events-none absolute -left-32 top-1/4 h-96 w-96 rounded-full blur-3xl" />
      <div className="crm-login-glow pointer-events-none absolute -right-36 bottom-0 h-[28rem] w-[28rem] rounded-full blur-3xl" />

      <div className="crm-login-shell relative mx-auto grid min-h-[calc(100vh-2rem)] max-w-6xl overflow-hidden rounded-[2rem] border border-stone-200 bg-white shadow-2xl sm:min-h-[calc(100vh-3.5rem)] lg:grid-cols-[1.08fr_0.92fr]">
        
        {/* Left Side: Branding & Info Banner */}
        <section className="crm-login-brand relative hidden overflow-hidden p-12 lg:flex lg:flex-col lg:justify-between">
          <div className="crm-login-brand-glow pointer-events-none absolute inset-0" />
          <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/50 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 flex items-end justify-center opacity-25">
            <svg viewBox="0 0 600 360" className="w-full" fill="none">
              <path d="M0 320h600M80 320V180l95-70 95 70v140M330 320V115h185v205M360 155h40m45 0h40m-125 55h40m45 0h40m-125 55h40m45 0h40M135 220h30m25 0h30m-85 55h30m25 0h30" stroke="currentColor" strokeWidth="3" />
            </svg>
          </div>

          <div className="relative flex items-center gap-3">
            <BrandLogo branding={branding} className="h-12 w-12 rounded-xl bg-white p-1" fallback={<svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M3 21h18M5 21V5l7-3 7 3v16M9 9h2m2 0h2m-6 4h2m2 0h2m-6 4h2m2 0h2" /></svg>} fallbackClassName="grid h-12 w-12 place-items-center rounded-xl bg-amber-400 text-white shadow-lg shadow-amber-500/20" />
            <div>
              <p className="font-bold tracking-tight text-white">{branding.companyName}</p>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400">Real Estate CRM Portal</p>
            </div>
          </div>

          <div className="relative max-w-lg pb-8">
            <span className="mb-5 inline-flex rounded-full border border-amber-300/20 bg-amber-300/10 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
              {role === 'admin' ? '🛡️ Administrator Access' : '👨‍💼 Assistant & Agent Workspace'}
            </span>
            <h1 className="text-5xl font-semibold leading-[1.12] tracking-tight text-white">
              {role === 'admin'
                ? 'Your entire property business, in one place.'
                : 'Manage assigned leads & convert opportunities.'}
            </h1>
            <p className="mt-5 max-w-md text-sm leading-7 text-stone-400">
              {role === 'admin'
                ? 'Monitor every project, lead, agent and deal through your centralized admin workspace.'
                : 'View leads assigned to you, record customer interactions, and update status in real-time.'}
            </p>
            <div className="mt-9 flex gap-8 border-t border-white/10 pt-7">
              <div><p className="text-2xl font-bold text-white">100%</p><p className="mt-1 text-xs text-stone-500">Lead visibility</p></div>
              <div><p className="text-2xl font-bold text-white">24/7</p><p className="mt-1 text-xs text-stone-500">Live reporting</p></div>
              <div><p className="text-2xl font-bold text-white">Fast</p><p className="mt-1 text-xs text-stone-500">Routing & Tasks</p></div>
            </div>
          </div>

          <p className="relative text-xs text-stone-500">© {new Date().getFullYear()} {branding.companyName}. All rights reserved.</p>
        </section>

        {/* Right Side: Role Selector & Login Forms */}
        <section className="crm-login-form flex items-center justify-center bg-white px-6 py-10 sm:px-12 lg:px-14">
          <div className="w-full max-w-md">
            <div className="mb-6 flex justify-end"><ThemeToggle /></div>
            
            {/* Mobile Header Logo */}
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <BrandLogo branding={branding} className="h-10 w-10 rounded-xl bg-white p-1" fallback={<svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 21h18M5 21V5l7-3 7 3v16" /></svg>} fallbackClassName="grid h-10 w-10 place-items-center rounded-xl bg-amber-400 text-white" />
              <span className="font-bold text-stone-950">{branding.companyName} CRM</span>
            </div>

            {/* ROLE SELECTION CARDS / TABS */}
            <div className="mb-8">
              <p className="mb-3 text-center text-xs font-bold uppercase tracking-[0.18em] text-stone-500">
                Select Account Type to Sign In
              </p>
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-stone-300/50 bg-stone-200/70 p-1.5">
                <button
                  type="button"
                  onClick={() => switchRole('admin')}
                  aria-pressed={role === 'admin'}
                  className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-xs font-bold transition-all ${
                    role === 'admin'
                      ? 'bg-stone-950 text-white shadow-md'
                      : 'text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                  Admin Portal
                </button>

                <button
                  type="button"
                  onClick={() => switchRole('assistant')}
                  aria-pressed={role === 'assistant'}
                  className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-xs font-bold transition-all ${
                    role === 'assistant'
                      ? 'bg-stone-950 text-white shadow-md'
                      : 'text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  Assistant Portal
                </button>
              </div>
            </div>

            <div className="border-t border-stone-200/80 pt-6">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">
                {role === 'admin' ? 'Admin Portal Sign In' : 'Assistant / Agent Sign In'}
              </p>

              <h2 className="mt-2 text-3xl font-bold tracking-tight text-stone-950">
                {role === 'admin'
                  ? (resetToken ? 'Set new password' : isForgotPassword ? 'Forgot password' : isChangingPassword ? 'Change password' : 'Welcome back, Admin')
                  : 'Welcome back, Assistant'}
              </h2>

              <p className="mt-2 text-sm leading-6 text-stone-500">
                {role === 'admin'
                  ? (resetToken
                      ? 'Choose a strong new password.'
                      : isForgotPassword
                        ? 'Enter your admin username to receive a reset link.'
                        : isChangingPassword
                          ? 'Verify current credentials to update password.'
                          : 'Enter your admin credentials to access full CRM control.')
                  : 'Enter the username & password assigned by your administrator.'}
              </p>

              {/* Status Messages */}
              {error && (
                <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  {error}
                </div>
              )}
              {message && (
                <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
                  {message}
                </div>
              )}

              {/* ADMIN FORMS */}
              {role === 'admin' && (
                <>
                  {resetToken ? (
                    <form className="mt-6 space-y-4" onSubmit={handlePasswordReset}>
                      <label className="block text-sm font-semibold text-stone-700">
                        New password
                        <input
                          autoComplete="new-password"
                          className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 outline-none focus:border-amber-500"
                          minLength="8"
                          onChange={(e) => setResetForm((curr) => ({ ...curr, newPassword: e.target.value }))}
                          required
                          type="password"
                          value={resetForm.newPassword}
                        />
                      </label>
                      <label className="block text-sm font-semibold text-stone-700">
                        Confirm new password
                        <input
                          autoComplete="new-password"
                          className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 outline-none focus:border-amber-500"
                          minLength="8"
                          onChange={(e) => setResetForm((curr) => ({ ...curr, confirmPassword: e.target.value }))}
                          required
                          type="password"
                          value={resetForm.confirmPassword}
                        />
                      </label>
                      <button
                        className="w-full rounded-xl bg-stone-950 px-5 py-3.5 text-sm font-bold text-white disabled:opacity-60"
                        disabled={isSubmitting}
                        type="submit"
                      >
                        {isSubmitting ? 'Resetting...' : 'Reset password'}
                      </button>
                    </form>
                  ) : isForgotPassword ? (
                    <form className="mt-6 space-y-5" onSubmit={handleForgotPassword}>
                      <label className="block text-sm font-semibold text-stone-700">
                        Admin username or email
                        <input
                          autoComplete="username"
                          className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 outline-none focus:border-amber-500"
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="Enter admin username"
                          required
                          value={username}
                        />
                      </label>
                      <button
                        className="w-full rounded-xl bg-stone-950 px-5 py-3.5 text-sm font-bold text-white disabled:opacity-60"
                        disabled={isSubmitting}
                        type="submit"
                      >
                        {isSubmitting ? 'Sending...' : 'Send password reset link'}
                      </button>
                      <button
                        className="w-full py-2 text-sm font-semibold text-stone-500"
                        onClick={() => { setError(''); setMessage(''); setIsForgotPassword(false) }}
                        type="button"
                      >
                        Back to admin login
                      </button>
                    </form>
                  ) : !isChangingPassword ? (
                    <form className="mt-6 space-y-4" onSubmit={handleAdminSubmit}>
                      <div>
                        <label htmlFor="admin-username" className="mb-1.5 block text-sm font-semibold text-stone-700">
                          Admin Username / Email
                        </label>
                        <input
                          id="admin-username"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          required
                          autoComplete="username"
                          placeholder="e.g. admin1"
                          className="w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 text-sm text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10"
                        />
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <label htmlFor="admin-password" className="text-sm font-semibold text-stone-700">
                            Password
                          </label>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => { setError(''); setMessage(''); setIsForgotPassword(true) }}
                              className="text-xs font-bold text-amber-700 hover:text-stone-950"
                            >
                              Forgot?
                            </button>
                            <button
                              type="button"
                              onClick={() => { setError(''); setMessage(''); setIsChangingPassword(true) }}
                              className="text-xs font-bold text-stone-500 hover:text-stone-950"
                            >
                              Change
                            </button>
                          </div>
                        </div>
                        <div className="relative">
                          <input
                            id="admin-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            placeholder="Enter admin password"
                            className="w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 pr-12 text-sm text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((curr) => !curr)}
                            className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-stone-400 hover:text-stone-700"
                          >
                            {showPassword ? 'Hide' : 'Show'}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5 pt-1 pb-1">
                        <input
                          id="admin-remember-device"
                          type="checkbox"
                          checked={rememberDevice}
                          onChange={(e) => setRememberDevice(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-stone-300 text-amber-500 focus:ring-amber-400 cursor-pointer"
                        />
                        <label htmlFor="admin-remember-device" className="text-xs font-medium text-stone-700 cursor-pointer select-none">
                          <span className="font-bold text-stone-900">Remember this device</span>
                          <span className="block text-[11px] text-stone-500">Receive alerts with sound for new leads, follow-ups & overdue inquiries on Mobile & PC even when closed or logged out.</span>
                        </label>
                      </div>

                      <button
                        disabled={isSubmitting}
                        type="submit"
                        className="mt-2 w-full rounded-xl bg-amber-400 px-5 py-3.5 text-sm font-bold text-stone-950 shadow-lg shadow-amber-500/20 transition hover:-translate-y-0.5 hover:bg-amber-500 disabled:cursor-wait disabled:opacity-60"
                      >
                        {isSubmitting ? 'Signing in...' : 'Sign in as Admin'}
                      </button>
                    </form>
                  ) : (
                    <form className="mt-6 space-y-4" onSubmit={handlePasswordChange}>
                      {[
                        ['username', 'Admin username', 'text', 'Enter admin username'],
                        ['currentPassword', 'Current password', 'password', 'Enter current password'],
                        ['newPassword', 'New password', 'password', 'Minimum 8 characters'],
                        ['confirmPassword', 'Confirm new password', 'password', 'Repeat new password'],
                      ].map(([field, label, type, placeholder]) => (
                        <div key={field}>
                          <label htmlFor={`change-${field}`} className="mb-1 block text-sm font-semibold text-stone-700">
                            {label}
                          </label>
                          <input
                            id={`change-${field}`}
                            type={type}
                            value={changeForm[field]}
                            onChange={(e) => setChangeForm((curr) => ({ ...curr, [field]: e.target.value }))}
                            required
                            placeholder={placeholder}
                            className="w-full rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-amber-500"
                          />
                        </div>
                      ))}
                      <button
                        disabled={isSubmitting}
                        type="submit"
                        className="w-full rounded-xl bg-stone-950 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-amber-500 hover:text-stone-950 disabled:opacity-60"
                      >
                        {isSubmitting ? 'Updating...' : 'Update password'}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setError(''); setIsChangingPassword(false) }}
                        className="w-full py-2 text-sm font-semibold text-stone-500 hover:text-stone-950"
                      >
                        Back to admin login
                      </button>
                    </form>
                  )}
                </>
              )}

              {/* ASSISTANT FORM */}
              {role === 'assistant' && (
                <form className="mt-6 space-y-4" onSubmit={handleAssistantSubmit}>
                  <div>
                    <label htmlFor="assistant-username" className="mb-1.5 block text-sm font-semibold text-stone-700">
                      Assistant Username
                    </label>
                    <input
                      id="assistant-username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                      autoComplete="username"
                      placeholder="e.g. agent_ali"
                      className="w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 text-sm text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10"
                    />
                  </div>

                  <div>
                    <label htmlFor="assistant-password" className="mb-1.5 block text-sm font-semibold text-stone-700">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="assistant-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        placeholder="Enter your assistant password"
                        className="w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 pr-12 text-sm text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((curr) => !curr)}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-stone-400 hover:text-stone-700"
                      >
                        {showPassword ? 'Hide' : 'Show'}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 pt-1 pb-1">
                    <input
                      id="assistant-remember-device"
                      type="checkbox"
                      checked={rememberDevice}
                      onChange={(e) => setRememberDevice(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-amber-500 focus:ring-amber-400 cursor-pointer"
                    />
                    <label htmlFor="assistant-remember-device" className="text-xs font-medium text-stone-700 cursor-pointer select-none">
                      <span className="font-bold text-stone-900">Remember this device</span>
                      <span className="block text-[11px] text-stone-500">Receive alerts with sound for assigned leads, follow-ups & overdue inquiries on Mobile & PC even when closed or logged out.</span>
                    </label>
                  </div>

                  <button
                    disabled={isSubmitting}
                    type="submit"
                    className="mt-2 w-full rounded-xl bg-amber-400 px-5 py-3.5 text-sm font-bold text-stone-950 shadow-lg shadow-amber-500/20 transition hover:-translate-y-0.5 hover:bg-amber-500 disabled:cursor-wait disabled:opacity-60"
                  >
                    {isSubmitting ? 'Signing in...' : 'Sign in as Assistant'}
                  </button>
                </form>
              )}

            </div>

          </div>
        </section>

      </div>
    </main>
  )
}

export default Loginpage
