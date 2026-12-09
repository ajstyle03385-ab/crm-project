import { useEffect, useMemo, useRef, useState } from 'react'
import { createPublicLead } from '../../services/crmApi'
import TurnstileWidget from '../leads/components/TurnstileWidget'
import { captureAdParams, formatPkr, loadMetaPixel, priceBreakdown, trackPixel } from './adTracking'

const gold = 'text-[#c9a24a]'
const container = 'mx-auto w-full max-w-6xl px-5 sm:px-8'
const eyebrow = 'text-[11px] font-bold uppercase tracking-[0.28em] text-[#c9a24a]'
const heading = 'mt-3 font-serif text-3xl leading-tight text-[#14261b] sm:text-4xl'

function scrollToForm() {
  const form = document.getElementById('funnel-form')
  form?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  window.setTimeout(() => form?.querySelector('input')?.focus({ preventScroll: true }), 450)
}

function WhatsAppIcon({ className = 'h-5 w-5' }) {
  return <svg aria-hidden="true" className={className} fill="currentColor" viewBox="0 0 24 24"><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1s-.5-.1-.7.1-.8 1-.9 1.2-.3.2-.6.1a8 8 0 0 1-2.4-1.5 9 9 0 0 1-1.6-2c-.2-.3 0-.5.1-.6l.5-.5.3-.5v-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.8.4 3.5 3.5 0 0 0-1.1 2.6 6 6 0 0 0 1.3 3.2 13.8 13.8 0 0 0 5.3 4.7c2.6 1 2.6.7 3.1.6a2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .2-1.2c-.1-.1-.3-.2-.6-.3ZM12 21.8a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4a9.8 9.8 0 1 1 8.3 4.6Zm0-21.6A11.8 11.8 0 0 0 1.9 17.9L.2 24l6.3-1.6A11.8 11.8 0 1 0 12 .2Z" /></svg>
}

function PhoneIcon({ className = 'h-5 w-5' }) {
  return <svg aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

function Check() {
  return <span aria-hidden="true" className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#c9a24a]/15 text-xs font-black text-[#a8832f]">✓</span>
}

function LeadForm({ funnel, projectSlug, adParams, security, initialInterest, onSubmitted }) {
  const [form, setForm] = useState({ name: '', phone: '', email: '', interest: initialInterest || '' })
  const [token, setToken] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (initialInterest) setForm((current) => ({ ...current, interest: initialInterest })) }, [initialInterest])
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }))
  const needsToken = Boolean(security.siteKey)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    const phoneDigits = form.phone.replace(/\D/g, '')
    if (phoneDigits.length < 10) { setError('Please enter a valid mobile number, e.g. 0300 1234567'); return }
    setSending(true)
    try {
      await createPublicLead(projectSlug, {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        propertyType: form.interest,
        message: `Landing page inquiry: ${funnel.name}${form.interest ? ` — interested in ${form.interest}` : ''}`,
        pageurl: window.location.href.slice(0, 300),
        ...adParams,
      }, token)
      trackPixel('Lead', { content_name: funnel.name, content_category: form.interest || 'General' })
      onSubmitted(form)
    } catch (requestError) {
      setError(requestError.message)
      setToken('')
      setAttempt((current) => current + 1)
    } finally {
      setSending(false)
    }
  }

  const input = 'mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-4 py-3.5 text-base text-stone-950 outline-none transition placeholder:text-stone-400 focus:border-[#c9a24a] focus:ring-4 focus:ring-[#c9a24a]/15'
  return (
    <form className="grid gap-3.5" noValidate={false} onSubmit={submit}>
      <label className="text-sm font-semibold text-stone-700">Full name
        <input autoComplete="name" className={input} maxLength={80} onChange={update('name')} placeholder="Your name" required value={form.name} />
      </label>
      <label className="text-sm font-semibold text-stone-700">Mobile / WhatsApp number
        <input autoComplete="tel" className={input} inputMode="tel" maxLength={20} onChange={update('phone')} placeholder="03XX XXXXXXX" required type="tel" value={form.phone} />
      </label>
      <label className="text-sm font-semibold text-stone-700">I am interested in
        <select className={input} onChange={update('interest')} required value={form.interest}>
          <option value="">Select an option</option>
          {funnel.interests.map((option) => <option key={option}>{option}</option>)}
        </select>
      </label>
      <label className="text-sm font-semibold text-stone-700">Email <span className="font-normal text-stone-400">(optional)</span>
        <input autoComplete="email" className={input} maxLength={120} onChange={update('email')} placeholder="you@example.com" type="email" value={form.email} />
      </label>
      <TurnstileWidget key={attempt} onError={setError} onVerify={setToken} siteKey={security.siteKey} />
      {!security.enabled && <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">Online booking is briefly unavailable. Please call or WhatsApp us at {funnel.phone}.</p>}
      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>}
      <button className="mt-1 rounded-xl bg-gradient-to-r from-[#c9a24a] to-[#e2c27a] px-5 py-4 text-base font-bold text-[#14261b] shadow-lg shadow-[#c9a24a]/30 transition hover:brightness-105 disabled:opacity-60" disabled={!security.enabled || sending || (needsToken && !token)} type="submit">
        {sending ? 'Sending…' : 'Get Price List & Floor Plans'}
      </button>
      <p className="text-center text-xs text-stone-500">Our consultant will call or WhatsApp you shortly. No spam.</p>
    </form>
  )
}

