import { useState } from 'react'
import { assistantLogin } from '../../../services/authApi'
import { useBranding } from '../../../context/BrandingContext'
import BrandLogo from '../../../Components/BrandLogo'

function AssistantLoginPage({ onLogin }) {
  const { branding } = useBranding()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const result = await assistantLogin(username, password)
      onLogin(result.user)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#11110f] p-4">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#faf9f5] p-7 shadow-2xl sm:p-9">
        <BrandLogo branding={branding} className="mx-auto h-14 w-14 rounded-2xl bg-white p-1" fallbackClassName="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-yellow-300 to-amber-600 text-xl font-black text-stone-950" />
        <p className="mt-6 text-center text-xs font-bold uppercase tracking-[0.2em] text-amber-700">Assistant workspace</p>
        <h1 className="mt-2 text-center text-3xl font-bold text-stone-950">Sign in to your leads</h1>
        <p className="mt-2 text-center text-sm text-stone-500">Use the username and password provided by your administrator.</p>
        {error && <p className="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <form className="mt-7 space-y-4" onSubmit={submit}>
          <label className="block text-sm font-semibold text-stone-700">Username<input autoComplete="username" className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 outline-none focus:border-amber-500" onChange={(event) => setUsername(event.target.value)} required value={username} /></label>
          <label className="block text-sm font-semibold text-stone-700">Password<input autoComplete="current-password" className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 outline-none focus:border-amber-500" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} /></label>
          <button className="w-full rounded-xl bg-amber-400 px-5 py-4 text-sm font-bold text-stone-950 disabled:opacity-50" disabled={saving} type="submit">{saving ? 'Signing in...' : 'Sign in to Assistant CRM'}</button>
        </form>
      </div>
    </main>
  )
}

export default AssistantLoginPage
