// Ad quiz funnel for SBD Villas, DHA Multan. Every figure comes from the official payment plan,
// the 6 / 9 / 12 Marla brochures and the master plan.
const base = '/funnel/sbd-villas'

export const villaDownPaymentPercent = 25
export const villaInstalmentMonths = 36
export const villaCornerPremiumPercent = 10
export const villaFullPaymentDiscountPercent = 10

// Official plan: 25% down payment, the balance in 36 equal monthly instalments;
// corner / boulevard park-facing villas +10%. Paying in full at once: 10% discount on the final price.
export function villaPlan(price, { corner = false } = {}) {
  const total = price * (corner ? 1 + villaCornerPremiumPercent / 100 : 1)
  const down = total * villaDownPaymentPercent / 100
  const monthly = (total - down) / villaInstalmentMonths
  const fullPayment = total * (1 - villaFullPaymentDiscountPercent / 100)
  return { total, down, monthly, balance: total - down, fullPayment, fullPaymentSaving: total - fullPayment }
}

// Amounts as on the payment plan: 2.40 Crore, 60 Lac, PKR 833,333.
export const crore = (amount) => `${(amount / 10000000).toFixed(2)} Crore`
export const pkrExact = (amount) => `PKR ${Math.round(amount).toLocaleString('en-US')}`
export function lacOrCrore(amount) {
  if (amount >= 10000000) return `${(amount / 10000000).toFixed(3).replace(/0+$/, '').replace(/\.$/, '')} Crore`
  return `${(amount / 100000).toFixed(1).replace(/\.0$/, '')} Lac`
}

const villa = (key, data) => ({ key, ...data, plan: villaPlan(data.price) })

export const villas = [
  villa('6 Marla Villa', {
    short: '6 Marla',
    price: 24000000,
    plot: "30' × 45'",
    beds: 3,
    bedsSplit: '1 + 2 = 3 bedrooms',
    coveredSqft: 2448,
    floors: [
      { key: 'ground', label: 'Ground Floor', sqft: 1094.71, src: `${base}/plan-6-ground.jpg` },
      { key: 'first', label: 'First Floor', sqft: 1066.71, src: `${base}/plan-6-first.jpg` },
      { key: 'mumty', label: 'Mumty', sqft: 286.4, src: `${base}/plan-6-mumty.jpg` },
    ],
    count: 159,
    image: `${base}/villa-6-marla.webp`,
    highlight: '3-bedroom modern villa on a 30 × 45 plot — 2,448 sq ft covered, ideal for a growing family.',
    points: ['2,448 sq ft covered: ground + first floor + mumty', 'Drawing room, lounge, kitchen and car porch', 'Every bedroom with attached bath and dressing'],
  }),
  villa('9 Marla Villa', {
    short: '9 Marla',
    price: 40000000,
    plot: "37'-6\" × 54'",
    beds: 5,
    bedsSplit: '2 + 3 = 5 bedrooms',
    coveredSqft: 3399,
    floors: [
      { key: 'ground', label: 'Ground Floor', sqft: 1628, src: `${base}/plan-9-ground.jpg` },
      { key: 'first', label: 'First Floor', sqft: 1475, src: `${base}/plan-9-first.jpg` },
      { key: 'mumty', label: 'Mumty', sqft: 296, src: `${base}/plan-9-mumty.jpg` },
    ],
    count: 62,
    image: `${base}/villa-9-marla.webp`,
    highlight: '5-bedroom family villa — 3,399 sq ft covered, with a two-car porch. Only 62 in the community.',
    points: ['3,399 sq ft covered: ground + first floor + mumty', '2 bedrooms downstairs, 3 upstairs', 'Two-car porch, drawing room and family lounge'],
  }),
  villa('12 Marla Villa', {
    short: '12 Marla',
    price: 45000000,
    plot: "45' × 60'",
    beds: 5,
    bedsSplit: '2 + 3 = 5 bedrooms',
    coveredSqft: 4029,
    floors: [
      { key: 'ground', label: 'Ground Floor', sqft: 2025, src: `${base}/plan-12-ground.jpg` },
      { key: 'first', label: 'First Floor', sqft: 1718, src: `${base}/plan-12-first.jpg` },
      { key: 'mumty', label: 'Mumty', sqft: 286, src: `${base}/plan-12-mumty.jpg` },
    ],
    count: 84,
    image: `${base}/villa-12-marla.webp`,
    highlight: 'The flagship 5-bedroom villa — 4,029 sq ft covered on a 45 × 60 plot, two-car porch.',
    points: ['4,029 sq ft covered: ground + first floor + mumty', 'Separate drawing & dining, family lounge', 'Two-car porch, lobby and separate stair hall'],
  }),
]