function ThankYou({ funnel, lead }) {
  const text = encodeURIComponent(`Hi, I am ${lead.name}. I just requested details for ${funnel.name}${lead.interest ? ` (${lead.interest})` : ''}.`)
  return (
    <div className="py-4 text-center" role="status">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#1f3d2b] text-3xl text-[#e2c27a]">✓</div>
      <h3 className="mt-5 font-serif text-2xl text-[#14261b]">Thank you, {lead.name.split(' ')[0]}!</h3>
      <p className="mt-2 text-sm leading-6 text-stone-600">Your request is received. Our property consultant will contact you shortly with the price list and floor plans.</p>
      <a className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-4 font-bold text-white" href={`https://wa.me/${funnel.whatsapp}?text=${text}`} rel="noreferrer" target="_blank"><WhatsAppIcon /> Chat on WhatsApp now</a>
      <a className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-stone-300 px-5 py-3.5 font-bold text-stone-800" href={funnel.phoneHref}><PhoneIcon /> Call {funnel.phone}</a>
    </div>
  )
}

function PriceCalculator({ funnel, onChoose }) {
  const [typeKey, setTypeKey] = useState(funnel.rates[1].key)
  const type = funnel.rates.find((rate) => rate.key === typeKey)
  const [size, setSize] = useState(type.defaultSize)
  const [corner, setCorner] = useState(false)
  const result = priceBreakdown({ rate: type.rate, size, corner, downPaymentPercent: funnel.downPaymentPercent, cornerPremiumPercent: funnel.cornerPremiumPercent })
  const choose = (key) => { const next = funnel.rates.find((rate) => rate.key === key); setTypeKey(key); setSize(next.defaultSize) }
  return (
    <div className="grid overflow-hidden rounded-3xl border border-[#c9a24a]/30 bg-white shadow-xl shadow-stone-900/5 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="p-6 sm:p-8">
        <p className="text-sm font-bold text-stone-800">1. Choose unit type</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {funnel.rates.map((rate) => <button aria-pressed={rate.key === typeKey} className={`rounded-xl border px-3 py-3 text-left text-sm transition ${rate.key === typeKey ? 'border-[#1f3d2b] bg-[#1f3d2b] text-white' : 'border-stone-200 text-stone-700 hover:border-[#c9a24a]'}`} key={rate.key} onClick={() => choose(rate.key)} type="button"><span className="block font-bold">{rate.label}</span><span className={rate.key === typeKey ? 'text-[#e2c27a]' : 'text-stone-500'}>PKR {rate.rate.toLocaleString('en-PK')}/sq ft</span></button>)}
        </div>
        <label className="mt-6 block text-sm font-bold text-stone-800" htmlFor="calc-size">2. Size (sq ft)</label>
        <div className="mt-3 flex items-center gap-4">
          <input className="h-2 flex-1 cursor-pointer accent-[#1f3d2b]" id="calc-size-range" max={typeKey === 'commercial' ? 1800 : 2000} min={400} onChange={(event) => setSize(Number(event.target.value))} step={10} type="range" value={size} aria-label="Size slider" />
          <input className="w-28 rounded-xl border border-stone-300 px-3 py-2.5 text-right font-bold text-stone-900 outline-none focus:border-[#c9a24a]" id="calc-size" inputMode="numeric" max={5000} min={100} onChange={(event) => setSize(Number(event.target.value))} type="number" value={size} />
        </div>
        <label className="mt-5 flex items-center gap-3 text-sm text-stone-700"><input checked={corner} className="h-5 w-5 accent-[#1f3d2b]" onChange={(event) => setCorner(event.target.checked)} type="checkbox" /> Corner unit (+{funnel.cornerPremiumPercent}%)</label>
      </div>
      <div className="flex flex-col justify-between bg-[#14261b] p-6 text-white sm:p-8">
        <div>
          <p className={eyebrow}>Estimated price</p>
          <p className="mt-2 font-serif text-4xl text-white">{formatPkr(result.total)}</p>
          <dl className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between border-b border-white/10 pb-3"><dt className="text-stone-300">Book with {funnel.downPaymentPercent}% down payment</dt><dd className="font-bold text-[#e2c27a]">{formatPkr(result.down)}</dd></div>
            <div className="flex justify-between"><dt className="text-stone-300">{funnel.possessionPercent}% at possession</dt><dd className="font-bold">{formatPkr(result.atPossession)}</dd></div>
          </dl>
        </div>
        <div>
          <button className="mt-7 w-full rounded-xl bg-[#c9a24a] px-5 py-4 font-bold text-[#14261b] transition hover:brightness-105" onClick={() => onChoose(type.label)} type="button">Get exact price for this unit</button>
          <p className="mt-3 text-xs leading-5 text-stone-400">Estimate only, based on the published rate per sq ft. Exact unit size, availability and final price are confirmed by our sales team.</p>
        </div>
      </div>
    </div>
  )
}

function Lightbox({ images, index, onClose, onMove }) {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowRight') onMove(1)
      if (event.key === 'ArrowLeft') onMove(-1)
    }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow }
  }, [onClose, onMove])
  const image = images[index]
  return (
    <div aria-label={image.alt} aria-modal="true" className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-3 sm:p-8" onClick={onClose} role="dialog">
      <img alt={image.alt} className="max-h-full max-w-full rounded-lg object-contain" onClick={(event) => event.stopPropagation()} src={image.src} />
      <button aria-label="Close" className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl text-white" onClick={onClose} type="button">×</button>
      {images.length > 1 && <>
        <button aria-label="Previous image" className="absolute left-3 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white" onClick={(event) => { event.stopPropagation(); onMove(-1) }} type="button">‹</button>
        <button aria-label="Next image" className="absolute right-3 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white" onClick={(event) => { event.stopPropagation(); onMove(1) }} type="button">›</button>
      </>}
      <p className="absolute bottom-4 left-0 right-0 text-center text-sm text-white/80">{image.alt}</p>
    </div>
  )
}

