import { useEffect, useMemo, useRef, useState } from 'react'
import { captureAdParams, loadMetaPixel } from './adTracking'
import ProjectDetails from './ProjectDetails'
import VillaDetails from './VillaDetails'
import StepLeadForm from './StepLeadForm'

// Ad quiz funnel: the visitor answers one question at a time, the picture and the message change
// with every answer, and it ends in a lead in the CRM. Project details sit below; every button there
// leads back into the quiz (no WhatsApp / call exits).

function ThankYou({ funnel, lead }) {
  const unit = funnel.units[lead.interest]
  return (
    <div className="funnel-step-in py-2 text-center" role="status">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-f-ink-2 text-3xl text-f-accent-light">✓</div>
      {lead.alreadySent ? <>
        <h2 className="mt-5 font-serif text-[1.75rem] leading-tight text-f-ink">You have already sent your details</h2>
        <p className="mt-2 text-sm leading-6 text-stone-600">We already have your request{lead.name ? <>, <b className="text-f-ink">{lead.name.split(' ')[0]}</b></> : ''}. Please do not send it again — our property consultant will call you on <b className="text-f-ink">{lead.phone}</b>.</p>
      </> : <>
      <h2 className="mt-5 font-serif text-[1.75rem] leading-tight text-f-ink">Thank you, {lead.name.split(' ')[0]}!</h2>
      <p className="mt-2 text-sm leading-6 text-stone-600">Your request is received. {lead.quality === 'Hot' ? 'You are on our priority list — ' : ''}our property consultant will call you on <b className="text-f-ink">{lead.phone}</b> shortly.</p>
      </>}
      <div className="mt-5 rounded-2xl bg-f-cream p-4 text-left text-sm ring-1 ring-f-accent/30">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-f-accent-dark">Keep your phone close</p>
        <p className="mt-2 leading-6 text-stone-700">{funnel.copy?.thankYouLine ? funnel.copy.thankYouLine(lead) : <>We will share the exact {lead.interest ? lead.interest.toLowerCase() : 'unit'} availability, floor plan and final price for a <b>{lead.budget}</b> budget.</>}</p>
        {unit?.points && <ul className="mt-3 grid gap-1.5 text-stone-600">{unit.points.map((point) => <li className="flex gap-2" key={point}><span aria-hidden="true" className="text-f-accent-dark">✓</span>{point}</li>)}</ul>}
      </div>
    </div>
  )
}

