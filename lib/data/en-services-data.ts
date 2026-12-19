// ─── EN Service Pages Data ───
// Standalone data for English service pages targeting Porto expats/tourists/Airbnb owners
// Completely independent from the PT programmatic SEO system (lib/seo-pages-data.ts)

export interface EnServicePage {
  slug: string
  serviceType: string
  isEmergency: boolean
  isEnglishSpeaking: boolean

  // SEO
  metaTitle: string
  metaDescription: string
  canonicalPath: string

  // Content
  heroTitle: string
  heroSubtitle: string
  features: { icon: string; title: string; description: string }[]
  problemsWeSolve: string[]
  coverageAreas: string[]
  faqs: { question: string; answer: string }[]

  // Schema.org
  schemaServiceType: string

  // Cross-links
  ptEquivalentSlug: string | null
  relatedEnSlugs: string[]
}

export const EN_SERVICE_PAGES: EnServicePage[] = [
  // ─── 1. Plumber in Porto ───
  {
    slug: 'plumber-porto',
    serviceType: 'Plumber',
    isEmergency: false,
    isEnglishSpeaking: false,
    metaTitle: 'Plumber in Porto | Verified Professionals',
    metaDescription: 'Need a plumber in Porto? VITFIX connects you with verified, English-speaking plumbers. Free quotes, fast response. Serving Porto, Gaia, Matosinhos and beyond.',
    canonicalPath: '/en/plumber-porto/',
    heroTitle: 'Reliable Plumber in Porto',
    heroSubtitle: 'Get connected with verified plumbing professionals who speak English. Free quotes within 24 hours, no commitment required.',
    features: [
      { icon: '\ud83d\udebf', title: 'Pipe Repair & Replacement', description: 'Fix leaking, burst or corroded pipes in your home, apartment or rental property.' },
      { icon: '\ud83d\udca7', title: 'Leak Detection & Repair', description: 'Advanced leak detection to locate hidden water leaks behind walls and under floors.' },
      { icon: '\ud83c\udf21\ufe0f', title: 'Water Heater Services', description: 'Installation, repair and maintenance of gas and electric water heaters and boilers.' },
      { icon: '\ud83d\udec1', title: 'Bathroom Plumbing', description: 'Complete bathroom plumbing for renovations, new builds and Airbnb properties.' },
      { icon: '\ud83d\udeb0', title: 'Tap & Faucet Repair', description: 'Fix dripping taps, replace old faucets and upgrade kitchen or bathroom fixtures.' },
      { icon: '\ud83c\udfda\ufe0f', title: 'Drain Unblocking', description: 'Professional drain clearing for sinks, showers, toilets and main sewer lines.' },
    ],
    problemsWeSolve: [
      'Dripping or leaking taps and pipes',
      'Blocked drains and toilets',
      'Low water pressure issues',
      'Water heater not working',
      'Burst pipe emergency',
      'Bathroom or kitchen renovation plumbing',
      'Sewer smell in the house',
      'Water damage from hidden leaks',
    ],
    coverageAreas: ['Porto', 'Vila Nova de Gaia', 'Matosinhos', 'Maia', 'Gondomar', 'Valongo', 'Marco de Canaveses', 'Penafiel'],
    faqs: [
      { question: 'How quickly can a plumber come to my property in Porto?', answer: 'Our verified plumbers can usually respond within 2-4 hours for urgent issues, and schedule a visit within 24 hours for non-urgent work. Emergency services are available 24/7.' },
      { question: 'Do your plumbers speak English?', answer: 'Yes, all professionals on our platform serving the Porto expat community are English-speaking or have translation support available to ensure clear communication.' },
      { question: 'How much does a plumber cost in Porto?', answer: 'The price depends on the job: the type of repair, access to the pipes, the parts needed and how urgent it is. You receive a free, detailed quote before any work starts, so you know the cost upfront.' },
      { question: 'Are your plumbers verified and insured?', answer: 'Yes. Before any professional joins VITFIX, we verify their identity, their qualifications and their professional liability insurance (RC Pro).' },
      { question: 'Can you help with plumbing for my Airbnb property?', answer: 'Absolutely. We provide reliable plumbing services for rental properties in Porto, including Airbnb listings.' },
    ],
    schemaServiceType: 'Plumbing',
    ptEquivalentSlug: 'canalizador-marco-de-canaveses',
    relatedEnSlugs: ['emergency-plumber-porto', 'english-speaking-plumber-porto', 'handyman-porto'],
  },

  // ─── 2. Emergency Plumber Porto ───
  {
    slug: 'emergency-plumber-porto',
    serviceType: 'Emergency Plumber',
    isEmergency: true,
    isEnglishSpeaking: false,
    metaTitle: 'Emergency Plumber Porto | 24/7 Available',
    metaDescription: 'Burst pipe? Flooding? Get an emergency plumber in Porto within 1 hour. 24/7 English-speaking plumbing service. Call or WhatsApp now.',
    canonicalPath: '/en/emergency-plumber-porto/',
    heroTitle: 'Emergency Plumber in Porto \u2014 Available 24/7',
    heroSubtitle: 'Burst pipe, flooding or major leak? Our verified emergency plumbers respond within 1 hour across Porto. English-speaking service guaranteed.',
    features: [
      { icon: '\u23f0', title: '24/7 Emergency Response', description: 'Round-the-clock availability including weekends and public holidays.' },
      { icon: '\u26a1', title: 'Fast Response Time', description: 'Average arrival time of 45 minutes across the Porto metropolitan area.' },
      { icon: '\ud83d\udca7', title: 'Burst Pipe Repair', description: 'Immediate containment and repair of burst pipes to prevent water damage.' },
      { icon: '\ud83c\udf0a', title: 'Flood Control', description: 'Emergency water extraction and damage prevention for flooded properties.' },
      { icon: '\ud83d\udec1', title: 'Blocked Drain Emergency', description: 'Urgent drain unblocking when water is backing up in your home.' },
      { icon: '\u26a0\ufe0f', title: 'Gas Smell? Safety First', description: 'Leave the property without touching switches or lighting a flame. Once outside, call 112 and your gas company\'s emergency line before anything else.' },
    ],
    problemsWeSolve: [
      'Burst pipe flooding your home',
      'Severely blocked toilet or drain',
      'Leak under a sink or behind a wall',
      'Water heater failure in winter',
      'Sewage backup into your home',
      'No hot water emergency',
    ],
    coverageAreas: ['Porto', 'Vila Nova de Gaia', 'Matosinhos', 'Maia', 'Gondomar', 'Valongo'],
    faqs: [
      { question: 'How fast can an emergency plumber arrive?', answer: 'Our emergency plumbers typically arrive within 30-60 minutes in central Porto, and within 90 minutes in surrounding areas like Gaia, Matosinhos and Maia.' },
      { question: 'Is there an extra charge for emergency calls?', answer: 'Any call-out cost, including for evenings, weekends and public holidays, is set out in the free quote you receive before the plumber arrives.' },
      { question: 'What should I do while waiting for the emergency plumber?', answer: 'Turn off the main water valve (usually near the water meter), move valuables away from water, and if safe, try to contain the leak with towels or buckets.' },
    ],
    schemaServiceType: 'Plumbing',
    ptEquivalentSlug: null,
    relatedEnSlugs: ['plumber-porto', 'english-speaking-plumber-porto'],
  },

  // ─── 3. Electrician Porto ───
  {
    slug: 'electrician-porto',
    serviceType: 'Electrician',
    isEmergency: false,
    isEnglishSpeaking: false,
    metaTitle: 'Electrician in Porto | Verified Professionals',
    metaDescription: 'Find an electrician in Porto. VITFIX connects you with verified, English-speaking electricians. Installations, repairs, safety inspections. Free quotes.',
    canonicalPath: '/en/electrician-porto/',
    heroTitle: 'Verified Electrician in Porto',
    heroSubtitle: 'Connect with verified electrical professionals for installations, repairs and safety inspections. English-speaking service for expats and property owners.',
    features: [
      { icon: '\u26a1', title: 'Electrical Installations', description: 'New outlets, lighting, circuit breakers and complete electrical installations.' },
      { icon: '\ud83d\udca1', title: 'Lighting & Fixtures', description: 'Indoor and outdoor lighting installation, LED upgrades and smart lighting.' },
      { icon: '\ud83d\udd0c', title: 'Socket & Switch Repair', description: 'Fix faulty sockets, switches, and replace outdated electrical components.' },
      { icon: '\ud83d\udee1\ufe0f', title: 'Electrical Safety Inspection', description: 'Comprehensive inspection and safety check of the electrical installation in your property.' },
      { icon: '\u2744\ufe0f', title: 'Air Conditioning', description: 'AC installation, repair and maintenance for homes and commercial properties.' },
      { icon: '\u2600\ufe0f', title: 'Solar Panel Installation', description: 'Design and installation of solar panel systems to reduce energy costs.' },
    ],
    problemsWeSolve: [
      'Power outage in part of the house',
      'Tripping circuit breakers',
      'Faulty or sparking outlets',
      'Electrical safety check before selling or letting',
      'Old wiring that needs upgrading',
      'AC installation or repair',
      'Outdoor lighting for garden or terrace',
    ],
    coverageAreas: ['Porto', 'Vila Nova de Gaia', 'Matosinhos', 'Maia', 'Gondomar', 'Valongo', 'Marco de Canaveses', 'Penafiel'],
    faqs: [
      { question: 'How much does an electrician cost in Porto?', answer: 'The price depends on the work: the type of job, the state of the existing installation, the materials and the time needed. You receive a free, detailed quote before any work starts.' },
      { question: 'Are your electricians verified and insured?', answer: 'Yes. Before any electrician joins VITFIX, we verify their identity, their qualifications and their professional liability insurance (RC Pro).' },
      { question: 'Can you inspect the electrical installation of my property?', answer: 'Yes, our verified electricians can inspect your electrical installation, check its safety and tell you what needs repairing. Any work is detailed in a free quote before it starts.' },
      { question: 'Do your electricians handle smart home installations?', answer: 'Yes, smart home installations can be arranged on request, including automated lighting, smart thermostats and home automation wiring.' },
    ],
    schemaServiceType: 'Electrician',
    ptEquivalentSlug: 'eletricista-marco-de-canaveses',
    relatedEnSlugs: ['handyman-porto', 'home-repair-porto'],
  },

  // ─── 4. Handyman Porto ───
  {
    slug: 'handyman-porto',
    serviceType: 'Handyman',
    isEmergency: false,
    isEnglishSpeaking: false,
    metaTitle: 'Handyman in Porto | All-Round Home Repairs',
    metaDescription: 'Need a reliable handyman in Porto? From furniture assembly to general repairs, our English-speaking handymen handle it all. Free quotes, fast booking.',
    canonicalPath: '/en/handyman-porto/',
    heroTitle: 'Reliable Handyman in Porto',
    heroSubtitle: 'One call for all your home repair needs. Our verified handymen handle everything from furniture assembly to general maintenance. English-speaking service.',
    features: [
      { icon: '\ud83d\udd28', title: 'General Repairs', description: 'Fix doors, windows, shelves, handles and all types of household repairs.' },
      { icon: '\ud83d\udebb', title: 'Furniture Assembly', description: 'IKEA and flat-pack furniture assembly, wall mounting of TVs and shelves.' },
      { icon: '\ud83c\udfa8', title: 'Painting & Touch-ups', description: 'Interior painting, wall touch-ups, and decorative finishes.' },
      { icon: '\ud83d\udeaa', title: 'Door & Window Repair', description: 'Fix sticking doors, broken locks, window mechanisms and draft issues.' },
      { icon: '\ud83e\uddf1', title: 'Tiling & Grouting', description: 'Replace broken tiles, re-grout bathrooms and fix tile damage.' },
      { icon: '\ud83c\udfe0', title: 'Property Maintenance', description: 'Maintenance visits on request for rental properties and holiday homes.' },
    ],
    problemsWeSolve: [
      'Squeaky or sticking doors',
      'Loose or broken handles and hinges',
      'Wall damage, holes and cracks',
      'Furniture assembly needed',
      'TV or shelf wall mounting',
      'General wear and tear in rental property',
      'Pre-checkout repairs for Airbnb',
    ],
    coverageAreas: ['Porto', 'Vila Nova de Gaia', 'Matosinhos', 'Maia', 'Gondomar', 'Valongo', 'Marco de Canaveses', 'Penafiel'],
    faqs: [
      { question: 'What kind of jobs can a handyman do?', answer: 'Our handymen handle a wide range of tasks: furniture assembly, painting, minor plumbing and electrical work, door/window repairs, shelving, TV mounting, tiling repairs, and general property maintenance.' },
      { question: 'How much does a handyman cost in Porto?', answer: 'The price depends on the job: the type of task, its complexity, the materials and the time needed. You receive a free, detailed quote before any work starts.' },
      { question: 'Can I book a handyman for my Airbnb turnover?', answer: 'Yes. Quick repairs between guest stays can be arranged on request. Report the issue on WhatsApp with photos and we coordinate the repair.' },
    ],
    schemaServiceType: 'HomeRepair',
    ptEquivalentSlug: null,
    relatedEnSlugs: ['home-repair-porto', 'property-maintenance-porto', 'plumber-porto'],
  },

  // ─── 5. Home Repair Porto ───
  {
    slug: 'home-repair-porto',
    serviceType: 'Home Repair',
    isEmergency: false,
    isEnglishSpeaking: false,
    metaTitle: 'Home Repair Services in Porto | Verified Professionals',
    metaDescription: 'Complete home repair services in Porto. Plumbing, electrical, painting, renovation and more. English-speaking professionals. Free quotes.',
    canonicalPath: '/en/home-repair-porto/',
    heroTitle: 'Home Repair Services in Porto',
    heroSubtitle: 'From plumbing to painting, electrical to renovation \u2014 find verified professionals for every home repair need. Free quotes, English-speaking service.',
    features: [
      { icon: '\ud83d\udebf', title: 'Plumbing Repairs', description: 'Fix leaks, unclog drains, repair taps and water heater issues.' },
      { icon: '\u26a1', title: 'Electrical Repairs', description: 'Fix outlets, switches, lighting and electrical panel issues.' },
      { icon: '\ud83c\udfa8', title: 'Painting Services', description: 'Interior and exterior painting, wall preparation and finishing.' },
      { icon: '\ud83e\uddf1', title: 'Renovation Work', description: 'Kitchen and bathroom renovation, tiling, flooring and structural repairs.' },
      { icon: '\ud83d\udeaa', title: 'Carpentry', description: 'Door and window repair, custom shelving and wood restoration.' },
      { icon: '\ud83c\udfe0', title: 'Waterproofing', description: 'Damp treatment, roof waterproofing and moisture control solutions.' },
    ],
    problemsWeSolve: [
      'Multiple repair needs in one visit',
      'Property renovation project',
      'Damp or moisture problems',
      'Kitchen or bathroom upgrade',
      'Preparing property for sale or rental',
      'Storm or water damage repair',
    ],
    coverageAreas: ['Porto', 'Vila Nova de Gaia', 'Matosinhos', 'Maia', 'Gondomar', 'Valongo', 'Marco de Canaveses', 'Penafiel'],
    faqs: [
      { question: 'Can one professional handle multiple types of repairs?', answer: 'For smaller mixed tasks, our handymen can handle multiple repair types. For specialized work (plumbing, electrical), we connect you with the right verified professional for each trade.' },
      { question: 'How do I get a quote for home repairs?', answer: 'Simply fill out our free quote form describing the work needed. You can attach photos to help our professionals give you an accurate estimate. Most quotes are provided within 24 hours.' },
      { question: 'Do you offer renovation services for entire apartments?', answer: 'Yes, we can connect you with professionals who handle full apartment renovations, from design planning to final finishing. If you live abroad, you can follow progress through photos sent on WhatsApp.' },
    ],
    schemaServiceType: 'HomeRepair',
    ptEquivalentSlug: null,
    relatedEnSlugs: ['plumber-porto', 'electrician-porto', 'handyman-porto', 'property-maintenance-porto'],
  },

  // ─── 6. Property Maintenance Porto ───
  {
    slug: 'property-maintenance-porto',
    serviceType: 'Property Maintenance',
    isEmergency: false,
    isEnglishSpeaking: false,
    metaTitle: 'Property Maintenance Porto | Airbnb & Rental Properties',
    metaDescription: 'Property maintenance services in Porto for Airbnb hosts, landlords and investors. Visits on request, emergency repairs, WhatsApp updates. English-speaking team.',
    canonicalPath: '/en/property-maintenance-porto/',
    heroTitle: 'Property Maintenance in Porto',
    heroSubtitle: 'Keep your rental property, Airbnb or investment in perfect condition. Maintenance visits on request, emergency repairs and repair coordination via WhatsApp.',
    features: [
      { icon: '\ud83c\udfe0', title: 'Maintenance Visits', description: 'Maintenance visits on request to keep your property in top condition.' },
      { icon: '\ud83d\udd11', title: 'Access Coordination', description: 'We arrange access for repairs with your tenant or on-site contact when you are not in Porto.' },
      { icon: '\ud83d\udcf1', title: 'Remote Management', description: 'Report issues via WhatsApp with photos and we coordinate the repair for you.' },
      { icon: '\ud83d\udcc5', title: 'Seasonal Checks', description: 'Pre-winter and pre-summer checks on request to prevent costly damage.' },
      { icon: '\u26a0\ufe0f', title: 'Emergency Response', description: 'Priority response for urgent issues at your property, even when you are abroad.' },
      { icon: '\ud83d\udcca', title: 'Photo Reports', description: 'Photos on WhatsApp after each visit or repair, so you always know the state of your property.' },
    ],
    problemsWeSolve: [
      'Living abroad and need someone to manage repairs',
      'Airbnb property needs between-guest maintenance',
      'Preventing expensive damage with regular upkeep',
      'Urgent repair needed while you are away',
      'Coordinating multiple trades for a renovation',
    ],
    coverageAreas: ['Porto', 'Vila Nova de Gaia', 'Matosinhos', 'Maia', 'Gondomar', 'Valongo'],
    faqs: [
      { question: 'How does the property maintenance service work?', answer: 'You report an issue or request a visit on WhatsApp, with photos if possible. We send you a free quote, coordinate the repair once you approve it and keep you updated with photos via WhatsApp or email.' },
      { question: 'I live outside Portugal. Can you take care of repairs at my property?', answer: 'Absolutely. We coordinate everything from maintenance visits on request to emergency repairs, keeping you informed remotely.' },
      { question: 'Can you help Airbnb hosts between guest stays?', answer: 'Yes. Quick repairs between guest stays can be arranged on request: report the issue on WhatsApp with photos and we coordinate the repair.' },
    ],
    schemaServiceType: 'PropertyMaintenance',
    ptEquivalentSlug: null,
    relatedEnSlugs: ['handyman-porto', 'home-repair-porto', 'plumber-porto'],
  },

  // ─── 7. English Speaking Plumber Porto ───
  {
    slug: 'english-speaking-plumber-porto',
    serviceType: 'English Speaking Plumber',
    isEmergency: false,
    isEnglishSpeaking: true,
    metaTitle: 'English Speaking Plumber in Porto',
    metaDescription: 'Looking for an English speaking plumber in Porto? VITFIX connects expats and tourists with verified plumbers who communicate in English. Free quotes.',
    canonicalPath: '/en/english-speaking-plumber-porto/',
    heroTitle: 'English Speaking Plumber in Porto',
    heroSubtitle: 'No Portuguese needed. Our verified plumbers communicate clearly in English, making your plumbing repair experience stress-free as an expat or visitor.',
    features: [
      { icon: '\ud83c\uddec\ud83c\udde7', title: 'Full English Communication', description: 'Every step in English \u2014 from booking to quote to job completion and invoicing.' },
      { icon: '\u2705', title: 'Verified Professionals', description: 'Every plumber has their identity, qualifications and RC Pro insurance verified.' },
      { icon: '\ud83d\udcb0', title: 'Transparent Pricing', description: 'Clear quotes in English with no hidden costs. Prices explained before work begins.' },
      { icon: '\ud83d\udcf1', title: 'WhatsApp Support', description: 'Message us in English on WhatsApp for quick queries and booking updates.' },
      { icon: '\ud83d\udcc4', title: 'English Invoices', description: 'Receive professional invoices and receipts in English for your records.' },
      { icon: '\ud83d\udcdd', title: 'Free Quotes', description: 'Free, no-obligation quote for every request.' },
    ],
    problemsWeSolve: [
      'Language barrier with local plumbers',
      'Need a plumber who understands your needs in English',
      'Want transparent pricing without miscommunication',
      'Need English documentation for landlord or insurance',
      'Just moved to Porto and need a trusted plumber',
    ],
    coverageAreas: ['Porto', 'Vila Nova de Gaia', 'Matosinhos', 'Maia', 'Gondomar', 'Valongo'],
    faqs: [
      { question: 'Do your plumbers really speak English fluently?', answer: 'Our plumbers range from fluent English speakers to those with strong working English. For every booking, we ensure clear communication \u2014 either directly with the plumber or with translation support from our team.' },
      { question: 'I just moved to Porto and do not speak Portuguese. Can you help?', answer: 'That is exactly what we are here for. We handle the entire process \u2014 from booking to completion \u2014 in English.' },
      { question: 'Is the service more expensive because it is in English?', answer: 'No. We do not charge extra for English-language service, and you receive a free, detailed quote before any work starts.' },
    ],
    schemaServiceType: 'Plumbing',
    ptEquivalentSlug: 'canalizador-marco-de-canaveses',
    relatedEnSlugs: ['plumber-porto', 'emergency-plumber-porto'],
  },

  // ─── 8. Apartment Renovation Porto ───
  {
    slug: 'apartment-renovation-porto',
    serviceType: 'Apartment Renovation',
    isEmergency: false,
    isEnglishSpeaking: false,
    metaTitle: 'Apartment Renovation Porto | Turnkey Service for Investors',
    metaDescription: 'Apartment renovation in Porto for expats and investors. Complete turnkey renovation: plumbing, electrical, painting, kitchen and bathroom. Free quotes, remote management.',
    canonicalPath: '/en/apartment-renovation-porto/',
    heroTitle: 'Apartment Renovation in Porto',
    heroSubtitle: 'Complete turnkey renovation for your Porto apartment. From kitchen and bathroom to full property makeover. Remote management for international investors and expat owners.',
    features: [
      { icon: '\ud83c\udfd7\ufe0f', title: 'Full Apartment Renovation', description: 'Kitchen, bathroom, flooring, painting \u2014 complete renovation of your Porto property from start to finish.' },
      { icon: '\ud83d\udcf1', title: 'Remote Management', description: 'WhatsApp photo and video updates at every stage. Manage your renovation from anywhere in the world.' },
      { icon: '\ud83c\uddec\ud83c\udde7', title: 'Full English Communication', description: 'Every step in English: quotes, progress reports, invoices and final handover documentation.' },
      { icon: '\ud83d\udcb0', title: 'Free Detailed Quote', description: 'Clear, itemised quotation with no commitment. Transparent pricing with no hidden costs.' },
      { icon: '\u2705', title: 'Verified Professionals', description: 'Every tradesperson has their identity, qualifications and RC Pro insurance verified.' },
      { icon: '\ud83d\udccb', title: 'Turnkey Project Management', description: 'We coordinate the project from start to finish: the different trades, materials sourcing and the final clean.' },
    ],
    problemsWeSolve: [
      'Just bought an apartment in Porto and need full renovation',
      'Preparing property for Airbnb short-term rental',
      'Modernising an older building for resale value',
      'Need renovation while living abroad',
      'Coordinating multiple trades (plumber, electrician, painter)',
    ],
    coverageAreas: ['Porto', 'Vila Nova de Gaia', 'Matosinhos', 'Maia', 'Gondomar', 'Valongo', 'Marco de Canaveses', 'Penafiel'],
    faqs: [
      { question: 'How much does an apartment renovation cost in Porto?', answer: 'The price depends on the scope of the work: the size and condition of the apartment, the trades involved and the finishes you choose. We provide a free, detailed quote before any work starts.' },
      { question: 'Can I manage the renovation remotely from abroad?', answer: 'Absolutely. We send photo and video progress reports via WhatsApp at every stage, and you approve material choices by email.' },
      { question: 'How long does a full apartment renovation take?', answer: 'It depends on the scope of the work and the condition of the apartment. A detailed timeline is provided with your quote, before any work starts.' },
    ],
    schemaServiceType: 'Renovation',
    ptEquivalentSlug: null,
    relatedEnSlugs: ['plumber-porto', 'electrician-porto', 'handyman-porto', 'property-maintenance-porto'],
  },

  // ─── 9. English Speaking Electrician Porto ───
  {
    slug: 'english-speaking-electrician-porto',
    serviceType: 'English Speaking Electrician',
    isEmergency: false,
    isEnglishSpeaking: true,
    metaTitle: 'English Speaking Electrician in Porto',
    metaDescription: 'Find an English speaking electrician in Porto. Verified professionals for expats, tourists and property owners. Installations, repairs, safety inspections.',
    canonicalPath: '/en/english-speaking-electrician-porto/',
    heroTitle: 'English Speaking Electrician in Porto',
    heroSubtitle: 'Verified electricians who communicate in English. Perfect for expats, property investors and Airbnb hosts needing electrical work in Porto.',
    features: [
      { icon: '\ud83c\uddec\ud83c\udde7', title: 'Full English Communication', description: 'Booking, quoting, work and invoicing all conducted in English.' },
      { icon: '\ud83d\udcdc', title: 'Verified Professionals', description: 'Every electrician has their identity, qualifications and RC Pro insurance verified.' },
      { icon: '\u26a1', title: 'All Electrical Work', description: 'From simple outlet repairs to complete rewiring and solar panel installation.' },
      { icon: '\ud83c\udfe0', title: 'Safety Inspection', description: 'Inspection and safety check of the electrical installation in your property.' },
      { icon: '\ud83d\udcf1', title: 'WhatsApp Support', description: 'Quick communication via WhatsApp in English for scheduling and updates.' },
      { icon: '\ud83d\udcc4', title: 'English Documentation', description: 'Quotes, invoices and inspection reports provided in English.' },
    ],
    problemsWeSolve: [
      'Need an electrician who speaks English',
      'Electrical safety check before selling or letting',
      'AC installation or repair',
      'Upgrading old electrical installation',
      'Smart home or solar panel installation',
      'Need English documentation for insurance claim',
    ],
    coverageAreas: ['Porto', 'Vila Nova de Gaia', 'Matosinhos', 'Maia', 'Gondomar', 'Valongo'],
    faqs: [
      { question: 'Can I get my documents in English?', answer: 'Yes. Your quote, any inspection report and your invoice can be provided in English for your records and understanding.' },
      { question: 'I am buying an apartment in Porto. Can an electrician check the installation?', answer: 'Yes. A verified electrician can inspect the electrical installation, check its safety and explain in English what needs repairing, with a free quote for any work.' },
      { question: 'Do you handle commercial electrical work?', answer: 'Yes, our verified electricians handle both residential and commercial electrical work, including offices, shops and restaurant fit-outs in the Porto area.' },
    ],
    schemaServiceType: 'Electrician',
    ptEquivalentSlug: 'eletricista-marco-de-canaveses',
    relatedEnSlugs: ['electrician-porto', 'handyman-porto'],
  },
]

// ─── Helper functions ───

export function getEnServicePage(slug: string): EnServicePage | undefined {
  return EN_SERVICE_PAGES.find(p => p.slug === slug)
}

export function getAllEnServiceSlugs(): string[] {
  return EN_SERVICE_PAGES.map(p => p.slug)
}
