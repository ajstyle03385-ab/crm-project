import { useCallback, useEffect, useRef, useState } from 'react'
import { createPublicLead } from '../../services/crmApi'
import TurnstileWidget from '../leads/components/TurnstileWidget'
import { formatPkr, trackCustomPixel, trackQualifiedLead } from './adTracking'
import { bookingRange, cleanAnswer, cleanName, displayPhone, isCustomAnswer, notQualifiedReason, unitTotals, normalizePhone, optionValue, optionsFor, qualityLabel, scoreLead } from './leadScore'

// A funnel can set its own question order with `steps` in its config.
const defaultSteps = ['interest', 'purpose', 'budget', 'payment', 'timeline', 'contact']
// The payment answer recorded for units that are sold on full payment only.
const fullPaymentAnswer = 'Full payment at once'
// v2: the payment question was added, so progress saved by the older 5-step form is ignored.
const progressKey = (slug) => `crm-funnel-progress:v2:${slug}`
const pendingKey = (slug) => `crm-funnel-pending:${slug}`

function readStored(key, maxAgeDays = 7) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) || 'null')
    if (!saved || Date.now() - saved.savedAt > maxAgeDays * 86400000) return null
    return saved
  } catch { return null }
}
function store(key, value) { try { window.localStorage.setItem(key, JSON.stringify({ ...value, savedAt: Date.now() })) } catch { /* storage unavailable */ } }
function forget(key) { try { window.localStorage.removeItem(key) } catch { /* storage unavailable */ } }

