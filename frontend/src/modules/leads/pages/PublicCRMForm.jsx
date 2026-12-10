import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { createPublicLead, getPublicProject, getPublicSettings } from '../../../services/crmApi'
import { useBranding } from '../../../context/BrandingContext'
import TurnstileWidget from '../components/TurnstileWidget'
import ProjectFunnel from '../../funnel/ProjectFunnel'
import { findProjectFunnel } from '../../funnel/sbdCommercialAvenue'

const emptyLead = {
  name: '',
  phone: '',
  email: '',
  budget: '',
  propertyType: '',
  message: '',
}

function PublicCRMForm() {
  const { branding } = useBranding()
  const { projectSlug } = useParams()
  const [project, setProject] = useState(null)
  const [form, setForm] = useState(emptyLead)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('')
  const [publicFormEnabled, setPublicFormEnabled] = useState(true)
  const [turnstileToken, setTurnstileToken] = useState('')
  const [verificationAttempt, setVerificationAttempt] = useState(0)
  const defaultPropertyOptions = ['Residential Plot', 'Commercial Plot', 'Apartment', 'Villa', 'Shop / Office']

  useEffect(() => {
    // Loaded independently so a slow or failed project lookup never blocks the security settings, and vice versa.
    const projectRequest = getPublicProject(projectSlug)
      .then((projectData) => setProject(projectData.project))
      .catch((requestError) => setError(requestError.message))
    const settingsRequest = getPublicSettings()
      .then((settingsData) => {
        setTurnstileSiteKey(settingsData.publicSecurity?.turnstileSiteKey || '')
        setPublicFormEnabled(settingsData.publicSecurity?.publicFormEnabled !== false)
      })
      .catch(() => {})
    Promise.allSettled([projectRequest, settingsRequest]).finally(() => setLoading(false))
  }, [projectSlug])

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      await createPublicLead(projectSlug, form, turnstileToken)
      setSuccess(true)
      setForm(emptyLead)
      setTurnstileToken('')
    } catch (requestError) {
      setError(requestError.message)
      setTurnstileToken('')
      setVerificationAttempt((current) => current + 1)
    } finally {
      setSubmitting(false)
    }
  }

  // Ad landing pages render instantly from the link and never depend on the project lookup:
  // leads are submitted by slug, so the funnel stays up even if that lookup is slow or fails.
  const slugFunnel = findProjectFunnel({ slug: projectSlug })
  if (slugFunnel) return <ProjectFunnel funnel={slugFunnel} project={project || { slug: projectSlug, name: slugFunnel.name }} security={{ siteKey: turnstileSiteKey, enabled: publicFormEnabled }} />

  if (loading) {
    return <div className="grid min-h-screen place-items-center bg-[#11110f] text-sm font-bold text-amber-400">Loading project form...</div>
  }

  if (!project) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#11110f] p-6 text-center text-white">
        <div><p className="text-5xl font-black text-amber-400">404</p><h1 className="mt-3 text-2xl font-bold">Project form not found</h1><p className="mt-2 text-stone-400">{error}</p><Link to="/" className="mt-5 inline-block text-amber-400">Return home</Link></div>
      </div>
    )
  }

  // Projects with a designed ad landing page get the full funnel; others keep the simple form.
  const funnel = findProjectFunnel(project)
  if (funnel) return <ProjectFunnel funnel={funnel} project={project} security={{ siteKey: turnstileSiteKey, enabled: publicFormEnabled }} />

  return (
    <main className="min-h-screen bg-[#11110f] p-4 sm:p-7">
      <div className="mx-auto grid min-h-[calc(100vh-2rem)] max-w-6xl overflow-hidden rounded-[2rem] border border-white/10 bg-[#191916] shadow-2xl sm:min-h-[calc(100vh-3.5rem)] lg:grid-cols-[0.9fr_1.1fr]">
        <section className="relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col lg:justify-between">
          <div className="absolute -left-32 top-16 h-96 w-96 rounded-full bg-amber-400/15 blur-3xl" />
          <div className="relative flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-yellow-300 to-amber-600 font-black text-stone-950">{branding.companyName?.charAt(0).toUpperCase() || 'C'}</div>
            <div><p className="font-bold">{branding.companyName}</p><p className="text-[10px] uppercase tracking-widest text-amber-400">Project inquiry</p></div>
          </div>
          <div className="relative">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">{project.type}</p>
            <h1 className="mt-4 text-5xl font-semibold leading-tight tracking-tight">{project.name}</h1>
            <p className="mt-4 text-sm font-semibold text-amber-200">⌖ {project.location}</p>
            <p className="mt-6 max-w-md text-sm leading-7 text-stone-400">{project.description}</p>
            <div className="mt-9 border-t border-white/10 pt-6 text-xs leading-6 text-stone-500">
              Submit your details and our property consultant will contact you shortly.
            </div>
          </div>
          <div className="relative text-xs leading-6 text-stone-500">
            <p>Your information is handled securely.</p>
            {branding.companyPhone && <a className="block hover:text-amber-400" href={`tel:${branding.companyPhone}`}>{branding.companyPhone}</a>}
            {branding.companyEmail && <a className="block hover:text-amber-400" href={`mailto:${branding.companyEmail}`}>{branding.companyEmail}</a>}
            {branding.companyAddress && <p>{branding.companyAddress}</p>}
          </div>
        </section>

        <section className="flex items-center justify-center bg-[#faf9f5] px-6 py-12 sm:px-12">
          <div className="w-full max-w-xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">CRM inquiry form</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-stone-950 sm:text-4xl">Let&apos;s find your ideal property</h2>
            <p className="mt-3 text-sm text-stone-500">Fields marked with * are required.</p>

            {success ? (
              <div className="mt-8 rounded-2xl border border-emerald-200 bg-emerald-50 p-7 text-center">
                <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-500 text-2xl text-white">✓</div>
                <h3 className="mt-4 text-xl font-bold text-emerald-950">Inquiry submitted!</h3>
                <p className="mt-2 text-sm leading-6 text-emerald-700">Your lead is now available in our admin CRM. Our team will contact you soon.</p>
                <button onClick={() => setSuccess(false)} className="mt-5 text-sm font-bold text-emerald-800">Submit another inquiry</button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-8 grid gap-5 sm:grid-cols-2">
                {[
                  ['name', 'Full name *', 'text', 'Your full name', true],
                  ['phone', 'Phone number *', 'tel', '03XX XXXXXXX', true],
                  ['email', 'Email address *', 'email', 'you@example.com', true],
                  ['budget', 'Estimated budget', 'text', 'e.g. 80 Lac', false],
                ].map(([field, label, type, placeholder, required]) => (
                  <label key={field} className="text-sm font-semibold text-stone-700">
                    {label}
                    <input type={type} required={required} value={form[field]} onChange={(event) => updateField(field, event.target.value)} placeholder={placeholder} className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 font-normal text-stone-950 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10" />
                  </label>
                ))}
                <label className="text-sm font-semibold text-stone-700 sm:col-span-2">
                  Property requirement
                  <select value={form.propertyType} onChange={(event) => updateField('propertyType', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-4 py-3.5 font-normal text-stone-950 outline-none focus:border-amber-500">
                    <option value="">Select property type</option>
                    {(project.propertyOptions?.length ? project.propertyOptions : defaultPropertyOptions).map((option) => <option key={option}>{option}</option>)}
                  </select>
                </label>
                <label className="text-sm font-semibold text-stone-700 sm:col-span-2">
                  Message
                  <textarea rows="3" value={form.message} onChange={(event) => updateField('message', event.target.value)} placeholder="Tell us about your requirement..." className="mt-2 w-full resize-none rounded-xl border border-stone-200 bg-white px-4 py-3.5 font-normal text-stone-950 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10" />
                </label>
                <TurnstileWidget key={verificationAttempt} onError={setError} onVerify={setTurnstileToken} siteKey={turnstileSiteKey} />
                {!publicFormEnabled && <div className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900 sm:col-span-2">Online inquiries are temporarily unavailable while security verification is being configured. Please contact the company directly.</div>}
                {error && <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 sm:col-span-2">{error}</div>}
                <button disabled={!publicFormEnabled || submitting || (Boolean(turnstileSiteKey) && !turnstileToken)} className="rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 px-5 py-4 text-sm font-bold text-stone-950 shadow-lg shadow-amber-500/20 disabled:opacity-60 sm:col-span-2">
                  {submitting ? 'Submitting inquiry...' : `Submit inquiry for ${project.name}`}
                </button>
              </form>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}

export default PublicCRMForm
