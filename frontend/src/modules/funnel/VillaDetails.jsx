import { useState } from 'react'
import { Lightbox } from './ProjectDetails'
import { crore, lacOrCrore, pkrExact, villaPlan } from './sbdVillas'

// SBD Villas details below the quiz. Every button leads back into the quiz — there are no exits.
const container = 'mx-auto w-full max-w-6xl px-5 sm:px-8'
const eyebrow = 'text-[11px] font-bold uppercase tracking-[0.28em] text-f-accent'
const heading = 'mt-3 font-serif text-3xl leading-tight text-f-ink sm:text-4xl'
const primary = 'rounded-xl bg-f-ink px-6 py-4 font-bold text-white transition hover:bg-f-ink-2'
const gold = 'rounded-xl bg-gradient-to-r from-f-accent to-f-accent-light px-6 py-4 font-bold text-f-ink shadow-lg shadow-f-accent/25 transition hover:brightness-105'

function Check({ light = false }) {
  return <span aria-hidden="true" className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-black ${light ? 'bg-f-accent/25 text-f-accent-light' : 'bg-f-accent/15 text-f-accent-dark'}`}>✓</span>
}

function VillaCard({ villa, funnel, onStart, onPlans }) {
  const corner = villaPlan(villa.price, { corner: true })
  return (
    <article className="group flex flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-xl shadow-stone-900/5 transition hover:-translate-y-1 hover:shadow-2xl">
      <div className="relative aspect-[4/3] overflow-hidden bg-stone-100">
        <img alt={`${villa.short} villa front elevation`} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" loading="lazy" src={villa.image} />
        <span className="absolute left-4 top-4 rounded-full bg-f-ink/85 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-f-accent-light backdrop-blur">Only {villa.count} villas</span>
      </div>
      <div className="flex flex-1 flex-col p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-serif text-3xl text-f-ink">{villa.short}</h3>
          <p className="text-right text-xs text-stone-500">{villa.plot}</p>
        </div>
        <p className="mt-1 text-sm text-stone-600">{villa.bedsSplit} · {villa.coveredSqft.toLocaleString('en-US')} sq ft covered</p>
        <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Price</p>
        <p className="font-serif text-4xl text-f-ink">PKR {crore(villa.price)}</p>
        <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-xl bg-f-accent/10 p-3"><dt className="text-xs text-stone-500">Book with {funnel.downPaymentPercent}%</dt><dd className="font-bold text-f-accent-dark">PKR {lacOrCrore(villa.plan.down)}</dd></div>
          <div className="rounded-xl bg-stone-100 p-3"><dt className="text-xs text-stone-500">Monthly × {funnel.instalmentMonths}</dt><dd className="font-bold text-f-ink">{pkrExact(villa.plan.monthly)}</dd></div>
        </dl>
        <p className="mt-3 rounded-xl border border-dashed border-f-accent/50 px-3 py-2 text-sm text-stone-700"><b className="text-f-accent-dark">{funnel.fullPaymentDiscountPercent}% discount</b> on full payment: <b className="text-f-ink">PKR {crore(villa.plan.fullPayment)}</b></p>
        <p className="mt-2 text-xs text-stone-500">Corner / park facing: PKR {crore(corner.total)}</p>
        <ul className="mt-5 space-y-2 text-sm text-stone-700">{villa.points.map((point) => <li className="flex gap-2.5" key={point}><Check />{point}</li>)}</ul>
        <div className="mt-auto grid gap-2 pt-6">
          <button className={gold} onClick={() => onStart(villa.key)} type="button">Check {villa.short} availability</button>
          <button className="rounded-xl px-4 py-2.5 text-sm font-bold text-f-ink-2 hover:bg-stone-100" onClick={() => onPlans(villa.key)} type="button">View floor plans →</button>
        </div>
      </div>
    </article>
  )
}

// The official payment plan, as printed.
function PaymentPlanTable({ funnel, onStart }) {
  const cell = 'px-4 py-4 text-right whitespace-nowrap'
  return (
    <div className="overflow-hidden rounded-3xl border border-f-accent/30 bg-white shadow-xl shadow-stone-900/5">
      <div className="divide-y divide-stone-100 sm:hidden">
        {funnel.villas.map((villa) => (
          <button className="block w-full p-4 text-left" key={villa.key} onClick={() => onStart(villa.key)} type="button">
            <span className="flex items-baseline justify-between gap-3"><span className="font-bold text-f-ink">{villa.short} Villa</span><span className="font-serif text-lg text-f-ink">PKR {crore(villa.price)}</span></span>
            <span className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <span className="rounded-lg bg-f-accent/10 p-2"><span className="block text-stone-500">Down payment</span><b className="text-f-accent-dark">{villa.plan.down.toLocaleString('en-US')}</b></span>
              <span className="rounded-lg bg-stone-100 p-2"><span className="block text-stone-500">Monthly × {funnel.instalmentMonths}</span><b className="text-stone-800">{Math.round(villa.plan.monthly).toLocaleString('en-US')}</b></span>
            </span>
            <span className="mt-2 block text-xs text-stone-600">Full payment (−{funnel.fullPaymentDiscountPercent}%): <b className="text-emerald-700">{crore(villa.plan.fullPayment)}</b></span>
          </button>
        ))}
      </div>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-f-ink text-[11px] uppercase tracking-[0.14em] text-f-accent-light">
            <tr><th className="px-4 py-4 text-left">Category</th><th className={cell}>Price</th><th className={cell}>Down payment ({funnel.downPaymentPercent}%)</th><th className={cell}>Monthly × {funnel.instalmentMonths}</th><th className={cell}>Full payment (−{funnel.fullPaymentDiscountPercent}%)</th><th className={cell}>Corner / park facing</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {funnel.villas.map((villa) => (
              <tr className="hover:bg-f-cream-2" key={villa.key}>
                <td className="px-4 py-4"><button className="text-left" onClick={() => onStart(villa.key)} type="button"><span className="block font-bold text-f-ink">{villa.short} Villa</span><span className="text-xs text-stone-500">{villa.beds} bed · {villa.coveredSqft.toLocaleString('en-US')} sq ft</span></button></td>
                <td className={`${cell} font-serif text-lg text-f-ink`}>{crore(villa.price)}</td>
                <td className={`${cell} font-bold text-f-accent-dark`}>{villa.plan.down.toLocaleString('en-US')}</td>
                <td className={`${cell} font-bold text-f-ink`}>{Math.round(villa.plan.monthly).toLocaleString('en-US')}</td>
                <td className={`${cell} font-bold text-emerald-700`}>{crore(villa.plan.fullPayment)}</td>
                <td className={`${cell} text-stone-600`}>{crore(villaPlan(villa.price, { corner: true }).total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-2 border-t border-stone-100 bg-f-cream p-5 text-sm text-stone-600 sm:grid-cols-2 lg:grid-cols-4">
        <p><b className="text-f-ink">{funnel.downPaymentPercent}% down payment</b> to book your villa.</p>
        <p><b className="text-f-ink">Balance in {funnel.instalmentMonths} months</b>, equal monthly instalments.</p>
        <p><b className="text-f-ink">Corner / boulevard park facing +{funnel.cornerPremiumPercent}%</b> in every category.</p>
        <p><b className="text-emerald-700">Full payment at once: {funnel.fullPaymentDiscountPercent}% discount.</b></p>
      </div>
    </div>
  )
}

function InstalmentCalculator({ funnel, onStart }) {
  const [villaKey, setVillaKey] = useState(funnel.villas[0].key)
  const [corner, setCorner] = useState(false)
  const [full, setFull] = useState(false)
  const villa = funnel.villas.find((item) => item.key === villaKey)
  const plan = villaPlan(villa.price, { corner })
  const toggle = (active) => `rounded-xl border px-3 py-3 text-left text-sm transition ${active ? 'border-f-ink bg-f-ink text-white' : 'border-stone-200 text-stone-700 hover:border-f-accent'}`
  return (
    <div className="grid overflow-hidden rounded-3xl border border-f-accent/30 bg-white shadow-xl shadow-stone-900/5 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="p-6 sm:p-8">
        <p className="text-sm font-bold text-stone-800">1. Choose your villa</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {funnel.villas.map((item) => <button aria-pressed={item.key === villaKey} className={toggle(item.key === villaKey)} key={item.key} onClick={() => setVillaKey(item.key)} type="button"><span className="block font-bold">{item.short}</span><span className={item.key === villaKey ? 'text-f-accent-light' : 'text-stone-500'}>{crore(item.price)}</span></button>)}
        </div>
        <p className="mt-6 text-sm font-bold text-stone-800">2. Location of the villa</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button aria-pressed={!corner} className={toggle(!corner)} onClick={() => setCorner(false)} type="button"><span className="block font-bold">Standard</span><span className={!corner ? 'text-f-accent-light' : 'text-stone-500'}>Base price</span></button>
          <button aria-pressed={corner} className={toggle(corner)} onClick={() => setCorner(true)} type="button"><span className="block font-bold">Corner / park facing</span><span className={corner ? 'text-f-accent-light' : 'text-stone-500'}>+{funnel.cornerPremiumPercent}%</span></button>
        </div>
        <p className="mt-6 text-sm font-bold text-stone-800">3. How you pay</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button aria-pressed={!full} className={toggle(!full)} onClick={() => setFull(false)} type="button"><span className="block font-bold">Instalments</span><span className={!full ? 'text-f-accent-light' : 'text-stone-500'}>{funnel.downPaymentPercent}% + {funnel.instalmentMonths} months</span></button>
          <button aria-pressed={full} className={toggle(full)} onClick={() => setFull(true)} type="button"><span className="block font-bold">Full payment</span><span className={full ? 'text-f-accent-light' : 'text-stone-500'}>{funnel.fullPaymentDiscountPercent}% discount</span></button>
        </div>
      </div>
      <div className="flex flex-col justify-between bg-f-ink p-6 text-white sm:p-8">
        <div>
          <p className={eyebrow}>{villa.short} villa{corner ? ' · corner / park facing' : ''}</p>
          {full ? <>
            <p className="mt-2 text-lg text-stone-400 line-through">PKR {crore(plan.total)}</p>
            <p className="font-serif text-5xl text-white">PKR {crore(plan.fullPayment)}</p>
            <p className="mt-6 inline-flex rounded-full bg-emerald-500/15 px-3 py-1.5 text-sm font-bold text-emerald-300">You save PKR {lacOrCrore(plan.fullPaymentSaving)} — {funnel.fullPaymentDiscountPercent}% discount</p>
            <p className="mt-4 text-sm leading-6 text-stone-300">Pay the full amount in one go and own your {villa.short} villa outright.</p>
          </> : <p className="mt-2 font-serif text-5xl text-white">PKR {crore(plan.total)}</p>}
          {full ? null : (
            <ol className="mt-6 space-y-0 text-sm">
              <li className="relative flex justify-between gap-3 border-l-2 border-f-accent pb-5 pl-5"><span className="absolute -left-[7px] top-0.5 h-3 w-3 rounded-full bg-f-accent" /><span className="text-stone-300">Today — {funnel.downPaymentPercent}% down payment</span><b className="text-f-accent-light">PKR {lacOrCrore(plan.down)}</b></li>
              <li className="relative flex justify-between gap-3 border-l-2 border-white/20 pb-5 pl-5"><span className="absolute -left-[7px] top-0.5 h-3 w-3 rounded-full bg-white/60" /><span className="text-stone-300">Month 1 – {funnel.instalmentMonths}</span><b>{pkrExact(plan.monthly)}/month</b></li>
              <li className="relative flex justify-between gap-3 pl-5"><span className="absolute -left-[5px] top-0.5 h-3 w-3 rounded-full bg-white/60" /><span className="text-stone-300">Villa fully paid</span><b>PKR {crore(plan.total)}</b></li>
            </ol>
          )}
        </div>
        <div>
          <button className={`mt-8 w-full ${gold}`} onClick={() => onStart(villa.key)} type="button">Reserve this plan</button>
          <p className="mt-3 text-xs leading-5 text-stone-400">As per the official SBD Villas payment plan. Availability and final allotment are confirmed by our sales team.</p>
        </div>
      </div>
    </div>
  )
}

export default function VillaDetails({ funnel, onStart }) {
  const [planVilla, setPlanVilla] = useState(funnel.villas[1].key)
  const [floorKey, setFloorKey] = useState('ground')
  const [lightbox, setLightbox] = useState(null)
  const [openFaq, setOpenFaq] = useState(0)
  const villa = funnel.villas.find((item) => item.key === planVilla)
  const floor = villa.floors.find((item) => item.key === floorKey) || villa.floors[0]
  const showPlans = (key) => { setPlanVilla(key); setFloorKey('ground'); document.getElementById('plans')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const renders = funnel.villas.map((item) => ({ src: item.image, alt: `${item.short} villa front elevation` }))
  const tab = (active) => `shrink-0 rounded-full px-4 py-2.5 text-sm font-bold transition ${active ? 'bg-f-ink text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'}`

  return (
    <div className="bg-f-cream-2 text-stone-800">
      {/* Community in numbers */}
      <section className="border-y border-f-accent/30 bg-f-ink-2 text-white">
        <div className={`${container} grid grid-cols-2 gap-y-5 py-7 text-center sm:grid-cols-4`}>
          {funnel.community.stats.map((stat) => <p key={stat.label}><span className="block font-serif text-3xl text-f-accent-light">{stat.value}</span><span className="text-xs text-stone-300 sm:text-sm">{stat.label}</span></p>)}
        </div>
      </section>

      {/* Villas & prices */}
      <section className="py-14 sm:py-20" id="prices">
        <div className={container}>
          <div className="max-w-2xl"><p className={eyebrow}>Choose your villa</p><h2 className={heading}>Three villa sizes, one elevated lifestyle</h2><p className="mt-4 text-stone-600">Modern double-storey villas with a mumty, designed for families. Book any villa with {funnel.downPaymentPercent}% and pay the rest over {funnel.instalmentMonths} months.</p></div>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {funnel.villas.map((item) => <VillaCard funnel={funnel} key={item.key} onPlans={showPlans} onStart={onStart} villa={item} />)}
          </div>

          <div className="mt-16"><p className={eyebrow}>Official payment plan</p><h3 className="mt-3 font-serif text-2xl text-f-ink sm:text-3xl">{funnel.downPaymentPercent}% down, {funnel.instalmentMonths} easy instalments</h3><p className="mt-2 text-sm text-stone-500">Amounts in PKR, as per the SBD Villas payment plan.</p></div>
          <div className="mt-6"><PaymentPlanTable funnel={funnel} onStart={onStart} /></div>

          <div className="mt-16"><p className={eyebrow}>Instalment calculator</p><h3 className="mt-3 font-serif text-2xl text-f-ink sm:text-3xl">See your monthly instalment</h3></div>
          <div className="mt-6"><InstalmentCalculator funnel={funnel} onStart={onStart} /></div>
        </div>
      </section>

      {/* Floor plans */}
      <section className="bg-white py-14 sm:py-20" id="plans">
        <div className={`${container} grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-start`}>
          <div className="lg:sticky lg:top-8">
            <p className={eyebrow}>Floor plans</p>
            <h2 className={heading}>Every room, planned for family life</h2>
            <div className="mt-6 flex gap-2 overflow-x-auto pb-1" role="tablist">
              {funnel.villas.map((item) => <button aria-selected={item.key === planVilla} className={tab(item.key === planVilla)} key={item.key} onClick={() => { setPlanVilla(item.key); setFloorKey('ground') }} role="tab" type="button">{item.short}</button>)}
            </div>
            <dl className="mt-6 divide-y divide-stone-100 rounded-2xl border border-stone-200 text-sm">
              <div className="flex justify-between px-4 py-3"><dt className="text-stone-500">Plot</dt><dd className="font-bold text-f-ink">{villa.plot}</dd></div>
              <div className="flex justify-between px-4 py-3"><dt className="text-stone-500">Bedrooms</dt><dd className="font-bold text-f-ink">{villa.bedsSplit}</dd></div>
              {villa.floors.map((item) => <div className="flex justify-between px-4 py-3" key={item.key}><dt className="text-stone-500">{item.label}</dt><dd className="font-bold text-f-ink">{item.sqft.toLocaleString('en-US')} sq ft</dd></div>)}
              <div className="flex justify-between bg-f-cream px-4 py-3"><dt className="font-bold text-f-ink">Total covered</dt><dd className="font-bold text-f-accent-dark">{villa.coveredSqft.toLocaleString('en-US')} sq ft</dd></div>
            </dl>
            <button className={`mt-6 w-full ${primary}`} onClick={() => onStart(villa.key)} type="button">Get the {villa.short} price plan</button>
          </div>
          <div>
            <div className="flex gap-2 overflow-x-auto pb-1" role="tablist">
              {villa.floors.map((item) => <button aria-selected={item.key === floor.key} className={tab(item.key === floor.key)} key={item.key} onClick={() => setFloorKey(item.key)} role="tab" type="button">{item.label}</button>)}
            </div>
            <button className="mt-4 block w-full overflow-hidden rounded-2xl border border-stone-200 bg-white" onClick={() => setLightbox({ images: [{ src: floor.src, alt: `${villa.short} villa — ${floor.label} plan` }], index: 0 })} type="button"><img alt={`${villa.short} villa — ${floor.label} plan`} className="mx-auto max-h-[78vh] w-auto" loading="lazy" src={floor.src} /></button>
            <p className="mt-3 text-center text-xs text-stone-500">Tap the plan to zoom.</p>
          </div>
        </div>
      </section>

      {/* Master plan */}
      <section className="bg-f-ink py-14 text-white sm:py-20" id="master-plan">
        <div className={`${container} grid gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-center`}>
          <button className="group overflow-hidden rounded-3xl bg-white p-2" onClick={() => setLightbox({ images: [{ src: funnel.masterPlan, alt: 'SBD Villas master plan' }], index: 0 })} type="button"><img alt="SBD Villas master plan" className="max-h-[80vh] w-full object-contain transition duration-500 group-hover:scale-[1.02]" loading="lazy" src={funnel.masterPlan} /></button>
          <div>
            <p className={eyebrow}>Master plan</p>
            <h2 className="mt-3 font-serif text-3xl leading-tight sm:text-4xl">A planned, gated community of {funnel.community.acres} acres</h2>
            <p className="mt-4 leading-7 text-stone-300">{funnel.community.totalKanals} kanals, entered from the 102 ft Road #07 onto an 80 ft main boulevard, with 40 ft streets and green belts between the villa blocks.</p>
            <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 text-sm">
              {funnel.community.landUse.map((item) => <div className="bg-f-ink p-3.5" key={item.label}><dt className="text-stone-400">{item.label}</dt><dd className="font-bold text-f-accent-light">{item.value}</dd></div>)}
            </dl>
            <button className={`mt-8 ${gold}`} onClick={() => onStart()} type="button">Book a site visit</button>
          </div>
        </div>
      </section>

      {/* Amenities */}
      <section className="py-14 sm:py-20">
        <div className={container}>
          <p className={eyebrow}>Community</p>
          <h2 className={heading}>Everything your family needs, inside the gate</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {funnel.amenities.map((item, index) => <div className="rounded-2xl border border-stone-200 bg-white p-6" key={item.title}><span className="font-serif text-2xl text-f-accent">{String(index + 1).padStart(2, '0')}</span><h3 className="mt-3 font-bold text-f-ink">{item.title}</h3><p className="mt-1 text-sm text-stone-600">{item.text}</p></div>)}
          </div>
        </div>
      </section>

      {/* Elevations */}
      <section className="bg-white py-14 sm:py-20" id="gallery">
        <div className={container}>
          <p className={eyebrow}>Elevations</p>
          <h2 className={heading}>Contemporary architecture, warm stone finishes</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {renders.map((image, index) => <button className="group overflow-hidden rounded-2xl bg-stone-100" key={image.src} onClick={() => setLightbox({ images: renders, index })} type="button"><img alt={image.alt} className="aspect-square w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" src={image.src} /><span className="block p-3 text-left text-sm font-bold text-f-ink">{image.alt.replace(' front elevation', '')}</span></button>)}
          </div>
        </div>
      </section>

      {/* Overseas buyers */}
      <section className="py-14 sm:py-20">
        <div className={container}>
          <div className="grid gap-8 overflow-hidden rounded-3xl bg-gradient-to-br from-f-ink to-f-ink-2 p-8 text-white sm:p-12 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            <div>
              <p className={eyebrow}>Overseas Pakistanis</p>
              <h2 className="mt-3 font-serif text-3xl leading-tight sm:text-4xl">Living abroad? Book your family home in DHA Multan.</h2>
              <ul className="mt-6 space-y-3 text-stone-200">
                {['Floor plans, availability and payment details shared on WhatsApp', 'Your family can visit the site and sales office on your behalf', `${funnel.downPaymentPercent}% down, then ${funnel.instalmentMonths} monthly instalments — easy to plan from abroad`].map((point) => <li className="flex gap-3" key={point}><Check light />{point}</li>)}
              </ul>
            </div>
            <div className="rounded-2xl bg-white/5 p-6 ring-1 ring-white/10">
              <p className="text-sm text-stone-300">Leave your number with your country code, e.g. <b className="text-white">+44</b>, <b className="text-white">+971</b>, <b className="text-white">+966</b>.</p>
              <button className={`mt-5 w-full ${gold}`} onClick={() => onStart()} type="button">Get my villa plan</button>
            </div>
          </div>
        </div>
      </section>

      {/* Location */}
      <section className="bg-white py-14 sm:py-20" id="location">
        <div className={`${container} grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center`}>
          <div>
            <p className={eyebrow}>Location</p>
            <h2 className={heading}>SBD Villas, DHA Multan</h2>
            <p className="mt-4 leading-7 text-stone-600">Entered from the 102 ft wide Road #07 in DHA Multan.</p>
            <p className="mt-5 text-sm font-bold uppercase tracking-[0.14em] text-stone-400">Sales office</p>
            <p className="mt-1 leading-7 text-stone-700">{funnel.salesOffice}</p>
            <button className={`mt-6 ${primary}`} onClick={() => onStart()} type="button">Book a site visit</button>
          </div>
          <iframe className="h-80 w-full rounded-3xl border-0 shadow-lg" loading="lazy" referrerPolicy="no-referrer-when-downgrade" src={`https://www.google.com/maps?q=${encodeURIComponent(funnel.mapQuery)}&output=embed`} title={`${funnel.name} location map`} />
        </div>
      </section>

      {/* FAQ */}
      <section className="py-14 sm:py-20">
        <div className={`${container} max-w-3xl`}>
          <p className={`${eyebrow} text-center`}>FAQ</p>
          <h2 className={`${heading} text-center`}>Questions buyers ask</h2>
          <div className="mt-8 divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white">
            {funnel.faqs.map((faq, index) => <div key={faq.q}><button aria-expanded={openFaq === index} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-bold text-f-ink" onClick={() => setOpenFaq(openFaq === index ? -1 : index)} type="button">{faq.q}<span className={`text-xl text-f-accent transition ${openFaq === index ? 'rotate-45' : ''}`}>+</span></button>{openFaq === index && <p className="px-5 pb-5 text-stone-600">{faq.a}</p>}</div>)}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="relative overflow-hidden bg-f-ink py-16 text-center text-white sm:py-24">
        <img alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" loading="lazy" src={funnel.defaultImage} />
        <div className={`${container} relative`}>
          <h2 className="font-serif text-3xl sm:text-5xl">Book your villa with <span className="text-f-accent-light">{funnel.downPaymentPercent}%</span> today</h2>
          <p className="mx-auto mt-4 max-w-xl text-stone-300">Only 305 villas in the whole community. Pay in full and get {funnel.fullPaymentDiscountPercent}% discount. Answer 5 quick questions and get your personal price & instalment plan.</p>
          <button className={`mt-8 ${gold}`} onClick={() => onStart()} type="button">Get my villa plan</button>
        </div>
      </section>

      <footer className="bg-[#11151f] py-10 pb-24 text-sm text-stone-400 lg:pb-10">
        <div className={`${container} flex flex-wrap items-center gap-5`}>
          <img alt="SBD Villas" className="h-16 w-auto object-contain" src={funnel.logo} />
          <div><p className="font-serif text-lg text-white">{funnel.name} <span className="text-stone-500">— {funnel.tagline}</span></p><p>{funnel.salesOffice}</p><p>{funnel.website}</p></div>
        </div>
        <p className={`${container} mt-6 text-xs text-stone-500`}>Images are artistic impressions. Prices and payment plan as per the official {funnel.name} payment plan and subject to change. Corner / boulevard park-facing villas carry {funnel.cornerPremiumPercent}% extra charges.</p>
      </footer>

      {lightbox && <Lightbox images={lightbox.images} index={lightbox.index} onClose={() => setLightbox(null)} onMove={(step) => setLightbox((current) => ({ ...current, index: (current.index + step + current.images.length) % current.images.length }))} />}
    </div>
  )
}