const byKey = Object.fromEntries(villas.map((item) => [item.key, item]))

const sbdVillas = {
  key: 'sbd-villas',
  layout: 'villas',
  // Only SBD Villas (never Serene / ATC / Rumanza Villas), by name or link.
  matches: (project) => /\bsbd\s*villas?\b/i.test(`${project?.name || ''} ${project?.slug || ''}`.replace(/-/g, ' ')),
  name: 'SBD Villas',
  tagline: 'An Elevated Lifestyle Destination',
  location: 'DHA Multan',
  address: 'SBD Villas, DHA Multan',
  salesOffice: 'Ritz Arcade, 1st Floor, Nawaz Group of Companies, Main Jinnah Boulevard, DHA Multan',
  website: 'www.sbdvillas.org',
  mapQuery: 'DHA Multan',
  // Paste the Facebook (Meta) Pixel ID here to track ad conversions; empty = no pixel.
  metaPixelId: '1316393257338082',
  logo: `${base}/logo-light.png`,
  logoOnLight: `${base}/logo.png`,
  defaultImage: `${base}/villa-12-marla.webp`,
  masterPlan: `${base}/master-plan.jpg`,
  downPaymentPercent: villaDownPaymentPercent,
  instalmentMonths: villaInstalmentMonths,
  cornerPremiumPercent: villaCornerPremiumPercent,
  fullPaymentDiscountPercent: villaFullPaymentDiscountPercent,
  villas,

  // Brand colours from the SBD Villas logo: slate navy and bronze.
  theme: {
    '--color-f-ink': '#1b2130',
    '--color-f-ink-2': '#343d54',
    '--color-f-accent': '#b98049',
    '--color-f-accent-light': '#e4bd8b',
    '--color-f-accent-dark': '#8c5a2b',
    '--color-f-cream': '#fbf8f4',
    '--color-f-cream-2': '#f6f0e8',
  },

  copy: {
    belowBudgetTitle: 'You need the down payment ready to book',
    belowBudgetText: () => `Booking a villa needs the ${villaDownPaymentPercent}% down payment. Our consultants call buyers who can arrange it — choose a higher amount if you can, or come back when it is ready.`,
    heroTitle: 'Own a modern villa in',
    heroTitleAccent: 'DHA Multan',
    heroSubtitle: 'A gated community of only 305 villas. Book with 25% down payment — the rest in 36 easy monthly instalments. Pay in full and get 10% discount.',
    heroStats: [
      { value: '25%', label: 'Down payment' },
      { value: '36', label: 'Monthly instalments' },
      { value: '305', label: 'Villas only' },
    ],
    mobileTitle: 'Get your villa price & instalment plan',
    mobileTagline: '25% down payment · balance in 36 months',
    contactSubtitle: 'Our consultant will call you with the villas available right now, the floor plan and your exact instalment schedule.',
    notePlaceholder: 'e.g. I want a park-facing villa, or I live abroad — please call after 8 pm',
    cta: 'Get My Villa Plan',
    // How the CRM lead message labels the "How much can you arrange now?" answer.
    budgetLabel: 'Can arrange now:',
    stickyCta: 'Get My Villa Plan',
    detailsLink: 'See prices, floor plans & master plan',
    pageTitle: 'SBD Villas, DHA Multan — Get your villa price plan',
    thankYouLine: (lead) => `We will share the ${lead.interest ? lead.interest.replace(' Villa', ' villas') : 'villas'} available now, the floor plan and your exact instalment schedule.`,
  },

  units: byKey,

  // The visitor's plan on the last step, from the official payment plan.
  planRows: (answers) => {
    const item = byKey[answers.interest]
    const full = /full payment/i.test(answers.payment || '')
    if (!item) return [['Villa', answers.interest], ['Payment', answers.payment], ['Ready now', answers.budget]]
    const corner = villaPlan(item.price, { corner: true })
    return [
      ['Villa', `${item.short} · ${item.beds} bed · ${item.coveredSqft.toLocaleString('en-US')} sq ft`],
      ['Price', `PKR ${crore(item.price)}`],
      ['Corner / park facing', `PKR ${crore(corner.total)} (+${villaCornerPremiumPercent}%)`],
      full ? [`Full payment (${villaFullPaymentDiscountPercent}% discount)`, `PKR ${crore(item.plan.fullPayment)}`] : null,
      full ? ['You save', `PKR ${lacOrCrore(item.plan.fullPaymentSaving)}`] : null,
      !full ? [`Down payment (${villaDownPaymentPercent}%)`, `PKR ${lacOrCrore(item.plan.down)}`] : null,
      !full ? ['Monthly instalment', `${pkrExact(item.plan.monthly)} × ${villaInstalmentMonths}`] : null,
      ['Ready now', answers.budget],
    ]
  },

  // The reassurance shown above each question, built from the previous answers.
  insightFor: (step, answers) => {
    const item = byKey[answers.interest]
    if (step === 'purpose') return item?.highlight
    if (step === 'payment') return sbdVillas.purposeInsights[answers.purpose]
    if (step === 'budget' && item) {
      return /full payment/i.test(answers.payment || '')
        ? `Pay in full and get ${villaFullPaymentDiscountPercent}% discount: the ${item.short} villa for PKR ${crore(item.plan.fullPayment)} instead of ${crore(item.price)}.`
        : `To book a ${item.short} villa you need PKR ${lacOrCrore(item.plan.down)} — then ${pkrExact(item.plan.monthly)} a month for ${villaInstalmentMonths} months.`
    }
    if (step === 'timeline' && item) return `Only ${item.count} ${item.short} villas in the whole community — corner and park-facing ones go first.`
    return ''
  },

  purposeInsights: {
    'To live with my family': 'A gated community with a mosque, club house and 25+ kanals of parks — right in DHA Multan.',
    'Investment (value growth)': 'Lock today\'s price with 25% down — pay the rest over 36 months while the community develops.',
    'Rental income': 'Rent out a modern, newly designed villa in a gated DHA Multan community.',
    'I live abroad (overseas)': 'Book from abroad: our team shares plans and updates on WhatsApp, and your family can visit the site for you.',
  },

  otherPlaceholders: {
    interest: 'e.g. Two villas, or a 10 Marla size',
    purpose: 'e.g. For my parents',
    payment: 'e.g. 50% now, rest in instalments',
    budget: 'e.g. 80 Lac',
    timeline: 'e.g. After selling my plot',
  },

  // Payment comes before "how much can you arrange", so that answer can be read against the plan.
  steps: ['interest', 'purpose', 'payment', 'budget', 'timeline', 'contact'],
  // "Less than the down payment" means the visitor cannot book yet: they are not asked for their number.
  lowestBudgetBelowPrice: true,

  questions: {
    interest: {
      title: 'Which villa suits you?',
      subtitle: 'Answer 5 quick questions to get your personal price & instalment plan.',
      options: villas.map((item) => ({ value: item.key, hint: `${item.beds} bed · ${item.coveredSqft.toLocaleString('en-US')} sq ft · PKR ${crore(item.price)}`, image: item.image })),
    },
    purpose: {
      title: 'What is the villa for?',
      options: ['To live with my family', 'Investment (value growth)', 'Rental income', 'I live abroad (overseas)'],
    },
    payment: {
      title: 'How would you like to pay?',
      byInterest: {
        ...Object.fromEntries(villas.map((item) => [item.key, [
          { value: '25% down + 36 monthly instalments', hint: `PKR ${lacOrCrore(item.plan.down)} now, then ${pkrExact(item.plan.monthly)} a month` },
          { value: 'Full payment at once', hint: `${villaFullPaymentDiscountPercent}% discount — PKR ${crore(item.plan.fullPayment)} instead of ${crore(item.price)}` },
        ]])),
        default: [
          { value: '25% down + 36 monthly instalments', hint: 'The official payment plan' },
          { value: 'Full payment at once', hint: `${villaFullPaymentDiscountPercent}% discount on the full price` },
        ],
      },
    },
    // Lowest first: the first band is below the down payment, so it never scores a lead as Hot.
    budget: {
      title: 'How much can you arrange now?',
      subtitle: 'This helps us show you the right villa — there is no wrong answer.',
      byInterest: {
        ...Object.fromEntries(villas.map((item) => [item.key, [
          { value: `Less than ${lacOrCrore(item.plan.down)}`, hint: `Below the ${villaDownPaymentPercent}% down payment — we will suggest options` },
          { value: `${lacOrCrore(item.plan.down)} (down payment ready)`, hint: `Covers the ${villaDownPaymentPercent}% booking for a ${item.short} villa` },
          { value: 'More than the down payment', hint: 'Room for a corner / park-facing villa' },
          { value: `Full amount (${crore(item.plan.fullPayment)} +)`, hint: `Ready to pay in full — with the ${villaFullPaymentDiscountPercent}% discount` },
        ]])),
        default: ['Less than 60 Lac', '60 Lac – 1.2 Crore', 'More than 1.2 Crore', 'Full amount ready'],
      },
    },
    timeline: {
      title: 'When do you want to book?',
      // 'Just exploring' must stay last: the last option scores a lead as Cold.
      options: ['This month', 'Within 1 – 3 months', 'Within 3 – 6 months', 'Just exploring'],
    },
  },

  // Community figures from the master plan.
  community: {
    totalKanals: 286.93,
    acres: 35.87,
    stats: [
      { value: '35.87', label: 'Acres, gated' },
      { value: '305', label: 'Villas only' },
      { value: '80 ft', label: 'Main boulevard' },
      { value: '25.78', label: 'Kanals of parks' },
    ],
    landUse: [
      { label: '6 Marla villas', value: '159 villas' },
      { label: '9 Marla villas', value: '62 villas' },
      { label: '12 Marla villas', value: '84 villas' },
      { label: 'Parks & green areas', value: '25.78 kanals' },
      { label: 'Mosque', value: '4.81 kanals' },
      { label: 'Community centre & club', value: '2.40 kanals' },
      { label: 'Apartment building', value: '6.33 kanals' },
      { label: 'Commercial', value: '12 shops' },
      { label: 'Parking', value: '72 cars' },
      { label: 'Main boulevard', value: '80 ft wide' },
    ],
  },

  amenities: [
    { title: 'Gated main entrance', text: 'One secured entry from the 102 ft Road #07' },
    { title: '80 ft main boulevard', text: 'Landscaped boulevard with 40 ft streets inside' },
    { title: '25.78 kanals of parks', text: 'Green belts and parks between the streets' },
    { title: 'Grand mosque', text: 'A 4.81-kanal mosque inside the community' },
    { title: 'Community centre & club', text: 'A 2.40-kanal club house for residents' },
    { title: 'Commercial shops', text: '12 shops for daily needs, within walking distance' },
    { title: 'Own water tank', text: 'Overhead water tank for the community' },
    { title: 'Visitor parking', text: 'Dedicated parking for 72 cars' },
  ],

  faqs: [
    { q: 'What is the payment plan?', a: 'Pay 25% as down payment to book. The balance is paid in 36 equal monthly instalments. Or pay the full amount at once and get a 10% discount.' },
    { q: 'Is there a discount for full payment?', a: 'Yes. Pay the full amount at once and get 10% discount: 6 Marla PKR 2.16 Crore, 9 Marla PKR 3.60 Crore, 12 Marla PKR 4.05 Crore.' },
    { q: 'What are the prices?', a: '6 Marla: PKR 2.40 Crore (60 Lac down, PKR 500,000 a month). 9 Marla: PKR 4.00 Crore (1 Crore down, PKR 833,333 a month). 12 Marla: PKR 4.50 Crore (1.125 Crore down, PKR 937,500 a month).' },
    { q: 'Are corner and park-facing villas priced differently?', a: 'Yes. Corner and boulevard park-facing villas carry 10% extra charges in every category.' },
    { q: 'How big are the villas?', a: '6 Marla: 30 × 45 plot, 3 bedrooms, 2,448 sq ft covered. 9 Marla: 37.5 × 54 plot, 5 bedrooms, 3,399 sq ft covered. 12 Marla: 45 × 60 plot, 5 bedrooms, 4,029 sq ft covered.' },
    { q: 'Where is SBD Villas?', a: 'In DHA Multan, entered from the 102 ft wide Road #07. Our sales office is at Ritz Arcade, 1st Floor, Nawaz Group of Companies, Main Jinnah Boulevard, DHA Multan.' },
    { q: 'I live abroad. Can I book?', a: 'Yes. Leave your number with your country code — our consultant shares the plans, availability and payment details on WhatsApp, and your family can visit the site on your behalf.' },
    { q: 'What facilities does the community have?', a: 'A gated entrance, an 80 ft main boulevard, 25.78 kanals of parks, a 4.81-kanal mosque, a community centre & club, 12 commercial shops, a water tank and parking for 72 cars.' },
  ],
}

export default sbdVillas
