import { useState } from 'react'
import { adminLogin, changeAdminPassword, requestAdminPasswordReset, resetAdminPassword } from '../../../services/authApi'
import { useBranding } from '../../../context/BrandingContext'
import BrandLogo from '../../../Components/BrandLogo'

function AdminLoginPage({ onLogin }) {
  const { branding } = useBranding()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isChangingPassword, setIsChangingPassword] = useState(false)
  const [isForgotPassword, setIsForgotPassword] = useState(false)
  const [resetToken] = useState(() => new URLSearchParams(window.location.search).get('resetToken') || '')
  const [resetForm, setResetForm] = useState({ newPassword: '', confirmPassword: '' })
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [changeForm, setChangeForm] = useState({
    username: '',
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })

  const handleLogin = async (event) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      const result = await adminLogin(username.trim(), password)
      onLogin(result.user)
    } catch (requestError) {
      setError(requestError.message)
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
    event.preventDefault(); setError(''); setMessage(''); setIsSubmitting(true)
    try {
      const result = await requestAdminPasswordReset(username.trim())
      setMessage(result.message)
    } catch (requestError) { setError(requestError.message) } finally { setIsSubmitting(false) }
  }

  const handlePasswordReset = async (event) => {
    event.preventDefault(); setError(''); setMessage('')
    if (resetForm.newPassword.length < 8) return setError('New password must contain at least 8 characters.')
    if (resetForm.newPassword !== resetForm.confirmPassword) return setError('New password and confirmation do not match.')
    setIsSubmitting(true)
    try {
      const result = await resetAdminPassword(resetToken, resetForm.newPassword)
      setMessage(result.message)
      window.history.replaceState({}, '', '/admin/login')
      window.setTimeout(() => window.location.assign('/admin/login'), 1500)
    } catch (requestError) { setError(requestError.message) } finally { setIsSubmitting(false) }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#11110f] p-4 sm:p-7">
      <div className="absolute -left-32 top-1/4 h-96 w-96 rounded-full bg-amber-500/10 blur-3xl" />
      <div className="absolute -right-36 bottom-0 h-[28rem] w-[28rem] rounded-full bg-yellow-600/10 blur-3xl" />

      <div className="relative mx-auto grid min-h-[calc(100vh-2rem)] max-w-6xl overflow-hidden rounded-[2rem] border border-white/10 bg-[#191916] shadow-2xl sm:min-h-[calc(100vh-3.5rem)] lg:grid-cols-[1.08fr_0.92fr]">
        <section className="relative hidden overflow-hidden p-12 lg:flex lg:flex-col lg:justify-between">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(251,191,36,0.17),transparent_30%)]" />
          <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/50 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 flex items-end justify-center opacity-25">
            <svg viewBox="0 0 600 360" className="w-full" fill="none">
              <path d="M0 320h600M80 320V180l95-70 95 70v140M330 320V115h185v205M360 155h40m45 0h40m-125 55h40m45 0h40m-125 55h40m45 0h40M135 220h30m25 0h30m-85 55h30m25 0h30" stroke="#fbbf24" strokeWidth="3" />
            </svg>
          </div>

          <div className="relative flex items-center gap-3">
            <BrandLogo branding={branding} className="h-12 w-12 rounded-xl bg-white p-1" fallback={<svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M3 21h18M5 21V5l7-3 7 3v16M9 9h2m2 0h2m-6 4h2m2 0h2m-6 4h2m2 0h2" /></svg>} fallbackClassName="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-yellow-300 to-amber-600 text-stone-950 shadow-lg shadow-amber-500/20" />
            <div>
              <p className="font-bold tracking-tight text-white">{branding.companyName}</p>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400">Real Estate CRM</p>
            </div>
          </div>

          <div className="relative max-w-lg pb-8">
            <span className="mb-5 inline-flex rounded-full border border-amber-300/20 bg-amber-300/10 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
              Secure administration
            </span>
            <h1 className="text-5xl font-semibold leading-[1.12] tracking-tight text-white">
              Your entire property business, in one place.
            </h1>
            <p className="mt-5 max-w-md text-sm leading-7 text-stone-400">
              Monitor every project, lead, agent and deal through your centralized admin workspace.
            </p>
            <div className="mt-9 flex gap-8 border-t border-white/10 pt-7">
              <div><p className="text-2xl font-bold text-white">100%</p><p className="mt-1 text-xs text-stone-500">Lead visibility</p></div>
              <div><p className="text-2xl font-bold text-white">24/7</p><p className="mt-1 text-xs text-stone-500">Live reporting</p></div>
              <div><p className="text-2xl font-bold text-white">1</p><p className="mt-1 text-xs text-stone-500">Control center</p></div>
            </div>
          </div>
        </section>

        <section className="flex items-center justify-center bg-[#faf9f5] px-6 py-12 sm:px-12 lg:px-14">
          <div className="w-full max-w-md">
            <div className="mb-10 flex items-center gap-3 lg:hidden">
              <BrandLogo branding={branding} className="h-10 w-10 rounded-xl bg-white p-1" fallback={<svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 21h18M5 21V5l7-3 7 3v16" /></svg>} fallbackClassName="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-yellow-300 to-amber-600 text-stone-950" />
              <span className="font-bold text-stone-950">{branding.companyName}</span>
            </div>

            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">Admin portal</p>
            <h2 className="mt-3 text-4xl font-bold tracking-tight text-stone-950">
              {resetToken ? 'Set new password' : isForgotPassword ? 'Forgot password' : isChangingPassword ? 'Change password' : 'Welcome back'}
            </h2>
            <p className="mt-3 text-sm leading-6 text-stone-500">
              {resetToken
                ? 'Choose a strong new password. This reset link can only be used once.'
                : isForgotPassword
                  ? 'Enter your admin username or email and we will send a secure reset link to the registered email.'
                  : isChangingPassword
                ? 'Verify your current credentials and choose a new password.'
                : 'Sign in with your administrator credentials to continue.'}
            </p>

            {error && <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</div>}
            {message && <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{message}</div>}

            {resetToken ? (
              <form className="mt-8 space-y-4" onSubmit={handlePasswordReset}>
                <label className="block text-sm font-semibold text-stone-700">New password<input autoComplete="new-password" className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 outline-none focus:border-amber-500" minLength="8" onChange={(event) => setResetForm((current) => ({ ...current, newPassword: event.target.value }))} required type="password" value={resetForm.newPassword} /></label>
                <label className="block text-sm font-semibold text-stone-700">Confirm new password<input autoComplete="new-password" className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 outline-none focus:border-amber-500" minLength="8" onChange={(event) => setResetForm((current) => ({ ...current, confirmPassword: event.target.value }))} required type="password" value={resetForm.confirmPassword} /></label>
                <button className="w-full rounded-xl bg-stone-950 px-5 py-3.5 text-sm font-bold text-white disabled:opacity-60" disabled={isSubmitting} type="submit">{isSubmitting ? 'Resetting...' : 'Reset password'}</button>
              </form>
            ) : isForgotPassword ? (
              <form className="mt-8 space-y-5" onSubmit={handleForgotPassword}>
                <label className="block text-sm font-semibold text-stone-700">Admin username or email<input autoComplete="username" className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 outline-none focus:border-amber-500" onChange={(event) => setUsername(event.target.value)} placeholder="Enter username or email" required value={username} /></label>
                <button className="w-full rounded-xl bg-stone-950 px-5 py-3.5 text-sm font-bold text-white disabled:opacity-60" disabled={isSubmitting} type="submit">{isSubmitting ? 'Sending...' : 'Send password reset link'}</button>
                <button className="w-full py-2 text-sm font-semibold text-stone-500" onClick={() => { setError(''); setMessage(''); setIsForgotPassword(false) }} type="button">Back to admin login</button>
              </form>
            ) : !isChangingPassword ? (
              <form className="mt-8 space-y-5" onSubmit={handleLogin}>
                <div>
                  <label htmlFor="admin-username" className="mb-2 block text-sm font-semibold text-stone-700">Admin username or email</label>
                  <input
                    id="admin-username"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    required
                    autoComplete="username"
                    placeholder="Enter username or email"
                    className="w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 text-sm text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10"
                  />
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label htmlFor="admin-password" className="text-sm font-semibold text-stone-700">Password</label>
                    <span className="flex gap-3"><button type="button" onClick={() => { setError(''); setMessage(''); setIsForgotPassword(true) }} className="text-xs font-bold text-amber-700 hover:text-stone-950">Forgot password?</button><button type="button" onClick={() => { setError(''); setMessage(''); setIsChangingPassword(true) }} className="text-xs font-bold text-stone-500 hover:text-stone-950">Change</button></span>
                  </div>
                  <div className="relative">
                    <input
                      id="admin-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      placeholder="Enter admin password"
                      className="w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 pr-12 text-sm text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10"
                    />
                    <button type="button" onClick={() => setShowPassword((current) => !current)} className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700" aria-label="Show or hide password">
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>
                <button disabled={isSubmitting} type="submit" className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 px-5 py-3.5 text-sm font-bold text-stone-950 shadow-lg shadow-amber-500/20 transition hover:-translate-y-0.5 hover:from-amber-500 hover:to-yellow-600 disabled:cursor-wait disabled:opacity-60">
                  {isSubmitting ? 'Signing in...' : 'Sign in to Admin CRM'}
                </button>
              </form>
            ) : (
              <form className="mt-8 space-y-4" onSubmit={handlePasswordChange}>
                {[
                  ['username', 'Admin username', 'text', 'Enter admin username'],
                  ['currentPassword', 'Current password', 'password', 'Enter current password'],
                  ['newPassword', 'New password', 'password', 'Minimum 8 characters'],
                  ['confirmPassword', 'Confirm new password', 'password', 'Repeat new password'],
                ].map(([field, label, type, placeholder]) => (
                  <div key={field}>
                    <label htmlFor={`change-${field}`} className="mb-2 block text-sm font-semibold text-stone-700">{label}</label>
                    <input
                      id={`change-${field}`}
                      type={type}
                      value={changeForm[field]}
                      onChange={(event) => setChangeForm((current) => ({ ...current, [field]: event.target.value }))}
                      required
                      placeholder={placeholder}
                      className="w-full rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10"
                    />
                  </div>
                ))}
                <button disabled={isSubmitting} type="submit" className="w-full rounded-xl bg-stone-950 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-amber-500 hover:text-stone-950 disabled:cursor-wait disabled:opacity-60">
                  {isSubmitting ? 'Updating...' : 'Update password'}
                </button>
                <button type="button" onClick={() => { setError(''); setIsChangingPassword(false) }} className="w-full py-2 text-sm font-semibold text-stone-500 hover:text-stone-950">
                  Back to admin login
                </button>
              </form>
            )}

          </div>
        </section>
      </div>
    </main>
  )
}

export default AdminLoginPage