function OptionButton({ selected, onClick, children, image, hint }) {
  return (
    <button aria-pressed={selected} className={`group flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-left transition active:scale-[0.98] ${selected ? 'border-f-accent bg-f-accent/10' : 'border-stone-200 bg-white hover:border-f-accent/60 hover:bg-f-cream-2'}`} onClick={onClick} type="button">
      {image && <img alt="" className="h-16 w-20 shrink-0 rounded-xl object-cover" src={image} />}
      <span className="min-w-0 flex-1 py-1">
        <span className="block text-base font-bold leading-5 text-f-ink">{children}</span>
        {hint && <span className="mt-1 block text-xs text-stone-500">{hint}</span>}
      </span>
      <span aria-hidden="true" className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-sm font-black transition ${selected ? 'border-f-accent bg-f-accent text-f-ink' : 'border-stone-300 text-transparent group-hover:border-f-accent/60'}`}>✓</span>
    </button>
  )
}

const otherPlaceholder = {
  interest: 'e.g. Office space, 2 shops together…',
  purpose: 'e.g. Showroom for my brand…',
  budget: 'e.g. 1.5 Crore',
  payment: 'e.g. 50% now, rest in 12 months',
  timeline: 'e.g. After selling my house',
}

// "Other" lets the visitor type their own answer instead of picking from the list.
function OtherAnswer({ field, value, selected, onSubmit, placeholders }) {
  const [open, setOpen] = useState(selected)
  const [text, setText] = useState(selected ? value : '')
  if (!open) return <button className="flex w-full items-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 p-3.5 text-left text-sm font-semibold text-stone-600 transition hover:border-f-accent hover:text-f-ink" onClick={() => setOpen(true)} type="button"><span aria-hidden="true" className="text-lg leading-none">✎</span> Other — write your own</button>
  const done = (event) => { event.preventDefault(); if (text.trim().length >= 2) onSubmit(text.trim().slice(0, 120)) }
  return (
    <form className="rounded-2xl border-2 border-f-accent bg-f-accent/5 p-3" onSubmit={done}>
      <label className="text-sm font-bold text-f-ink" htmlFor={`other-${field}`}>Write your own answer</label>
      <div className="mt-2 flex gap-2">
        <input autoFocus className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-base text-stone-950 outline-none focus:border-f-accent focus:ring-4 focus:ring-f-accent/15" id={`other-${field}`} maxLength={120} onChange={(event) => setText(event.target.value)} placeholder={placeholders?.[field] || otherPlaceholder[field] || 'Type here…'} value={text} />
        <button className="shrink-0 rounded-xl bg-f-ink-2 px-4 font-bold text-white disabled:opacity-40" disabled={text.trim().length < 2} type="submit">Next</button>
      </div>
    </form>
  )
}

function Insight({ children }) {
  return <p className="mb-4 flex gap-2.5 rounded-2xl bg-f-ink-2 p-3.5 text-sm leading-5 text-stone-100"><span aria-hidden="true" className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-f-accent text-[11px] font-black text-f-ink">✓</span><span>{children}</span></p>
}

// Shown instead of the next question when an answer rules the visitor out:
// their number is never asked for, so no lead reaches the sales team.
function NotQualified({ reason, funnel, answers, onChange, onSwitch }) {
  const switchTo = reason === 'budget' && funnel.cheaperOption && funnel.cheaperOption.interest !== answers.interest ? funnel.cheaperOption : null
  const title = reason === 'budget' ? (funnel.copy?.belowBudgetTitle || 'This budget is below our prices') : 'Come back when you are ready to buy'
  const text = reason === 'budget'
    ? (funnel.copy?.belowBudgetText?.(answers) || `The smallest ${answers.interest ? answers.interest.toLowerCase() : 'unit'} here costs more than ${answers.budget.replace(/^under\s*/i, '')}. Our consultants only call buyers whose budget fits.`)
    : 'Our consultants call people who plan to buy within the next 6 months. When you are ready, come back and get your price plan.'
  return (
    <div className="funnel-step-in rounded-2xl border border-stone-200 bg-f-cream p-5 text-center" role="status">
      <div aria-hidden="true" className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-f-ink-2 text-xl text-f-accent-light">i</div>
      <h2 className="mt-4 font-serif text-2xl leading-tight text-f-ink">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-stone-600">{text}</p>
      <div className="mt-5 grid gap-2.5">
        {switchTo && <button className="rounded-xl bg-gradient-to-r from-f-accent to-f-accent-light px-5 py-3.5 text-base font-bold text-f-ink" onClick={() => onSwitch(switchTo.interest)} type="button">{switchTo.label}</button>}
        <button className="rounded-xl border-2 border-stone-300 bg-white px-5 py-3 text-sm font-bold text-f-ink hover:border-f-accent" onClick={onChange} type="button">{reason === 'budget' ? '← Change my budget' : '← I am planning to buy — change my answer'}</button>
      </div>
    </div>
  )
}

function PlanSummary({ funnel, answers }) {
  // A funnel with its own pricing (e.g. fixed villa prices with instalments) builds the rows itself.
  const custom = funnel.planRows?.(answers)
  const unit = funnel.units[answers.interest] || {}
  const listedBudget = optionsFor(funnel.questions.budget, answers.interest).some((option) => optionValue(option) === answers.budget)
  const payment = answers.payment || ''
  const paysInFull = /full payment/i.test(payment)
  const rows = [
    ['Unit', answers.interest],
    ['Rate', unit.rate ? `PKR ${unit.rate.toLocaleString('en-PK')} / sq ft` : ''],
    ...unitTotals(unit).map((size) => [`${size.label} (≈ ${size.sqft.toLocaleString('en-PK')} sq ft)`, `approx. ${formatPkr(size.total)}`]),
    unit.rate ? ['Corner units', `+${funnel.cornerPremiumPercent}%`] : null,
    ['Your budget', answers.budget],
    ['Payment', payment],
    !paysInFull && listedBudget ? [`Booking (${funnel.downPaymentPercent}%)`, `approx. ${bookingRange(answers.budget, funnel.downPaymentPercent)}`] : null,
    !paysInFull ? [`Remaining ${funnel.possessionPercent}%`, 'At possession'] : null,
  ]
  const shown = (custom || rows).filter((row) => row && row[1])
  return (
    <div className="mb-5 overflow-hidden rounded-2xl border border-f-accent/40">
      <p className="bg-f-ink px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-f-accent-light">Your personalised plan</p>
      <dl className="divide-y divide-stone-100 bg-f-cream text-sm">
        {shown.map(([label, value]) => <div className="flex justify-between gap-3 px-4 py-2.5" key={label}><dt className="text-stone-500">{label}</dt><dd className="text-right font-bold text-f-ink">{value}</dd></div>)}
      </dl>
    </div>
  )
}

export default function StepLeadForm({ funnel, projectSlug, adParams, security, preset, onProgress, onSubmitted }) {
  const questions = funnel.questions
  const [saved] = useState(() => readStored(progressKey(projectSlug)))
  const [step, setStep] = useState(saved?.step || 0)
  const [answers, setAnswers] = useState(saved?.answers || { interest: '', purpose: '', budget: '', payment: '', timeline: '' })
  const allSteps = funnel.steps || defaultSteps
  // Units sold on full payment only (e.g. SBD Commercial shops) skip the payment question.
  const steps = funnel.units[answers.interest]?.fullPaymentOnly ? allSteps.filter((item) => item !== 'payment') : allSteps
  const [contact, setContact] = useState({ name: '', phone: '', email: '', note: '', profession: '', city: '', ...(saved?.contact || {}) })
  // A lead that could not be sent stays on this device until it reaches the CRM.
  const [pending, setPending] = useState(() => readStored(pendingKey(projectSlug), 30)?.payload || null)
  const [autoSend, setAutoSend] = useState(true)
  const [token, setToken] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  // Set when an answer rules the visitor out ('budget' | 'exploring'); see NotQualified.
  const [gate, setGate] = useState(null)
  const [serious, setSerious] = useState(false)
  const advanceTimer = useRef(null)
  const nameInput = useRef(null)
  const sendingRef = useRef(false)
  const needsToken = Boolean(security.siteKey)

  useEffect(() => { onProgress?.(answers) }, [answers, onProgress])
  useEffect(() => () => window.clearTimeout(advanceTimer.current), [])
  // A "Get prices" button in the project details pre-selects the unit type and skips question 1.
  useEffect(() => {
    if (!preset?.interest || pending) return
    window.clearTimeout(advanceTimer.current)
    setAnswers((current) => current.interest === preset.interest ? current : { ...current, interest: preset.interest, purpose: '', budget: '', payment: funnel.units[preset.interest]?.fullPaymentOnly ? fullPaymentAnswer : funnel.units[current.interest]?.fullPaymentOnly ? '' : current.payment })
    setStep(1)
  }, [preset]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (steps[step] === 'contact' && !pending) window.setTimeout(() => nameInput.current?.focus({ preventScroll: true }), 300) }, [step]) // eslint-disable-line react-hooks/exhaustive-deps
  // Keep the visitor's progress so leaving and coming back continues where they stopped.
  useEffect(() => { store(progressKey(projectSlug), { step, answers, contact }) }, [projectSlug, step, answers, contact])

  const key = steps[step]
  const choose = (field, value) => {
    setAnswers((current) => {
      const next = { ...current, [field]: value }
      if (field === 'interest' && value !== current.interest) Object.assign(next, { purpose: '', budget: '' })
      if (field === 'interest') {
        if (funnel.units[value]?.fullPaymentOnly) next.payment = fullPaymentAnswer
        else if (funnel.units[current.interest]?.fullPaymentOnly) next.payment = ''
      }
      return next
    })
    // Tells Meta how far people get, so ads that bring quiz-starters but no leads can be spotted.
    trackCustomPixel('QuizAnswer', { content_name: funnel.name, question: field, step: steps.indexOf(field) + 1 })
    window.clearTimeout(advanceTimer.current)
    const reason = ['budget', 'timeline'].includes(field) ? notQualifiedReason(funnel, { ...answers, [field]: value }) : null
    if (reason) {
      trackCustomPixel('NotQualified', { content_name: funnel.name, reason })
      setGate(reason)
      return
    }
    setGate(null)
    advanceTimer.current = window.setTimeout(() => setStep((current) => Math.min(current + 1, steps.length - 1)), 260)
  }
  const back = () => {
    window.clearTimeout(advanceTimer.current)
    setError('')
    if (gate) { setGate(null); return }
    setStep((current) => Math.max(0, current - 1))
  }
  const switchInterest = (interest) => {
    setGate(null)
    setAnswers((current) => ({ ...current, interest, purpose: '', budget: '', payment: funnel.units[interest]?.fullPaymentOnly ? fullPaymentAnswer : '' }))
    setStep(1)
  }

  const send = useCallback(async (payload) => {
    if (sendingRef.current) return
    sendingRef.current = true
    setSending(true)
    setError('')
    try {
      await createPublicLead(projectSlug, payload, token)
      trackQualifiedLead({ funnelName: funnel.name, unitType: payload.propertyType, quality: payload['Lead quality'] })
      forget(pendingKey(projectSlug))
      forget(progressKey(projectSlug))
      setPending(null)
      onSubmitted({ name: payload.name, phone: payload.phone, ...answers, quality: payload['Lead quality'] })
    } catch (requestError) {
      store(pendingKey(projectSlug), { payload })
      setPending(payload)
      setAutoSend(false)
      setError(`${requestError.message} Your details are saved on this phone — tap the button to try again; we also retry when your connection returns.`)
      setToken('')
      setAttempt((current) => current + 1)
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }, [projectSlug, token, funnel.name, answers, onSubmitted])

  // Send the lead as soon as the invisible spam check is ready (usually instantly).
  useEffect(() => {
    if (!pending || !autoSend || sending || (needsToken && !token)) return undefined
    const timer = window.setTimeout(() => send(pending), 150)
    return () => window.clearTimeout(timer)
  }, [pending, autoSend, token, needsToken, sending, send])
  // Connection came back: try the saved lead again.
  useEffect(() => {
    const retry = () => setAutoSend(true)
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [])

  const submit = (event) => {
    event.preventDefault()
    setError('')
    if (pending) { setAutoSend(true); return }
    const ruledOut = notQualifiedReason(funnel, answers)
    if (ruledOut) { setGate(ruledOut); setStep(steps.indexOf(ruledOut === 'budget' ? 'budget' : 'timeline')); return }
    if (!serious) { setError('Please tick the box to confirm you are planning to buy.'); return }
    const name = cleanName(contact.name)
    if (!name) { setError('Please enter your real name (letters only).'); return }
    const phone = normalizePhone(contact.phone)
    if (!phone) { setError('Please enter your real mobile number, e.g. 0300 1234567 (overseas: +44 7700 900123). Our consultant will call this number.'); return }
    const profession = cleanAnswer(contact.profession)
    if (!profession) { setError('Please write what you do, e.g. business owner, doctor, working abroad.'); return }
    const city = cleanAnswer(contact.city)
    if (!city) { setError('Please write the city you live in, e.g. Multan, Lahore, Dubai.'); return }
    const email = contact.email.trim().toLowerCase()
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setError('Please check your email address, or leave it empty.'); return }
    const budgetOptions = optionsFor(questions.budget, answers.interest).map(optionValue)
    const budgetIndex = budgetOptions.indexOf(answers.budget)
    const quality = scoreLead({ budgetIndex, timelineIndex: questions.timeline.options.indexOf(answers.timeline), timelineCount: questions.timeline.options.length, belowPrice: Boolean(funnel.lowestBudgetBelowPrice) && budgetIndex === 0 })
    setAutoSend(true)
    setPending({
      name,
      phone,
      ...(contact.email.trim() ? { email: contact.email.trim().toLowerCase() } : {}),
      propertyType: answers.interest,
      budget: answers.budget,
      message: `${qualityLabel[quality]} lead · ${answers.interest} · ${answers.purpose} · ${funnel.copy?.budgetLabel || 'Budget'} ${answers.budget} · Pay: ${answers.payment} · Buying: ${answers.timeline} · Works as: ${profession} · City: ${city}${contact.note.trim() ? ` · Note: ${contact.note.trim()}` : ''}`,
      'Lead quality': quality,
      Purpose: answers.purpose,
      'Payment preference': answers.payment,
      'Buying timeline': answers.timeline,
      Profession: profession,
      City: city,
      ...(contact.note.trim() ? { 'Visitor note': contact.note.trim().slice(0, 500) } : {}),
      pageurl: window.location.href.slice(0, 300),
      ...adParams,
    })
  }

  const input = 'mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3.5 text-base text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-f-accent focus:ring-4 focus:ring-f-accent/15 disabled:bg-stone-50'
  const progress = Math.round(((step + 1) / steps.length) * 100)
  const question = questions[key]
  const unit = funnel.units[answers.interest]
  const totals = unitTotals(unit)
  const totalRange = totals.length ? `approx. ${formatPkr(Math.min(...totals.map((size) => size.total)))} – ${formatPkr(Math.max(...totals.map((size) => size.total)))}` : ''
  const paymentInsight = /full payment/i.test(answers.payment) ? (totalRange ? `${answers.interest} total: ${totalRange}, depending on size (corner units +${funnel.cornerPremiumPercent}%).` : '')
    : /possession/i.test(answers.payment) ? `Pay ${funnel.downPaymentPercent}% to book; the remaining ${funnel.possessionPercent}% is due at possession.`
        : ''
  const insight = funnel.insightFor ? funnel.insightFor(key, answers)
    : key === 'purpose' ? unit?.highlight
    : key === 'budget' ? funnel.purposeInsights[answers.purpose]
      : key === 'payment' && answers.budget && !isCustomAnswer(questions.budget, answers.interest, answers.budget) ? `With a ${answers.budget} budget, your booking amount is approx. ${bookingRange(answers.budget, funnel.downPaymentPercent)} (${funnel.downPaymentPercent}%).`
        : key === 'timeline' ? paymentInsight
          : ''
  const busy = sending || (Boolean(pending) && autoSend)

  return (
    <div>
      <div className="flex h-8 items-center justify-between gap-3">
        {step > 0 ? <button className="-ml-1.5 inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-sm font-semibold text-stone-500 hover:text-f-ink disabled:opacity-40" disabled={Boolean(pending)} onClick={back} type="button"><span aria-hidden="true">←</span> Back</button> : <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-f-accent-dark">Takes 30 seconds</span>}
        <span className="text-xs font-semibold text-stone-500">{step < steps.length - 1 ? `Question ${step + 1} of ${steps.length - 1}` : 'Last step'}</span>
      </div>
      <div aria-label={`Step ${step + 1} of ${steps.length}`} aria-valuemax={100} aria-valuemin={0} aria-valuenow={progress} className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar">
        <div className="h-full rounded-full bg-gradient-to-r from-f-accent to-f-accent-light transition-all duration-500" style={{ width: `${progress}%` }} />
      </div>

      <div className="funnel-step-in mt-5" key={key}>
        {!gate && insight && <Insight>{insight}</Insight>}
        {gate && key !== 'contact' ? <NotQualified answers={answers} funnel={funnel} onChange={() => setGate(null)} onSwitch={switchInterest} reason={gate} /> : key !== 'contact' ? <>
          <h2 className="font-serif text-[1.65rem] leading-tight text-f-ink sm:text-3xl">{question.title}</h2>
          {(question.subtitleByInterest?.[answers.interest] || question.subtitle) && <p className="mt-1.5 text-sm text-stone-500">{question.subtitleByInterest?.[answers.interest] || question.subtitle}</p>}
          <div className="mt-4 grid gap-2.5">
            {optionsFor(question, answers.interest).map((option) => {
              const value = optionValue(option)
              return <OptionButton hint={option.hint} image={option.image} key={value} onClick={() => choose(key, value)} selected={answers[key] === value}>{value}</OptionButton>
            })}
            <OtherAnswer field={key} key={`${key}-other`} placeholders={funnel.otherPlaceholders} onSubmit={(text) => choose(key, text)} selected={isCustomAnswer(question, answers.interest, answers[key])} value={answers[key]} />
          </div>
        </> : (
          <form onSubmit={submit}>
            <PlanSummary answers={answers} funnel={funnel} />
            <h2 className="font-serif text-[1.65rem] leading-tight text-f-ink sm:text-3xl">Where should we send your full plan?</h2>
            <p className="mt-1.5 text-sm text-stone-500">{funnel.copy?.contactSubtitle || 'Our consultant will call you with exact unit availability, floor plans and final pricing.'}</p>
            <div className="mt-4 grid gap-3">
              <label className="text-sm font-semibold text-stone-700">Your name<input autoComplete="name" className={input} disabled={Boolean(pending)} maxLength={80} onChange={(event) => setContact((current) => ({ ...current, name: event.target.value }))} placeholder="Full name" ref={nameInput} required value={contact.name} /></label>
              <label className="text-sm font-semibold text-stone-700">Mobile number<input autoComplete="tel" className={input} disabled={Boolean(pending)} inputMode="tel" maxLength={20} onChange={(event) => setContact((current) => ({ ...current, phone: event.target.value }))} placeholder="03XX XXXXXXX" required type="tel" value={contact.phone} />{(() => {
                if (contact.phone.replace(/\D/g, '').length < 10) return null
                const checked = normalizePhone(contact.phone)
                return checked
                  ? <span className="mt-1.5 block text-xs font-semibold text-emerald-700">✓ Our consultant will call you on <b>{displayPhone(checked)}</b> — please make sure it is correct.</span>
                  : <span className="mt-1.5 block text-xs font-semibold text-rose-700">This does not look like a working mobile number. Please check it.</span>
              })()}</label>
              <label className="text-sm font-semibold text-stone-700">What do you do?<input autoComplete="organization-title" className={input} disabled={Boolean(pending)} maxLength={80} onChange={(event) => setContact((current) => ({ ...current, profession: event.target.value }))} placeholder="e.g. Business owner, doctor, working abroad" required value={contact.profession} /></label>
              <label className="text-sm font-semibold text-stone-700">Which city do you live in?<input autoComplete="address-level2" className={input} disabled={Boolean(pending)} maxLength={60} onChange={(event) => setContact((current) => ({ ...current, city: event.target.value }))} placeholder="e.g. Multan, Lahore, Dubai" required value={contact.city} /></label>
              <label className="text-sm font-semibold text-stone-700">Email <span className="font-normal text-stone-400">(optional — we can send the brochure here)</span><input autoComplete="email" className={input} disabled={Boolean(pending)} inputMode="email" maxLength={120} onChange={(event) => setContact((current) => ({ ...current, email: event.target.value }))} placeholder="you@example.com" type="email" value={contact.email} /></label>
              <label className="text-sm font-semibold text-stone-700">Anything else you want to tell us? <span className="font-normal text-stone-400">(optional)</span><textarea className={`${input} resize-none`} disabled={Boolean(pending)} maxLength={500} onChange={(event) => setContact((current) => ({ ...current, note: event.target.value }))} placeholder={funnel.copy?.notePlaceholder || 'e.g. I want a corner shop, or a 2-bed apartment on a higher floor'} rows={2} value={contact.note} /></label>
              <label className="flex items-start gap-3 rounded-xl border border-stone-200 bg-f-cream p-3 text-sm leading-5 text-stone-700">
                <input checked={serious} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-f-accent,#c9a24a)]" disabled={Boolean(pending)} onChange={(event) => { setSerious(event.target.checked); setError('') }} type="checkbox" />
                <span>I am 18 or older and I am <b>planning to buy</b>{answers.budget ? <> with a budget of <b>{answers.budget}</b></> : null}. Please call me with the price plan.</span>
              </label>
              {!security.enabled && <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">Requests are briefly unavailable. Please try again in a few minutes.</p>}
              {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>}
              <button className="rounded-xl bg-gradient-to-r from-f-accent to-f-accent-light px-5 py-4 text-base font-bold text-f-ink shadow-lg shadow-f-accent/30 transition hover:brightness-105 disabled:opacity-70" disabled={!security.enabled || busy} type="submit">{busy ? 'Sending…' : pending ? 'Try again' : funnel.copy?.cta || 'Get My Price Plan'}</button>
              <p className="text-center text-xs text-stone-500">🔒 Your details are private and only used to contact you about this project.</p>
            </div>
          </form>
        )}
      </div>
      {/* Invisible spam protection: runs in the background and refreshes itself. */}
      <TurnstileWidget invisible key={attempt} onError={setError} onVerify={setToken} siteKey={security.siteKey} />
    </div>
  )
}
