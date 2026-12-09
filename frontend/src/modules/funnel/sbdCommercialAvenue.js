// Landing-page (ad funnel) content for SBD Commercial Avenue.
// Every figure here comes from the official payment plan and floor plans supplied by the company.
const base = '/funnel/sbd-commercial-avenue'

const sbdCommercialAvenue = {
  key: 'sbd-commercial-avenue',
  // Tolerates spelling variants such as the CRM's "SBD Commerical Avenue".
  matches: (project) => /sbd\s*comm\w*\s*avenue/i.test(`${project?.name || ''} ${project?.slug || ''}`.replace(/-/g, ' ')),
  name: 'SBD Commercial Avenue',
  tagline: 'Shops & Luxury Apartments',
  location: 'Main Boulevard, Iqbal Gate, DHA Multan',
  address: 'SBD K-73 Main Boulevard, Iqbal Gate, DHA Multan',
  phone: '+92 307 0100 100',
  phoneHref: 'tel:+923070100100',
  whatsapp: '923070100100',
  email: 'Info@sbdcommercialavenue.com',
  website: 'www.sbdcommercialavenue.com',
  // Paste the Facebook (Meta) Pixel ID here to track ad conversions; empty = no pixel.
  metaPixelId: '',
  mapQuery: 'Iqbal Gate, DHA Multan',
  logo: `${base}/logo.png`,
  images: {
    hero: `${base}/hero-angle.webp`,
    front: `${base}/front.webp`,
    side: `${base}/side.webp`,
  },
  rates: [
    { key: 'commercial', label: 'Commercial Shop', rate: 80000, note: 'Double-height shops with mezzanine', defaultSize: 800 },
    { key: 'apartment', label: 'Apartment', rate: 20000, note: 'Luxury apartment, unfurnished', defaultSize: 1048 },
    { key: 'furnished', label: 'Furnished Apartment', rate: 25000, note: 'Move-in ready, fully furnished', defaultSize: 1048 },
  ],
  downPaymentPercent: 30,
  possessionPercent: 70,
  cornerPremiumPercent: 10,
  interests: ['Commercial Shop', 'Apartment', 'Furnished Apartment', 'Investment (rental income)'],
  // Step-by-step qualifying form. Budget bands follow the published rates (shop ~800+ sq ft at 80,000; apartments ~1,050–1,800 sq ft at 20,000–25,000).
  questions: {
    interest: {
      title: 'What are you looking for?',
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
  stats: [
    { value: '18', label: 'Double-height shops' },
    { value: '90', label: 'Apartments on 5 floors' },
    { value: '30%', label: 'Down payment to book' },
    { value: '70%', label: 'At possession' },
  ],
  shops: {
    image: `${base}/front.webp`,
    points: [
      'Prime frontage on Main Boulevard, Iqbal Gate, DHA Multan',
      'Double-height shops (25 ft ceiling) with private mezzanine floor',
      'Approx. 800 sq ft ground floor + 470 sq ft mezzanine (typical shop)',
      'Attached washroom in every shop',
      'Covered 7 ft arcade walkway along the shop fronts',
      'Basement parking for customers and staff',
    ],
  },
  apartments: {
    image: `${base}/lounge-2.webp`,
    points: [
      '90 apartments across 5 residential floors',
      'Units of approx. 1,050 sq ft and approx. 1,800 sq ft',
      '12 ft ceilings, private balcony and natural light well',
      'Separate apartment entrance and lobbies with lifts',
      'Fully furnished option available',
      'Rooftop gym, dining area and laundry for residents',
    ],
  },
  amenities: [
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
    { q: 'How much do I pay to book a unit?', a: 'Book any unit with just 30% down payment. The remaining 70% is paid at possession.' },
    { q: 'What are the current rates?', a: 'Commercial shops are PKR 80,000 per sq ft, apartments PKR 20,000 per sq ft and furnished apartments PKR 25,000 per sq ft.' },
    { q: 'Are corner units priced differently?', a: 'Yes. Corner units carry 10% extra charges.' },
    { q: 'Where is the project located?', a: 'SBD K-73, Main Boulevard, Iqbal Gate, DHA Multan.' },
    { q: 'Can I see the floor plans?', a: 'Yes — view the floor plans on this page, or leave your number and our consultant will share the complete brochure on WhatsApp.' },
  ],
}

export const projectFunnels = [sbdCommercialAvenue]
export const findProjectFunnel = (project) => projectFunnels.find((funnel) => funnel.matches(project)) || null
export default sbdCommercialAvenue
