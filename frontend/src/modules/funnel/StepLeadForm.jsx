import { useEffect, useRef, useState } from 'react'
import { createPublicLead } from '../../services/crmApi'
import TurnstileWidget from '../leads/components/TurnstileWidget'
import { trackPixel } from './adTracking'
import { normalizePhone, optionsFor, qualityLabel, scoreLead, whatsappSummary } from './leadScore'

const steps = ['interest', 'purpose', 'budget', 'timeline', 'contact']
const progressKey = (slug) => `crm-funnel-progress:${slug}`

// Restores an unfinished form so a visitor who left and came back continues where they stopped.
function readProgress(slug) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(progressKey(slug)) || 'null')
    if (!saved || Date.now() - saved.savedAt > 7 * 86400000) return null
    return saved
  } catch { return null }
}

function OptionButton({ selected, onClick, children, image, hint }) {
  return (
    <button aria-pressed={selected} className={`group flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-left transition active:scale-[0.99] ${selected ? 'border-[#c9a24a] bg-[#c9a24a]/10' : 'border-stone-200 bg-white hover:border-[#c9a24a]/60 hover:bg-stone-50'}`} onClick={onClick} type="button">
      {image && <img alt="" className="h-14 w-16 shrink-0 rounded-xl object-cover" src={image} />}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold leading-5 text-[#14261b]">{children}</span>
        {hint && <span className="mt-0.5 block text-xs text-stone-500">{hint}</span>}
      </span>
      <span aria-hidden="true" className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-xs font-black transition ${selected ? 'border-[#c9a24a] bg-[#c9a24a] text-[#14261b]' : 'border-stone-300 text-transparent group-hover:border-[#c9a24a]/60'}`}>✓</span>
    </button>
  )
}

export default function StepLeadForm({ funnel, projectSlug, adParams, security, preset, onSubmitted }) {
  const questions = funnel.questions
  const [saved] = useState(() => readProgress(projectSlug))
  const [step, setStep] = useState(saved?.step || 0)
  const [answers, setAnswers] = useState(saved?.answers || { interest: '', purpose: '', budget: '', timeline: '' })
  const [contact, setContact] = useState({ email: '', ...(saved?.contact || { name: '', phone: '' }) })
  const [failed, setFailed] = useState(false)
  const [token, setToken] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [sending, setSending] = useState(false)
  const [waitingForCheck, setWaitingForCheck] = useState(false)
  const [error, setError] = useState('')
  const advanceTimer = useRef(null)
  const nameInput = useRef(null)

  // A "Get prices" button elsewhere on the page pre-selects the unit type and skips step 1.
  useEffect(() => {
    if (!preset?.interest) return
    setAnswers((current) => ({ ...current, interest: preset.interest, purpose: '', budget: '' }))
    setStep(1)
  }, [preset])
  useEffect(() => () => window.clearTimeout(advanceTimer.current), [])
  useEffect(() => {
    try { window.localStorage.setItem(progressKey(projectSlug), JSON.stringify({ step, answers, contact: { name: contact.name, phone: contact.phone }, savedAt: Date.now() })) } catch { /* storage unavailable */ }
  }, [projectSlug, step, answers, contact.name, contact.phone])
  useEffect(() => { if (steps[step] === 'contact') window.setTimeout(() => nameInput.current?.focus({ preventScroll: true }), 250) }, [step])

  const key = steps[step]
  const choose = (field, value) => {
    setAnswers((current) => {
      const next = { ...current, [field]: value }
      // Changing the unit type changes which purpose / budget options apply.
      if (field === 'interest' && value !== current.interest) Object.assign(next, { purpose: '', budget: '' })
      return next
    })
    window.clearTimeout(advanceTimer.current)
    advanceTimer.current = window.setTimeout(() => setStep((current) => Math.min(current + 1, steps.length - 1)), 220)
  }
  const back = () => { window.clearTimeout(advanceTimer.current); setError(''); setStep((current) => Math.max(0, current - 1)) }

  const needsToken = Boolean(security.siteKey)
  const submit = (event) => {
    event.preventDefault()
    setError('')
    if (contact.name.trim().length < 2) { setError('Please enter your name.'); return }
    if (!normalizePhone(contact.phone)) { setError('Please check your mobile number, e.g. 0300 1234567 (overseas: +44 7700 900123).'); return }
    // The invisible spam check usually finishes while the visitor types; if not, send as soon as it does.
    if (needsToken && !token) { setWaitingForCheck(true); return }
    send(token)
  }
  useEffect(() => {
    if (!waitingForCheck) return undefined
    if (token) { setWaitingForCheck(false); send(token); return undefined }
    const timer = window.setTimeout(() => { setWaitingForCheck(false); setError('Connection is slow. Please tap the button again.') }, 15000)
    return () => window.clearTimeout(timer)
  }, [waitingForCheck, token]) // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (verifiedToken) => {
    const budgetOptions = optionsFor(questions.budget, answers.interest)
    const quality = scoreLead({ budgetIndex: budgetOptions.indexOf(answers.budget), timelineIndex: questions.timeline.options.indexOf(answers.timeline), timelineCount: questions.timeline.options.length })
    setSending(true)
    try {
      await createPublicLead(projectSlug, {
        name: contact.name.trim(),
        phone: normalizePhone(contact.phone),
        email: contact.email.trim(),
        propertyType: answers.interest,
        budget: answers.budget,
        message: `${qualityLabel[quality]} lead · ${answers.interest} · ${answers.purpose} · Budget ${answers.budget} · Buying: ${answers.timeline}`,
        'Lead quality': quality,
        Purpose: answers.purpose,
        'Buying timeline': answers.timeline,
        pageurl: window.location.href.slice(0, 300),
        ...adParams,
      }, verifiedToken)
      trackPixel('Lead', { content_name: funnel.name, content_category: answers.interest, lead_quality: quality })
      try { window.localStorage.removeItem(progressKey(projectSlug)) } catch { /* storage unavailable */ }
      onSubmitted({ ...contact, ...answers, quality })
    } catch (requestError) {
      setError(requestError.message)
      setFailed(true)
      setToken('')
      setAttempt((current) => current + 1)
    } finally {
      setSending(false)
    }
  }

  const input = 'mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3.5 text-base text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-[#c9a24a] focus:ring-4 focus:ring-[#c9a24a]/15'
  const progress = Math.round(((step + 1) / steps.length) * 100)
  const question = questions[key]

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        {step > 0 ? <button className="-ml-1 inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-sm font-semibold text-stone-500 hover:text-[#14261b]" onClick={back} type="button"><span aria-hidden="true">←</span> Back</button> : <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#c9a24a]">Free price list</span>}
        <span className="text-xs font-semibold text-stone-500">Step {step + 1} of {steps.length}</span>
      </div>
      <div aria-label={`Step ${step + 1} of ${steps.length}`} aria-valuemax={100} aria-valuemin={0} aria-valuenow={progress} className="mt-3 h-1.5 overflow-hidden rounded-full bg-stone-100" role="progressbar">
        <div className="h-full rounded-full bg-gradient-to-r from-[#c9a24a] to-[#e2c27a] transition-all duration-500" style={{ width: `${progress}%` }} />
      </div>

      <div className="funnel-step-in mt-5 min-h-[330px]" key={key}>
        {key !== 'contact' ? <>
          <h2 className="font-serif text-2xl leading-snug text-[#14261b]">{question.title}</h2>
          {question.subtitle && <p className="mt-1.5 text-sm text-stone-500">{question.subtitle}</p>}
          <div className="mt-4 grid gap-2.5">
            {optionsFor(question, answers.interest).map((option) => {
              const value = typeof option === 'string' ? option : option.value
              return <OptionButton hint={option.hint} image={option.image} key={value} onClick={() => choose(key, value)} selected={answers[key] === value}>{value}</OptionButton>
            })}
          </div>
        </> : (
          <form onSubmit={submit}>
            <h2 className="font-serif text-2xl leading-snug text-[#14261b]">Where should we send the price list?</h2>
            <p className="mt-1.5 text-sm text-stone-500">Our consultant will WhatsApp you the price list and floor plans for <b className="text-stone-700">{answers.interest}</b>.</p>
            <div className="mt-4 grid gap-3">
              <label className="text-sm font-semibold text-stone-700">Full name<input autoComplete="name" className={input} maxLength={80} onChange={(event) => setContact((current) => ({ ...current, name: event.target.value }))} placeholder="Your name" ref={nameInput} required value={contact.name} /></label>
              <label className="text-sm font-semibold text-stone-700">Mobile / WhatsApp number<input autoComplete="tel" className={input} inputMode="tel" maxLength={20} onChange={(event) => setContact((current) => ({ ...current, phone: event.target.value }))} placeholder="03XX XXXXXXX" required type="tel" value={contact.phone} /></label>
              <label className="text-sm font-semibold text-stone-700">Email <span className="font-normal text-stone-400">(optional)</span><input autoComplete="email" className={input} maxLength={120} onChange={(event) => setContact((current) => ({ ...current, email: event.target.value }))} placeholder="you@example.com" type="email" value={contact.email} /></label>
              {!security.enabled && <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">Online requests are briefly unavailable. Please call or WhatsApp us at {funnel.phone}.</p>}
              {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>}
              {failed && <a className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3.5 font-bold text-white" href={`https://wa.me/${funnel.whatsapp}?text=${encodeURIComponent(whatsappSummary({ funnelName: funnel.name, answers, contact }))}`} rel="noreferrer" target="_blank">Send my request on WhatsApp instead</a>}
              <button className="rounded-xl bg-gradient-to-r from-[#c9a24a] to-[#e2c27a] px-5 py-4 text-base font-bold text-[#14261b] shadow-lg shadow-[#c9a24a]/30 transition hover:brightness-105 disabled:opacity-60" disabled={!security.enabled || sending || waitingForCheck} type="submit">{sending || waitingForCheck ? 'Sending…' : 'Get My Price List'}</button>
              <p className="text-center text-xs text-stone-500">🔒 Your details are safe. No spam, only project information.</p>
            </div>
          </form>
        )}
      </div>

      {/* Invisible spam protection: runs in the background from the first step and refreshes itself. */}
      <TurnstileWidget invisible key={attempt} onError={setError} onVerify={setToken} siteKey={security.siteKey} />
      {key !== 'contact' && step > 0 && <p className="mt-3 truncate text-center text-xs text-stone-400">{[answers.interest, answers.purpose, answers.budget].filter(Boolean).join(' · ')}</p>}
    </div>
  )
}
