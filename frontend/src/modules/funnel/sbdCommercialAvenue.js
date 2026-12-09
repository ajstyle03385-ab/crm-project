// Ad quiz funnel for SBD Commercial Avenue: one question at a time, and what the visitor sees
// adapts to their answers. Every figure comes from the official payment plan and floor plans.
const base = '/funnel/sbd-commercial-avenue'

const sbdCommercialAvenue = {
  key: 'sbd-commercial-avenue',
  // Tolerates spelling variants such as the CRM's "SBD Commerical Avenue".
  matches: (project) => /sbd\s*comm\w*\s*avenue/i.test(`${project?.name || ''} ${project?.slug || ''}`.replace(/-/g, ' ')),
  name: 'SBD Commercial Avenue',
  location: 'Main Boulevard, Iqbal Gate, DHA Multan',
  // Paste the Facebook (Meta) Pixel ID here to track ad conversions; empty = no pixel.
  metaPixelId: '',
  logo: `${base}/logo.png`,
  defaultImage: `${base}/hero-angle.webp`,
  downPaymentPercent: 30,
  possessionPercent: 70,
  cornerPremiumPercent: 10,

  // Per unit type: rate from the payment plan, the picture shown once chosen, and what we tell the visitor.
  units: {
    'Commercial Shop': {
      rate: 80000,
      image: `${base}/front.webp`,
      highlight: 'Double-height shops (25 ft) with mezzanine, right on Main Boulevard.',
      points: ['Approx. 800 sq ft ground floor + 470 sq ft mezzanine', 'Attached washroom in every shop', 'Covered 7 ft arcade and basement parking'],
    },
    Apartment: {
      rate: 20000,
      typicalSize: 1048,
      image: `${base}/lounge-2.webp`,
      highlight: 'Luxury apartments of approx. 1,050 – 1,800 sq ft above the avenue.',
      points: ['12 ft ceilings, private balcony and light well', 'Lifts, separate apartment entrance', 'Rooftop gym, dining and laundry'],
    },
    'Furnished Apartment': {
      rate: 25000,
      typicalSize: 1048,
      image: `${base}/bedroom-1.webp`,
      highlight: 'Fully furnished apartments — move in or rent out from day one.',
      points: ['Designer interiors, ready to use', '12 ft ceilings, private balcony', 'Rooftop gym, dining and laundry'],
    },
  },

  // Short reassurance shown after each purpose answer, matched to what the visitor wants.
  purposeInsights: {
    'Run my own business': 'A 25 ft double-height shop front on Main Boulevard puts your brand in full view.',
    'To live in': 'Live at a DHA Multan address with basement parking and a rooftop gym.',
    'Investment (value growth)': 'Book with only 30% now — the remaining 70% is due at possession.',
    'Rental income': 'Earn rent from a prime Main Boulevard address in DHA Multan.',
  },

  questions: {
    interest: {
      title: 'What are you looking for?',
      subtitle: 'Answer 4 quick questions to get your personalised price plan.',
      options: [
        { value: 'Commercial Shop', hint: 'Double-height shop with mezzanine', image: `${base}/front.webp` },
        { value: 'Apartment', hint: 'Approx. 1,050 – 1,800 sq ft', image: `${base}/lounge-2.webp` },
        { value: 'Furnished Apartment', hint: 'Move-in ready, fully furnished', image: `${base}/bedroom-1.webp` },
      ],
    },
    purpose: {
      title: 'What is the purpose?',
      byInterest: {
        'Commercial Shop': ['Run my own business', 'Investment (value growth)', 'Rental income'],
        default: ['To live in', 'Investment (value growth)', 'Rental income'],
      },
    },
    budget: {
      title: 'What is your total budget?',
      subtitle: 'You pay only 30% to book — the remaining 70% at possession.',
      byInterest: {
        'Commercial Shop': ['Up to 6 Crore', '6 – 8 Crore', '8 – 11 Crore', '11 Crore +'],
        default: ['Up to 2 Crore', '2 – 3 Crore', '3 – 4 Crore', '4 Crore +'],
      },
    },
    timeline: {
      title: 'When are you planning to buy?',
      options: ['This month', 'Within 1 – 3 months', 'Within 3 – 6 months', 'Just exploring'],
    },
  },
}

export const projectFunnels = [sbdCommercialAvenue]
export const findProjectFunnel = (project) => projectFunnels.find((funnel) => funnel.matches(project)) || null
export default sbdCommercialAvenue
