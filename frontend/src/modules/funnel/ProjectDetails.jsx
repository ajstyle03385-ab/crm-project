import { useEffect, useState } from 'react'
import { formatPkr, priceBreakdown } from './adTracking'
import { unitTotals } from './leadScore'

// Project details below the quiz. Every button leads back into the quiz — there are no exits.
const container = 'mx-auto w-full max-w-6xl px-5 sm:px-8'
const eyebrow = 'text-[11px] font-bold uppercase tracking-[0.28em] text-[#c9a24a]'
const heading = 'mt-3 font-serif text-3xl leading-tight text-[#14261b] sm:text-4xl'

function Check() {
  return <span aria-hidden="true" className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#c9a24a]/15 text-xs font-black text-[#a8832f]">✓</span>
}

// The official payment plan applied to every unit size on the floor plans.
function PaymentPlanTable({ funnel, onStart }) {
  const rows = Object.entries(funnel.units).flatMap(([type, unit]) => unitTotals(unit).map((size) => ({ type, ...size, fullOnly: Boolean(unit.fullPaymentOnly), plan: priceBreakdown({ rate: unit.rate, size: size.sqft, downPaymentPercent: funnel.downPaymentPercent }) })))
  const cell = 'px-4 py-3.5 text-right whitespace-nowrap'
  return (
    <div className="overflow-hidden rounded-3xl border border-[#c9a24a]/30 bg-white shadow-xl shadow-stone-900/5">
      {/* Phones: one card per unit */}
      <div className="divide-y divide-stone-100 sm:hidden">
        {rows.map((row) => (
          <button className="block w-full p-4 text-left" key={`${row.type}-${row.sqft}`} onClick={() => onStart(row.type)} type="button">
            <span className="flex items-baseline justify-between gap-3"><span className="font-bold text-[#14261b]">{row.type}</span><span className="shrink-0 whitespace-nowrap font-serif text-lg text-[#14261b]">{formatPkr(row.plan.total)}</span></span>
            <span className="block text-xs text-stone-500">{row.label} · approx. {row.sqft.toLocaleString('en-PK')} sq ft</span>
            {row.fullOnly ? <span className="mt-2 block rounded-lg bg-[#1f3d2b]/5 p-2 text-xs font-bold text-[#1f3d2b]">Full payment only — one go</span> : <span className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <span className="rounded-lg bg-[#c9a24a]/10 p-2"><span className="block text-stone-500">Book with {funnel.downPaymentPercent}%</span><b className="text-[#a8832f]">{formatPkr(row.plan.down)}</b></span>
              <span className="rounded-lg bg-stone-100 p-2"><span className="block text-stone-500">{funnel.possessionPercent}% later</span><b className="text-stone-800">{formatPkr(row.plan.atPossession)}</b></span>
            </span>}
          </button>
        ))}
      </div>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-[#14261b] text-[11px] uppercase tracking-[0.14em] text-[#e2c27a]">
            <tr><th className="px-4 py-3.5 text-left">Unit</th><th className={cell}>Total price</th><th className={cell}>Book with {funnel.downPaymentPercent}%</th><th className={cell}>{funnel.possessionPercent}% at possession{funnel.instalmentsAvailable ? ' / instalments' : ''}</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((row) => {
              const { plan } = row
              return (
                <tr className="hover:bg-[#faf7ef]" key={`${row.type}-${row.sqft}`}>
                  <td className="px-4 py-3.5"><button className="text-left" onClick={() => onStart(row.type)} type="button"><span className="block font-bold text-[#14261b]">{row.type}</span><span className="text-xs text-stone-500">{row.label} · approx. {row.sqft.toLocaleString('en-PK')} sq ft</span></button></td>
                  <td className={`${cell} font-bold text-[#14261b]`}>{formatPkr(plan.total)}</td>
                  {row.fullOnly ? <td className="whitespace-nowrap px-4 py-3.5 text-center font-bold text-[#1f3d2b]" colSpan={2}>Full payment only — one go</td> : <>
                    <td className={`${cell} font-bold text-[#a8832f]`}>{formatPkr(plan.down)}</td>
                    <td className={`${cell} text-stone-700`}>{formatPkr(plan.atPossession)}</td>
                  </>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="grid gap-2 border-t border-stone-100 bg-[#fdfbf6] p-5 text-sm text-stone-600 sm:grid-cols-2">
        <p><b className="text-[#14261b]">Shops: full payment only</b> (one go). Apartments: {funnel.downPaymentPercent}% to book, {funnel.possessionPercent}% at possession — or pay in full.</p>
        <p><b className="text-[#14261b]">Corner units +{funnel.cornerPremiumPercent}%.</b> Shop prices are on total area incl. mezzanine.</p>
      </div>
    </div>
  )
}

function PriceCalculator({ funnel, onStart }) {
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
        <label className="mt-6 block text-sm font-bold text-stone-800" htmlFor="calc-size">2. Size (sq ft){typeKey === 'commercial' ? ' — total incl. mezzanine' : ''}</label>
        <div className="mt-3 flex items-center gap-4">
          <input aria-label="Size slider" className="h-2 flex-1 cursor-pointer accent-[#1f3d2b]" max={typeKey === 'commercial' ? 1800 : 2000} min={400} onChange={(event) => setSize(Number(event.target.value))} step={10} type="range" value={size} />
          <input className="w-28 rounded-xl border border-stone-300 px-3 py-2.5 text-right font-bold text-stone-900 outline-none focus:border-[#c9a24a]" id="calc-size" inputMode="numeric" max={5000} min={100} onChange={(event) => setSize(Number(event.target.value))} type="number" value={size} />
        </div>
        <label className="mt-5 flex items-center gap-3 text-sm text-stone-700"><input checked={corner} className="h-5 w-5 accent-[#1f3d2b]" onChange={(event) => setCorner(event.target.checked)} type="checkbox" /> Corner unit (+{funnel.cornerPremiumPercent}%)</label>
      </div>
      <div className="flex flex-col justify-between bg-[#14261b] p-6 text-white sm:p-8">
        <div>
          <p className={eyebrow}>Estimated price</p>
          <p className="mt-2 font-serif text-4xl text-white">{formatPkr(result.total)}</p>
          {type.fullPaymentOnly ? (
            <p className="mt-6 rounded-xl bg-white/5 p-4 text-sm leading-6 text-stone-200 ring-1 ring-white/10"><b className="text-[#e2c27a]">Full payment only — one go.</b> The {funnel.downPaymentPercent}% / {funnel.possessionPercent}% plan is for apartments.</p>
          ) : (
            <dl className="mt-6 space-y-3 text-sm">
              <div className="flex justify-between gap-3 border-b border-white/10 pb-3"><dt className="text-stone-300">Book with {funnel.downPaymentPercent}% down payment</dt><dd className="font-bold text-[#e2c27a]">{formatPkr(result.down)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-stone-300">{funnel.possessionPercent}% at possession</dt><dd className="font-bold">{formatPkr(result.atPossession)}</dd></div>
            </dl>
          )}
        </div>
        <div>
          <button className="mt-7 w-full rounded-xl bg-[#c9a24a] px-5 py-4 font-bold text-[#14261b] transition hover:brightness-105" onClick={() => onStart(type.label)} type="button">Get exact price for this unit</button>
          <p className="mt-3 text-xs leading-5 text-stone-400">Estimate only, based on the published rate per sq ft. Exact unit size, availability and final price are confirmed by our sales team.</p>
        </div>
      </div>
    </div>
  )
}

export function Lightbox({ images, index, onClose, onMove }) {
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

export default function ProjectDetails({ funnel, onStart }) {
  const [planKey, setPlanKey] = useState(funnel.floorPlans[0].key)
  const [lightbox, setLightbox] = useState(null)
  const [openFaq, setOpenFaq] = useState(0)
  const plan = funnel.floorPlans.find((item) => item.key === planKey)
  const primary = 'rounded-xl bg-[#1f3d2b] px-6 py-4 font-bold text-white hover:bg-[#14261b]'
  const secondary = 'rounded-xl border border-[#1f3d2b] px-6 py-4 font-bold text-[#1f3d2b] hover:bg-[#1f3d2b] hover:text-white'

  return (
    <div className="bg-[#f7f3ea] text-stone-800">
      {/* Payment plan strip */}
      <section className="border-y border-[#c9a24a]/30 bg-[#1f3d2b] text-white">
        <div className={`${container} grid grid-cols-3 gap-4 py-6 text-center`}>
          <p><span className="block font-serif text-2xl text-[#e2c27a] sm:text-3xl">{funnel.downPaymentPercent}%</span><span className="text-xs text-stone-300 sm:text-sm">Apartments: down payment to book</span></p>
          <p><span className="block font-serif text-2xl text-[#e2c27a] sm:text-3xl">{funnel.possessionPercent}%</span><span className="text-xs text-stone-300 sm:text-sm">Apartments: at possession</span></p>
          <p><span className="block font-serif text-2xl text-[#e2c27a] sm:text-3xl">DHA</span><span className="text-xs text-stone-300 sm:text-sm">Multan, Iqbal Gate</span></p>
        </div>
      </section>

      {/* Rates */}
      <section className="py-14 sm:py-20" id="prices">
        <div className={container}>
          <div className="max-w-2xl"><p className={eyebrow}>Rates & payment plan</p><h2 className={heading}>Transparent per-square-foot pricing</h2><p className="mt-4 text-stone-600">Shops are sold on full payment (one go). Apartments: {funnel.downPaymentPercent}% to book, {funnel.possessionPercent}% at possession. Corner units carry {funnel.cornerPremiumPercent}% extra charges.</p></div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {funnel.rates.map((rate, index) => (
              <article className={`relative rounded-3xl border p-7 ${index === 0 ? 'border-[#1f3d2b] bg-[#14261b] text-white' : 'border-stone-200 bg-white'}`} key={rate.key}>
                {index === 0 && <span className="absolute -top-3 left-7 rounded-full bg-[#c9a24a] px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[#14261b]">Best for investors</span>}
                <h3 className={`text-sm font-bold uppercase tracking-widest ${index === 0 ? 'text-[#e2c27a]' : 'text-[#a8832f]'}`}>{rate.label}</h3>
                <p className="mt-4 font-serif text-4xl">PKR {rate.rate.toLocaleString('en-PK')}</p>
                <p className={`text-sm ${index === 0 ? 'text-stone-300' : 'text-stone-500'}`}>per sq ft</p>
                <p className={`mt-5 text-sm ${index === 0 ? 'text-stone-300' : 'text-stone-600'}`}>{rate.note}</p>
                <button className={`mt-6 w-full rounded-xl px-4 py-3 text-sm font-bold ${index === 0 ? 'bg-[#c9a24a] text-[#14261b]' : 'border border-[#1f3d2b] text-[#1f3d2b] hover:bg-[#1f3d2b] hover:text-white'}`} onClick={() => onStart(rate.label)} type="button">Check availability</button>
              </article>
            ))}
          </div>
          <div className="mt-14"><p className={eyebrow}>Payment plan</p><h3 className="mt-3 font-serif text-2xl text-[#14261b] sm:text-3xl">What each unit costs</h3><p className="mt-2 text-sm text-stone-500">Official rates × unit areas from the floor plans. Exact unit, size and final price are confirmed by our sales team.</p></div>
          <div className="mt-6"><PaymentPlanTable funnel={funnel} onStart={onStart} /></div>
          <div className="mt-14"><p className={eyebrow}>Price calculator</p><h3 className="mt-3 font-serif text-2xl text-[#14261b] sm:text-3xl">How much do you need to book?</h3></div>
          <div className="mt-6"><PriceCalculator funnel={funnel} onStart={onStart} /></div>
        </div>
      </section>

      {/* Shops */}
      <section className="bg-white py-14 sm:py-20" id="shops">
        <div className={`${container} grid items-center gap-10 lg:grid-cols-2`}>
          <button className="group overflow-hidden rounded-3xl" onClick={() => setLightbox(1)} type="button"><img alt="Shops along Main Boulevard" className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" src={funnel.shops.image} /></button>
          <div>
            <p className={eyebrow}>Commercial</p>
            <h2 className={heading}>Double-height shops on Main Boulevard</h2>
            <ul className="mt-6 space-y-3">{funnel.shops.points.map((point) => <li className="flex gap-3 text-stone-700" key={point}><Check />{point}</li>)}</ul>
            <button className={`mt-8 ${primary}`} onClick={() => onStart('Commercial Shop')} type="button">Get shop prices & availability</button>
          </div>
        </div>
      </section>

      {/* Apartments */}
      <section className="py-14 sm:py-20" id="apartments">
        <div className={`${container} grid items-center gap-10 lg:grid-cols-2`}>
          <div className="lg:order-2"><button className="group overflow-hidden rounded-3xl" onClick={() => setLightbox(3)} type="button"><img alt="Apartment lounge" className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" src={funnel.apartments.image} /></button></div>
          <div className="lg:order-1">
            <p className={eyebrow}>Residential</p>
            <h2 className={heading}>Luxury apartments above the avenue</h2>
            <ul className="mt-6 space-y-3">{funnel.apartments.points.map((point) => <li className="flex gap-3 text-stone-700" key={point}><Check />{point}</li>)}</ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <button className={primary} onClick={() => onStart('Apartment')} type="button">Get apartment prices</button>
              <button className={secondary} onClick={() => onStart('Furnished Apartment')} type="button">Furnished option</button>
            </div>
          </div>
        </div>
      </section>

      {/* Gallery */}
      <section className="bg-[#14261b] py-14 sm:py-20" id="gallery">
        <div className={container}>
          <p className={eyebrow}>Gallery</p>
          <h2 className="mt-3 font-serif text-3xl text-white sm:text-4xl">A closer look</h2>
          <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
            {funnel.gallery.map((image, index) => <button className={`group overflow-hidden rounded-2xl ${index === 0 ? 'col-span-2 row-span-2' : ''}`} key={image.src} onClick={() => setLightbox(index)} type="button"><img alt={image.alt} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" src={image.src} style={{ aspectRatio: index === 0 ? '1 / 1' : '4 / 3' }} /></button>)}
          </div>
        </div>
      </section>

      {/* Floor plans */}
      <section className="bg-white py-14 sm:py-20" id="plans">
        <div className={container}>
          <p className={eyebrow}>Floor plans</p>
          <h2 className={heading}>Explore every floor</h2>
          <div className="mt-8 flex gap-2 overflow-x-auto pb-2" role="tablist">
            {funnel.floorPlans.map((item) => <button aria-selected={item.key === planKey} className={`shrink-0 rounded-full px-4 py-2.5 text-sm font-bold transition ${item.key === planKey ? 'bg-[#1f3d2b] text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'}`} key={item.key} onClick={() => setPlanKey(item.key)} role="tab" type="button">{item.label}</button>)}
          </div>
          <button className="mt-4 block w-full overflow-hidden rounded-2xl border border-stone-200" onClick={() => setLightbox({ plan: true })} type="button"><img alt={`${plan.label} floor plan`} className="w-full" loading="lazy" src={plan.src} /></button>
          <p className="mt-3 text-center text-xs text-stone-500">Tap the plan to zoom. Exact unit sizes are shared with your price plan.</p>
        </div>
      </section>

      {/* Amenities */}
      <section className="py-14 sm:py-20">
        <div className={container}>
          <p className={eyebrow}>Amenities</p>
          <h2 className={heading}>Built for business and comfortable living</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {funnel.amenities.map((item, index) => <div className="rounded-2xl border border-stone-200 bg-white p-6" key={item.title}><span className="font-serif text-2xl text-[#c9a24a]">{String(index + 1).padStart(2, '0')}</span><h3 className="mt-3 font-bold text-[#14261b]">{item.title}</h3><p className="mt-1 text-sm text-stone-600">{item.text}</p></div>)}
          </div>
        </div>
      </section>

      {/* Location */}
      <section className="bg-white py-14 sm:py-20" id="location">
        <div className={`${container} grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center`}>
          <div>
            <p className={eyebrow}>Location</p>
            <h2 className={heading}>Main Boulevard, Iqbal Gate — DHA Multan</h2>
            <p className="mt-4 leading-7 text-stone-600">{funnel.address}</p>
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
            {funnel.faqs.map((faq, index) => <div key={faq.q}><button aria-expanded={openFaq === index} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-bold text-[#14261b]" onClick={() => setOpenFaq(openFaq === index ? -1 : index)} type="button">{faq.q}<span className={`text-xl text-[#c9a24a] transition ${openFaq === index ? 'rotate-45' : ''}`}>+</span></button>{openFaq === index && <p className="px-5 pb-5 text-stone-600">{faq.a}</p>}</div>)}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="relative overflow-hidden bg-[#14261b] py-16 text-center text-white sm:py-20">
        <img alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" loading="lazy" src={funnel.shops.image} />
        <div className={`${container} relative`}>
          <h2 className="font-serif text-3xl sm:text-5xl">Secure your unit at <span className="text-[#c9a24a]">{funnel.name}</span> today</h2>
          <p className="mx-auto mt-4 max-w-xl text-stone-300">Apartments from {funnel.downPaymentPercent}% down · Shops on full payment. Answer a few quick questions and get your personalised price plan.</p>
          <button className="mt-8 rounded-xl bg-[#c9a24a] px-8 py-4 font-bold text-[#14261b]" onClick={() => onStart()} type="button">Get my price plan</button>
        </div>
      </section>

      <footer className="bg-[#0e1a13] py-8 pb-24 text-sm text-stone-400 lg:pb-8">
        <div className={`${container} flex items-center gap-3`}><img alt="" className="h-12 w-12 object-contain" src={funnel.logo} /><div><p className="font-serif text-lg text-white">{funnel.name}</p><p>{funnel.address}</p></div></div>
        <p className={`${container} mt-5 text-xs text-stone-500`}>Images are artistic impressions. Rates and payment plan as per the official {funnel.name} payment plan and subject to change.</p>
      </footer>

      {lightbox !== null && (lightbox?.plan
        ? <Lightbox images={[{ src: plan.src, alt: `${plan.label} floor plan` }]} index={0} onClose={() => setLightbox(null)} onMove={() => {}} />
        : <Lightbox images={funnel.gallery} index={lightbox} onClose={() => setLightbox(null)} onMove={(step) => setLightbox((current) => (current + step + funnel.gallery.length) % funnel.gallery.length)} />)}
    </div>
  )
}