export default function ProjectFunnel({ funnel, project, security }) {
  const adParams = useMemo(() => captureAdParams(), [])
  const [submitted, setSubmitted] = useState(null)
  const [interest, setInterest] = useState('')
  const [planKey, setPlanKey] = useState(funnel.floorPlans[0].key)
  const [lightbox, setLightbox] = useState(null)
  const [openFaq, setOpenFaq] = useState(0)
  const formCard = useRef(null)

  useEffect(() => {
    const previousTitle = document.title
    document.title = `${funnel.name} — ${funnel.tagline} | ${funnel.location}`
    loadMetaPixel(funnel.metaPixelId)
    return () => { document.title = previousTitle }
  }, [funnel])

  const chooseInterest = (value) => { setInterest(value); scrollToForm() }
  const plan = funnel.floorPlans.find((item) => item.key === planKey)
  const whatsappText = encodeURIComponent(`Hi, I want details of ${funnel.name} (price list and floor plans).`)
  const whatsappHref = `https://wa.me/${funnel.whatsapp}?text=${whatsappText}`

  return (
    <div className="min-h-screen bg-[#f7f3ea] pb-20 text-stone-800 lg:pb-0">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#14261b]/95 backdrop-blur">
        <div className={`${container} flex h-16 items-center justify-between gap-4`}>
          <a className="flex items-center gap-2.5" href="#top">
            <img alt="" className="h-10 w-10 object-contain" src={funnel.logo} />
            <span className="font-serif text-base leading-tight text-white sm:text-lg">{funnel.name}</span>
          </a>
          <nav aria-label="Sections" className="hidden items-center gap-6 text-sm text-stone-300 lg:flex">
            <a className="hover:text-[#e2c27a]" href="#prices">Prices</a>
            <a className="hover:text-[#e2c27a]" href="#shops">Shops</a>
            <a className="hover:text-[#e2c27a]" href="#apartments">Apartments</a>
            <a className="hover:text-[#e2c27a]" href="#plans">Floor Plans</a>
            <a className="hover:text-[#e2c27a]" href="#location">Location</a>
          </nav>
          <a className="inline-flex items-center gap-2 rounded-full border border-[#c9a24a]/60 px-4 py-2 text-sm font-bold text-[#e2c27a] hover:bg-[#c9a24a] hover:text-[#14261b]" href={funnel.phoneHref}><PhoneIcon className="h-4 w-4" /><span className="hidden sm:inline">{funnel.phone}</span><span className="sm:hidden">Call</span></a>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-[#14261b]" id="top">
        <img alt={`${funnel.name} building at dusk`} className="absolute inset-0 h-full w-full object-cover object-[60%_center]" fetchPriority="high" src={funnel.images.hero} />
        <div className="absolute inset-0 bg-gradient-to-b from-[#14261b]/60 via-[#14261b]/50 to-[#14261b] lg:bg-gradient-to-r lg:from-[#14261b] lg:via-[#14261b]/70 lg:to-transparent" />
        <div className={`${container} relative grid gap-8 py-8 sm:gap-10 sm:py-16 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:py-24`}>
          <div className="text-white">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#c9a24a]/40 bg-black/20 px-4 py-1.5 text-xs font-semibold text-[#e2c27a]">📍 {funnel.location}</p>
            <h1 className="mt-4 font-serif text-[2.1rem] leading-[1.1] sm:mt-5 sm:text-5xl lg:text-6xl">Own a Shop or Luxury Apartment at <span className={gold}>{funnel.name}</span></h1>
            <p className="mt-4 max-w-xl text-base leading-7 text-stone-200 sm:mt-5 sm:text-lg sm:leading-8">Book your unit with just <b className="text-white">{funnel.downPaymentPercent}% down payment</b> and pay the remaining <b className="text-white">{funnel.possessionPercent}% at possession</b>.</p>
            <div className="mt-6 grid max-w-xl grid-cols-4 gap-2 sm:mt-8 sm:gap-3">
              {funnel.stats.map((stat) => <div className="rounded-xl border border-white/10 bg-black/25 p-2.5 backdrop-blur-sm sm:rounded-2xl sm:p-4" key={stat.label}><p className="font-serif text-xl text-[#e2c27a] sm:text-3xl">{stat.value}</p><p className="mt-1 text-[10px] leading-3 text-stone-300 sm:text-xs sm:leading-4">{stat.label}</p></div>)}
            </div>
            <div className="mt-8 hidden flex-wrap gap-3 sm:flex">
              <a className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-5 py-3.5 font-bold text-white" href={whatsappHref} rel="noreferrer" target="_blank"><WhatsAppIcon /> WhatsApp us</a>
              <a className="inline-flex items-center gap-2 rounded-xl border border-white/30 px-5 py-3.5 font-bold text-white hover:bg-white/10" href="#prices">See rates & payment plan</a>
            </div>
          </div>
          <div className="scroll-mt-24 rounded-3xl bg-white p-6 shadow-2xl shadow-black/40 sm:p-8" id="funnel-form" ref={formCard}>
            {submitted ? <ThankYou funnel={funnel} lead={submitted} /> : <>
              <p className={eyebrow}>Limited units available</p>
              <h2 className="mt-2 font-serif text-2xl leading-snug text-[#14261b] sm:text-3xl">Get the price list & floor plans</h2>
              <p className="mb-5 mt-2 text-sm text-stone-500">Leave your number — we will send full details on WhatsApp.</p>
              <LeadForm adParams={adParams} funnel={funnel} initialInterest={interest} onSubmitted={setSubmitted} projectSlug={project.slug} security={security} />
            </>}
          </div>
        </div>
      </section>

      {/* Payment plan strip */}
      <section className="border-y border-[#c9a24a]/30 bg-[#1f3d2b] text-white">
        <div className={`${container} grid gap-4 py-6 text-center sm:grid-cols-3`}>
          <p><span className="block font-serif text-3xl text-[#e2c27a]">{funnel.downPaymentPercent}%</span><span className="text-sm text-stone-300">Down payment to book</span></p>
          <p><span className="block font-serif text-3xl text-[#e2c27a]">{funnel.possessionPercent}%</span><span className="text-sm text-stone-300">Remaining at possession</span></p>
          <p><span className="block font-serif text-3xl text-[#e2c27a]">DHA Multan</span><span className="text-sm text-stone-300">Main Boulevard, Iqbal Gate</span></p>
        </div>
      </section>

      {/* Rates */}
      <section className="scroll-mt-16 py-16 sm:py-20" id="prices">
        <div className={container}>
          <div className="max-w-2xl"><p className={eyebrow}>Rates & payment plan</p><h2 className={heading}>Transparent per-square-foot pricing</h2><p className="mt-4 text-stone-600">Corner units carry {funnel.cornerPremiumPercent}% extra charges.</p></div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {funnel.rates.map((rate, index) => (
              <article className={`relative rounded-3xl border p-7 ${index === 0 ? 'border-[#1f3d2b] bg-[#14261b] text-white' : 'border-stone-200 bg-white'}`} key={rate.key}>
                {index === 0 && <span className="absolute -top-3 left-7 rounded-full bg-[#c9a24a] px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[#14261b]">Best for investors</span>}
                <h3 className={`text-sm font-bold uppercase tracking-widest ${index === 0 ? 'text-[#e2c27a]' : 'text-[#a8832f]'}`}>{rate.label}</h3>
                <p className="mt-4 font-serif text-4xl">PKR {rate.rate.toLocaleString('en-PK')}</p>
                <p className={`text-sm ${index === 0 ? 'text-stone-300' : 'text-stone-500'}`}>per sq ft</p>
                <p className={`mt-5 text-sm ${index === 0 ? 'text-stone-300' : 'text-stone-600'}`}>{rate.note}</p>
                <button className={`mt-6 w-full rounded-xl px-4 py-3 text-sm font-bold ${index === 0 ? 'bg-[#c9a24a] text-[#14261b]' : 'border border-[#1f3d2b] text-[#1f3d2b] hover:bg-[#1f3d2b] hover:text-white'}`} onClick={() => chooseInterest(rate.label)} type="button">Check availability</button>
              </article>
            ))}
          </div>
          <div className="mt-14"><p className={eyebrow}>Price calculator</p><h3 className="mt-3 font-serif text-2xl text-[#14261b] sm:text-3xl">How much do you need to book?</h3></div>
          <div className="mt-6"><PriceCalculator funnel={funnel} onChoose={chooseInterest} /></div>
        </div>
      </section>

      {/* Shops */}
      <section className="scroll-mt-16 bg-white py-16 sm:py-20" id="shops">
        <div className={`${container} grid items-center gap-10 lg:grid-cols-2`}>
          <button className="group overflow-hidden rounded-3xl" onClick={() => setLightbox(1)} type="button"><img alt="Shops along Main Boulevard" className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" src={funnel.shops.image} /></button>
          <div>
            <p className={eyebrow}>Commercial</p>
            <h2 className={heading}>Double-height shops on Main Boulevard</h2>
            <ul className="mt-6 space-y-3">{funnel.shops.points.map((point) => <li className="flex gap-3 text-stone-700" key={point}><Check />{point}</li>)}</ul>
            <button className="mt-8 rounded-xl bg-[#1f3d2b] px-6 py-4 font-bold text-white hover:bg-[#14261b]" onClick={() => chooseInterest('Commercial Shop')} type="button">Get shop prices & availability</button>
          </div>
        </div>
      </section>

      {/* Apartments */}
      <section className="scroll-mt-16 py-16 sm:py-20" id="apartments">
        <div className={`${container} grid items-center gap-10 lg:grid-cols-2`}>
          <div className="lg:order-2"><button className="group overflow-hidden rounded-3xl" onClick={() => setLightbox(3)} type="button"><img alt="Apartment lounge" className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" src={funnel.apartments.image} /></button></div>
          <div className="lg:order-1">
            <p className={eyebrow}>Residential</p>
            <h2 className={heading}>Luxury apartments above the avenue</h2>
            <ul className="mt-6 space-y-3">{funnel.apartments.points.map((point) => <li className="flex gap-3 text-stone-700" key={point}><Check />{point}</li>)}</ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <button className="rounded-xl bg-[#1f3d2b] px-6 py-4 font-bold text-white hover:bg-[#14261b]" onClick={() => chooseInterest('Apartment')} type="button">Get apartment prices</button>
              <button className="rounded-xl border border-[#1f3d2b] px-6 py-4 font-bold text-[#1f3d2b] hover:bg-[#1f3d2b] hover:text-white" onClick={() => chooseInterest('Furnished Apartment')} type="button">Furnished option</button>
            </div>
          </div>
        </div>
      </section>

      {/* Gallery */}
      <section className="bg-[#14261b] py-16 sm:py-20" id="gallery">
        <div className={container}>
          <p className={eyebrow}>Gallery</p>
          <h2 className="mt-3 font-serif text-3xl text-white sm:text-4xl">A closer look</h2>
          <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
            {funnel.gallery.map((image, index) => <button className={`group overflow-hidden rounded-2xl ${index === 0 ? 'col-span-2 row-span-2' : ''}`} key={image.src} onClick={() => setLightbox(index)} type="button"><img alt={image.alt} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" src={image.src} style={{ aspectRatio: index === 0 ? '1 / 1' : '4 / 3' }} /></button>)}
          </div>
        </div>
      </section>

      {/* Amenities */}
      <section className="py-16 sm:py-20">
        <div className={container}>
          <p className={eyebrow}>Amenities</p>
          <h2 className={heading}>Built for business and comfortable living</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {funnel.amenities.map((item, index) => <div className="rounded-2xl border border-stone-200 bg-white p-6" key={item.title}><span className="font-serif text-2xl text-[#c9a24a]">{String(index + 1).padStart(2, '0')}</span><h3 className="mt-3 font-bold text-[#14261b]">{item.title}</h3><p className="mt-1 text-sm text-stone-600">{item.text}</p></div>)}
          </div>
        </div>
      </section>

      {/* Floor plans */}
      <section className="scroll-mt-16 bg-white py-16 sm:py-20" id="plans">
        <div className={container}>
          <p className={eyebrow}>Floor plans</p>
          <h2 className={heading}>Explore every floor</h2>
          <div className="mt-8 flex gap-2 overflow-x-auto pb-2" role="tablist">
            {funnel.floorPlans.map((item) => <button aria-selected={item.key === planKey} className={`shrink-0 rounded-full px-4 py-2.5 text-sm font-bold transition ${item.key === planKey ? 'bg-[#1f3d2b] text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'}`} key={item.key} onClick={() => setPlanKey(item.key)} role="tab" type="button">{item.label}</button>)}
          </div>
          <button className="mt-4 block w-full overflow-hidden rounded-2xl border border-stone-200" onClick={() => setLightbox({ plan: true })} type="button"><img alt={`${plan.label} floor plan`} className="w-full" loading="lazy" src={plan.src} /></button>
          <p className="mt-3 text-center text-xs text-stone-500">Tap the plan to zoom. Detailed unit sizes are shared with the price list.</p>
        </div>
      </section>

      {/* Location */}
      <section className="scroll-mt-16 py-16 sm:py-20" id="location">
        <div className={`${container} grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center`}>
          <div>
            <p className={eyebrow}>Location</p>
            <h2 className={heading}>Main Boulevard, Iqbal Gate — DHA Multan</h2>
            <p className="mt-4 leading-7 text-stone-600">{funnel.address}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a className="inline-flex items-center gap-2 rounded-xl bg-[#1f3d2b] px-5 py-3.5 font-bold text-white" href={funnel.phoneHref}><PhoneIcon /> {funnel.phone}</a>
              <a className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-5 py-3.5 font-bold text-stone-800" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(funnel.mapQuery)}`} rel="noreferrer" target="_blank">Open in Google Maps</a>
            </div>
          </div>
          <iframe className="h-80 w-full rounded-3xl border-0 shadow-lg" loading="lazy" referrerPolicy="no-referrer-when-downgrade" src={`https://www.google.com/maps?q=${encodeURIComponent(funnel.mapQuery)}&output=embed`} title={`${funnel.name} location map`} />
        </div>
      </section>

      {/* FAQ */}
      <section className="bg-white py-16 sm:py-20">
        <div className={`${container} max-w-3xl`}>
          <p className={`${eyebrow} text-center`}>FAQ</p>
          <h2 className={`${heading} text-center`}>Questions buyers ask</h2>
          <div className="mt-8 divide-y divide-stone-200 rounded-2xl border border-stone-200">
            {funnel.faqs.map((faq, index) => <div key={faq.q}><button aria-expanded={openFaq === index} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-bold text-[#14261b]" onClick={() => setOpenFaq(openFaq === index ? -1 : index)} type="button">{faq.q}<span className={`text-xl text-[#c9a24a] transition ${openFaq === index ? 'rotate-45' : ''}`}>+</span></button>{openFaq === index && <p className="px-5 pb-5 text-stone-600">{faq.a}</p>}</div>)}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="relative overflow-hidden bg-[#14261b] py-16 text-center text-white sm:py-20">
        <img alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" loading="lazy" src={funnel.images.front} />
        <div className={`${container} relative`}>
          <h2 className="font-serif text-3xl sm:text-5xl">Secure your unit with <span className={gold}>{funnel.downPaymentPercent}%</span> today</h2>
          <p className="mx-auto mt-4 max-w-xl text-stone-300">Prime units on Main Boulevard go first. Get the latest availability and price list now.</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <button className="rounded-xl bg-[#c9a24a] px-7 py-4 font-bold text-[#14261b]" onClick={scrollToForm} type="button">Get price list</button>
            <a className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-7 py-4 font-bold text-white" href={whatsappHref} rel="noreferrer" target="_blank"><WhatsAppIcon /> WhatsApp us</a>
          </div>
        </div>
      </section>

      <footer className="bg-[#0e1a13] py-10 text-sm text-stone-400">
        <div className={`${container} flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between`}>
          <div className="flex items-center gap-3"><img alt="" className="h-12 w-12 object-contain" src={funnel.logo} /><div><p className="font-serif text-lg text-white">{funnel.name}</p><p>{funnel.address}</p></div></div>
          <div className="space-y-1 sm:text-right"><a className="block hover:text-[#e2c27a]" href={funnel.phoneHref}>{funnel.phone}</a><a className="block hover:text-[#e2c27a]" href={`mailto:${funnel.email}`}>{funnel.email}</a><p>{funnel.website}</p></div>
        </div>
        <p className={`${container} mt-6 text-xs text-stone-500`}>Images are artistic impressions. Rates and payment plan as per the official SBD Commercial Avenue payment plan and subject to change.</p>
      </footer>

      {/* Mobile action bar */}
      <div className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-3 border-t border-white/10 bg-[#14261b] lg:hidden">
        <a className="flex flex-col items-center gap-1 py-2.5 text-xs font-bold text-white" href={funnel.phoneHref}><PhoneIcon /> Call</a>
        <a className="flex flex-col items-center gap-1 bg-[#25D366] py-2.5 text-xs font-bold text-white" href={whatsappHref} rel="noreferrer" target="_blank"><WhatsAppIcon /> WhatsApp</a>
        <button className="flex flex-col items-center gap-1 bg-[#c9a24a] py-2.5 text-xs font-bold text-[#14261b]" onClick={scrollToForm} type="button"><span aria-hidden="true" className="text-base leading-5">₨</span> Get Prices</button>
      </div>

      {lightbox !== null && (lightbox?.plan
        ? <Lightbox images={[{ src: plan.src, alt: `${plan.label} floor plan` }]} index={0} onClose={() => setLightbox(null)} onMove={() => {}} />
        : <Lightbox images={funnel.gallery} index={lightbox} onClose={() => setLightbox(null)} onMove={(step) => setLightbox((current) => (current + step + funnel.gallery.length) % funnel.gallery.length)} />)}
    </div>
  )
}
