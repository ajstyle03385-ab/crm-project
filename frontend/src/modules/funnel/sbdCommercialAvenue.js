// Ad quiz funnel for SBD Commercial Avenue: one question at a time, and what the visitor sees
// adapts to their answers. Every figure comes from the official payment plan and floor plans.
const base = '/funnel/sbd-commercial-avenue'

const sbdCommercialAvenue = {
  key: 'sbd-commercial-avenue',
  // Tolerates spelling variants such as the CRM's "SBD Commerical Avenue".
  matches: (project) => /sbd\s*comm\w*\s*avenue/i.test(`${project?.name || ''} ${project?.slug || ''}`.replace(/-/g, ' ')),
  name: 'SBD Commercial Avenue',
  location: 'Main Boulevard, Iqbal Gate, DHA Multan',
  address: 'SBD K-73 Main Boulevard, Iqbal Gate, DHA Multan',
  mapQuery: 'Iqbal Gate, DHA Multan',
  // Paste the Facebook (Meta) Pixel ID here to track ad conversions; empty = no pixel.
  metaPixelId: '1316393257338082',
  logo: `${base}/logo.png`,
  defaultImage: `${base}/hero-angle.webp`,
  rates: [
    { key: 'commercial', label: 'Commercial Shop', rate: 80000, note: 'Rate on total area incl. mezzanine · full payment', defaultSize: 1272, fullPaymentOnly: true },
    { key: 'apartment', label: 'Apartment', rate: 20000, note: 'Luxury apartment, unfurnished', defaultSize: 1049 },
    { key: 'furnished', label: 'Furnished Apartment', rate: 25000, note: 'Move-in ready, fully furnished', defaultSize: 1049 },
  ],
  downPaymentPercent: 30,
  possessionPercent: 70,
  cornerPremiumPercent: 10,
  // No instalment plan on this project. Apartments: pay 30% to book and 70% at possession, or pay in full.
  // Shops are sold on full payment only (fullPaymentOnly below): the 30 / 70 plan does not apply to them.
  instalmentsAvailable: false,

  // Per unit type: rate from the payment plan, the picture shown once chosen, and what we tell the visitor.
  units: {
    'Commercial Shop': {
      rate: 80000,
      // Total area per the floor plans (ground floor + mezzanine), e.g. Shop-04 837.99 and Shop-05 1,272.14 sq ft.
      sizes: [{ label: 'Smaller shop', sqft: 838 }, { label: 'Typical shop', sqft: 1272 }],
      image: `${base}/front.webp`,
      // Shops are sold on full payment only: the quiz skips the payment question and no 30 / 70 split is shown.
      fullPaymentOnly: true,
      highlight: 'Double-height shops (25 ft) with mezzanine, right on Main Boulevard. Sold on full payment.',
      points: ['Full payment — one go', 'Typical shop approx. 1,270 sq ft (800 ground + 470 mezzanine)', 'Attached washroom in every shop', 'Covered 7 ft arcade and basement parking'],
    },
    Apartment: {
      rate: 20000,
      // Apartment areas per the floor plans, e.g. No. 105 1,048.82 and No. 104 1,800.12 sq ft.
      sizes: [{ label: '1 Bed', sqft: 1049 }, { label: '2 Bed', sqft: 1800 }],
      image: `${base}/lounge-2.webp`,
      highlight: '1 Bed (≈ 1,050 sq ft) and 2 Bed (≈ 1,800 sq ft) luxury apartments above the avenue.',
      points: ['12 ft ceilings, private balcony and light well', 'Lifts, separate apartment entrance', 'Rooftop gym, dining and laundry'],
    },
    'Furnished Apartment': {
      rate: 25000,
      sizes: [{ label: '1 Bed', sqft: 1049 }, { label: '2 Bed', sqft: 1800 }],
      image: `${base}/bedroom-1.webp`,
      highlight: 'Fully furnished 1 Bed and 2 Bed apartments — move in or rent out from day one.',
      points: ['Designer interiors, ready to use', '12 ft ceilings, private balcony', 'Rooftop gym, dining and laundry'],
    },
  },

  // Short reassurance shown after each purpose answer, matched to what the visitor wants.
  purposeInsights: {
    'Run my own business': 'A 25 ft double-height shop front on Main Boulevard puts your brand in full view.',
    'To live in': 'Live at a DHA Multan address with basement parking and a rooftop gym.',
    'Investment (value growth)': 'Own a unit on Main Boulevard, DHA Multan — apartments book with just 30% down.',
    'Rental income': 'Earn rent from a prime Main Boulevard address in DHA Multan.',
  },

  // The first budget band is below the cheapest unit: those leads are scored Cold.
  lowestBudgetBelowPrice: true,
  // A shop budget too low for a shop is offered the apartments instead.
  cheaperOption: { interest: 'Apartment', label: 'See Apartments — from approx. 2.1 Crore' },

  questions: {
    interest: {
      title: 'What are you looking for?',
      subtitle: 'Answer 5 quick questions to get your personalised price plan.',
      options: [
        { value: 'Commercial Shop', hint: 'Double-height shop with mezzanine · from approx. 6.7 Crore, full payment', image: `${base}/front.webp` },
        { value: 'Apartment', hint: '1 Bed (≈ 1,050 sq ft) or 2 Bed (≈ 1,800 sq ft) · from approx. 2.1 Crore', image: `${base}/lounge-2.webp` },
        { value: 'Furnished Apartment', hint: '1 Bed or 2 Bed, move-in ready · from approx. 2.6 Crore', image: `${base}/bedroom-1.webp` },
      ],
    },
    purpose: {
      title: 'What is the purpose?',
      byInterest: {
        'Commercial Shop': ['Run my own business', 'Investment (value growth)', 'Rental income'],
        default: ['To live in', 'Investment (value growth)', 'Rental income'],
      },
    },
    // Bands follow the real unit totals (rate × floor-plan area; corner units +10%), lowest band = below the cheapest unit.
    budget: {
      title: 'What is your total budget?',
      subtitle: 'Book with 30% — the rest at possession.',
      subtitleByInterest: { 'Commercial Shop': 'Shops are sold on full payment — choose the closest total.' },
      byInterest: {
        'Commercial Shop': [
          { value: 'Under 6.5 Crore' },
          { value: '6.5 – 9 Crore', hint: 'Smaller shop, approx. 840 sq ft — about 6.7 Crore' },
          { value: '9 – 11 Crore', hint: 'Typical shop, approx. 1,270 sq ft — about 10.2 Crore' },
          { value: '11 Crore +', hint: 'Corner shop (+10%) or more than one shop' },
        ],
        Apartment: [
          { value: 'Under 2 Crore' },
          { value: '2 – 3 Crore', hint: '1 Bed, approx. 1,050 sq ft — about 2.1 Crore' },
          { value: '3 – 4 Crore', hint: '2 Bed, approx. 1,800 sq ft — about 3.6 Crore' },
          { value: '4 Crore +', hint: 'Corner unit (+10%) or more than one unit' },
        ],
        'Furnished Apartment': [
          { value: 'Under 2.5 Crore' },
          { value: '2.5 – 3.5 Crore', hint: '1 Bed, approx. 1,050 sq ft — about 2.6 Crore' },
          { value: '3.5 – 5 Crore', hint: '2 Bed, approx. 1,800 sq ft — about 4.5 Crore' },
          { value: '5 Crore +', hint: 'Corner unit (+10%) or more than one unit' },
        ],
        default: ['Under 2 Crore', '2 – 3 Crore', '3 – 4 Crore', '4 Crore +'],
      },
    },
    payment: {
      title: 'How would you like to pay?',
      options: [
        { value: '30% now, 70% at possession', hint: 'The standard payment plan' },
        { value: 'Full payment at once', hint: 'Pay the total in one go' },
      ],
    },
    timeline: {
      title: 'When are you planning to buy?',
      // 'Just exploring' must stay last: the last option scores a lead as Cold.
      options: ['This month', 'Within 1 – 3 months', 'Within 3 – 6 months', 'Ready to move unit', 'Just exploring'],
    },
  },

  copy: {
    heroSubtitle: 'A B+G+7 building on Main Boulevard, DHA Multan. Apartments from just 30% down — the remaining 70% at possession. Shops on full payment.',
    mobileTagline: 'Apartments: 30% to book · Shops: full payment',
  },

  // Project details shown below the quiz.
  shops: {
    image: `${base}/front.webp`,
    points: [
      'Sold on full payment — one go (the 30% / 70% plan is for apartments)',
      'Prime frontage on Main Boulevard, Iqbal Gate, DHA Multan',
      'B+G+7 building: basement, ground floor and 7 floors above',
      'Double-height shops (25 ft ceiling) with private mezzanine floor',
      'Typical shop approx. 1,270 sq ft: 800 sq ft ground floor + 470 sq ft mezzanine',
      'Attached washroom in every shop',
      'Covered 7 ft arcade walkway along the shop fronts',
      'Basement parking for customers and staff',
    ],
  },
  apartments: {
    image: `${base}/lounge-2.webp`,
    points: [
      '90 apartments across 5 residential floors',
      '1 Bed (approx. 1,050 sq ft) and 2 Bed (approx. 1,800 sq ft) apartments, each bedroom with attached bath',
      '12 ft ceilings, private balcony and natural light well',
      'Separate apartment entrance and lobbies with lifts',
      'Fully furnished option available',
      'Rooftop gym, dining area and laundry for residents',
    ],
  },
  amenities: [
    { title: 'B+G+7 Building', text: 'Basement, ground floor and 7 floors above' },
    { title: 'Basement Parking', text: 'Dedicated parking level with ramp access' },
    { title: 'Rooftop Gym', text: 'Fitness area for residents on the roof' },
    { title: 'Rooftop Dining', text: 'Dining hall with kitchen and reception' },
    { title: 'Lifts & Lobbies', text: 'Two lift cores with separate lobbies' },
    { title: 'Laundry', text: 'Shared rooftop laundry facility' },
    { title: 'Emergency Stairs', text: 'Steel emergency staircases on both ends' },
  ],
  gallery: [
    { src: `${base}/hero-angle.webp`, alt: 'SBD Commercial Avenue exterior at dusk' },
    { src: `${base}/front.webp`, alt: 'Front elevation with shops on Main Boulevard' },
    { src: `${base}/side.webp`, alt: 'Side elevation with emergency staircase' },
    { src: `${base}/lounge-2.webp`, alt: 'Apartment lounge' },
    { src: `${base}/lounge-1.webp`, alt: 'Apartment lounge with fireplace' },
    { src: `${base}/bedroom-1.webp`, alt: 'Master bedroom' },
    { src: `${base}/bedroom-3.webp`, alt: 'Bedroom with balcony view' },
    { src: `${base}/kitchen.webp`, alt: 'Modern kitchen' },
    { src: `${base}/bath.webp`, alt: 'Bathroom' },
  ],
  floorPlans: [
    { key: 'ground', label: 'Ground Floor · Shops', src: `${base}/plan-ground-shops.jpg` },
    { key: 'mezzanine', label: 'Mezzanine · Shops', src: `${base}/plan-mezzanine.jpg` },
    { key: 'apartments', label: 'Apartment Floors (1–5)', src: `${base}/plan-apartments.jpg` },
    { key: 'basement', label: 'Basement Parking', src: `${base}/plan-basement.jpg` },
    { key: 'rooftop', label: 'Rooftop', src: `${base}/plan-rooftop.jpg` },
  ],
  faqs: [
    { q: 'Do you offer instalments?', a: 'No. Shops are sold on full payment only. Apartments: book with 30% and pay the remaining 70% at possession, or pay the full amount in one go.' },
    { q: 'Can I book a shop with 30%?', a: 'No. The 30% / 70% plan is for apartments only. Commercial shops are sold on full payment in one go.' },
    { q: 'Is the mezzanine included in the shop price?', a: 'The shop rate of PKR 80,000 per sq ft applies to the total area — ground floor plus mezzanine. A typical shop of approx. 1,270 sq ft comes to about PKR 10.2 Crore.' },
    { q: 'How much do I pay to book a unit?', a: 'Apartments: book with just 30% down payment and pay the remaining 70% at possession. Shops: full payment in one go.' },
    { q: 'What are the current rates?', a: 'Commercial shops are PKR 80,000 per sq ft, apartments PKR 20,000 per sq ft and furnished apartments PKR 25,000 per sq ft.' },
    { q: 'Are corner units priced differently?', a: 'Yes. Corner units carry 10% extra charges.' },
    { q: 'Where is the project located?', a: 'SBD K-73, Main Boulevard, Iqbal Gate, DHA Multan.' },
    { q: 'Can I see the floor plans?', a: 'Yes — view every floor plan on this page. Our consultant shares the complete brochure and exact unit sizes with your price plan.' },
  ],
}

export default sbdCommercialAvenue