export default function ProjectFunnel({ funnel, project, security }) {
  const adParams = useMemo(() => captureAdParams(), [])
  // Someone who already sent their details on this phone sees the thank-you again (30 days),
  // instead of filling the form a second time.
  const doneKey = `crm-funnel-done:${project.slug}`
  const [submitted, setSubmittedState] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(doneKey) || 'null')
      return saved && Date.now() - saved.savedAt < 30 * 86400000 ? { ...saved.lead, alreadySent: true } : null
    } catch { return null }
  })
  const setSubmitted = (lead) => {
    setSubmittedState(lead)
    try { window.localStorage.setItem(doneKey, JSON.stringify({ lead, savedAt: Date.now() })) } catch { /* storage unavailable */ }
  }
  const [answers, setAnswers] = useState({})
  const [preset, setPreset] = useState(null)
  const [quizVisible, setQuizVisible] = useState(true)
  const quizRef = useRef(null)

  // Show the bottom "Get my price plan" bar only once the quiz has scrolled out of view.
  useEffect(() => {
    if (!quizRef.current || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(([entry]) => setQuizVisible(entry.isIntersecting), { threshold: 0.05 })
    observer.observe(quizRef.current)
    return () => observer.disconnect()
  }, [])

  const startQuiz = (interest) => {
    if (interest) setPreset({ interest, at: Date.now() })
    quizRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  useEffect(() => {
    const previousTitle = document.title
    document.title = funnel.copy?.pageTitle || `${funnel.name} — Get your price plan`
    loadMetaPixel(funnel.metaPixelId)
    return () => { document.title = previousTitle }
  }, [funnel])

  const interest = submitted?.interest || answers.interest
  const unit = funnel.units[interest]
  const image = unit?.image || funnel.defaultImage
  const images = [...new Set([funnel.defaultImage, ...Object.values(funnel.units).map((item) => item.image)])]
  const copy = funnel.copy || {}
  const Details = funnel.layout === 'villas' ? VillaDetails : ProjectDetails

  return (
    <div className="bg-f-ink" style={funnel.theme}>
    <section className="min-h-[100dvh] text-stone-800 lg:grid lg:grid-cols-[1fr_minmax(440px,520px)]" ref={quizRef}>
      {/* Visual side: the picture follows the visitor's answers. */}
      <div className="relative h-44 overflow-hidden sm:h-60 lg:sticky lg:top-0 lg:h-[100dvh]">
        {images.map((src) => (
          <img alt="" aria-hidden="true" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${src === image ? 'opacity-100' : 'opacity-0'}`} fetchPriority={src === funnel.defaultImage ? 'high' : 'low'} key={src} src={src} />
        ))}
        <div className="absolute inset-0 bg-gradient-to-b from-f-ink/75 via-f-ink/20 to-f-ink/60 lg:bg-gradient-to-t lg:from-f-ink/95 lg:via-f-ink/30 lg:to-f-ink/60" />
        <div className="relative flex h-full flex-col justify-between p-4 sm:p-6 lg:p-12">
          <div className="flex items-center gap-2.5">
            <img alt="" className={funnel.layout === 'villas' ? 'h-12 w-auto object-contain' : 'h-9 w-9 object-contain'} src={funnel.logo} />
            <div>
              <p className="font-serif text-base leading-tight text-white">{funnel.name}</p>
              <p className="text-[11px] text-stone-300">📍 {funnel.location}</p>
            </div>
          </div>
          <div className="hidden max-w-xl text-white lg:block">
            <h1 className="font-serif text-5xl leading-[1.1]">{unit ? <>Your <span className="text-f-accent-light">{interest}</span> at {funnel.name}</> : copy.heroTitle ? <>{copy.heroTitle} <span className="text-f-accent-light">{copy.heroTitleAccent}</span></> : <>Find your shop or apartment at <span className="text-f-accent-light">{funnel.name}</span></>}</h1>
            <p className="mt-4 text-lg leading-8 text-stone-200">{unit?.highlight || copy.heroSubtitle || `Book with just ${funnel.downPaymentPercent}% down payment — the remaining ${funnel.possessionPercent}% at possession.`}</p>
            {unit?.points && <ul className="mt-5 grid gap-2 text-stone-200">{unit.points.map((point) => <li className="flex gap-2.5" key={point}><span aria-hidden="true" className="text-f-accent-light">✓</span>{point}</li>)}</ul>}
            {!unit && copy.heroStats && <dl className="mt-8 grid max-w-md grid-cols-3 divide-x divide-white/15 rounded-2xl border border-white/15 bg-white/5 py-4 backdrop-blur-sm">{copy.heroStats.map((stat) => <div className="flex flex-col px-4" key={stat.label}><dt className="text-[11px] uppercase tracking-[0.16em] text-stone-300">{stat.label}</dt><dd className="order-first font-serif text-3xl text-f-accent-light">{stat.value}</dd></div>)}</dl>}
          </div>
        </div>
      </div>

      {/* Quiz side */}
      <main className="relative -mt-7 min-h-[calc(100dvh-9.25rem)] rounded-t-[28px] bg-white px-5 pb-10 pt-6 sm:px-8 lg:mt-0 lg:flex lg:min-h-[100dvh] lg:flex-col lg:justify-center lg:rounded-none lg:px-12">
        <div className="mx-auto w-full max-w-md">
          {!submitted && !interest && (
            <div className="mb-5 lg:hidden">
              <h1 className="font-serif text-[1.7rem] leading-tight text-f-ink">{copy.mobileTitle || 'Get your personalised price plan'}</h1>
              <p className="mt-1 text-sm text-stone-500">{copy.mobileTagline || `Only ${funnel.downPaymentPercent}% to book · ${funnel.possessionPercent}% at possession`}</p>
            </div>
          )}
          {submitted ? <ThankYou funnel={funnel} lead={submitted} /> : <StepLeadForm adParams={adParams} funnel={funnel} onProgress={setAnswers} onSubmitted={setSubmitted} preset={preset} projectSlug={project.slug} security={security} />}
          <a className="mt-8 flex items-center justify-center gap-2 text-sm font-semibold text-stone-500 hover:text-f-ink" href="#prices">{copy.detailsLink || 'See prices, floor plans & gallery'} <span aria-hidden="true">↓</span></a>
        </div>
      </main>
    </section>

    <Details funnel={funnel} onStart={startQuiz} />

    {!submitted && !quizVisible && (
      <div className="funnel-step-in fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-f-ink/95 p-3 backdrop-blur lg:hidden">
        <button className="w-full rounded-xl bg-gradient-to-r from-f-accent to-f-accent-light px-5 py-3.5 text-base font-bold text-f-ink" onClick={() => startQuiz()} type="button">{copy.stickyCta || 'Get My Price Plan'}</button>
      </div>
    )}
    </div>
  )
}
