// ─── Investor Landing Pages Data ───
// Multilingual SEO landing pages targeting foreign property investors/owners in Porto
// Languages: FR (French investors), NL (Dutch/Belgian), ES (Spanish), EN (additional)
// Services: Renovation, Plumbing, Electrical, Maintenance

export interface InvestorPage {
  serviceKey: 'renovation' | 'plumbing' | 'electrical' | 'maintenance'
  locale: 'fr' | 'nl' | 'es'
  slug: string

  // SEO
  metaTitle: string
  metaDescription: string
  canonicalPath: string

  // Content
  heroTitle: string
  heroSubtitle: string
  introText: string
  features: { icon: string; title: string; description: string }[]
  whyChooseUs: { title: string; text: string }[]
  faqs: { question: string; answer: string }[]
  ctaTitle: string
  ctaText: string

  // Schema.org
  schemaServiceTypes: string[]

  // Cross-links (hreflang alternates for this service)
  hreflangAlternates: Record<string, string>

  // Related pages within same locale
  relatedSlugs: string[]
}

// ─────────────────────────────────────
// FRENCH INVESTOR PAGES
// ─────────────────────────────────────

export const FR_INVESTOR_PAGES: InvestorPage[] = [
  // ─── FR: Renovation ───
  {
    serviceKey: 'renovation',
    locale: 'fr',
    slug: 'travaux-appartement-porto',
    metaTitle: 'Travaux Appartement Porto | Rénovation Investisseurs Français',
    metaDescription: 'Rénovation d\'appartement à Porto pour investisseurs français. Travaux clé en main, devis gratuit, suivi à distance. Plomberie, électricité, peinture, rénovation complète.',
    canonicalPath: '/fr/travaux-appartement-porto/',
    heroTitle: 'Travaux et Rénovation à Porto pour Investisseurs Français',
    heroSubtitle: 'Votre appartement à Porto mérite les meilleurs artisans. Rénovation clé en main avec suivi à distance, devis gratuit et communication en français.',
    introText: `Vous possédez un bien à Porto, ou êtes sur le point d'en acheter un, et vous vivez en France ? Appartement dans la Baixa, immeuble à Cedofeita ou maison à Vila Nova de Gaia : la question des travaux de rénovation se pose rapidement.

VITFIX est votre partenaire local de confiance pour tous vos travaux à Porto. Notre réseau d'artisans vérifiés couvre l'ensemble de la métropole portuane : Porto centro, Gaia, Matosinhos, Maia, Gondomar et Valongo. Nous coordonnons vos chantiers de A à Z, même lorsque vous êtes en France.

Notre service s'adapte parfaitement aux investisseurs à distance : devis détaillé par email, suivi photo régulier via WhatsApp, facturation conforme à la législation portugaise (IVA incluse). Que ce soit pour une rénovation complète avant mise en location Airbnb, des travaux de mise aux normes électriques, ou simplement rafraîchir un bien avant la vente, nos artisans interviennent rapidement et professionnellement.

Les travaux les plus courants à Porto incluent la rénovation de salles de bain et cuisines, la peinture intérieure, le remplacement de plomberie vétuste, la mise aux normes du tableau électrique, l'installation de climatisation et l'isolation thermique. Chaque intervention est réalisée par un professionnel vérifié, avec garantie sur les travaux.`,
    features: [
      { icon: '🏗️', title: 'Rénovation Complète', description: 'Cuisine, salle de bain, sols, peinture, rénovation intégrale de votre bien à Porto.' },
      { icon: '📱', title: 'Suivi à Distance', description: 'Photos et vidéos WhatsApp à chaque étape. Gérez vos travaux depuis la France.' },
      { icon: '🇫🇷', title: 'Communication Française', description: 'Échangez en français avec notre équipe. Devis et factures en français.' },
      { icon: '💰', title: 'Devis Gratuit Détaillé', description: 'Estimation claire et détaillée sans engagement. Prix transparents, sans surprise.' },
      { icon: '✅', title: 'Artisans Vérifiés', description: 'Identité, qualifications et assurance RC Pro vérifiées.' },
      { icon: '📋', title: 'Clé en Main', description: 'Nous coordonnons tout le chantier : corps de métier, suivi des travaux, nettoyage final.' },
    ],
    whyChooseUs: [
      { title: 'Spécialiste Investisseurs Étrangers', text: 'Nous connaissons les besoins spécifiques des propriétaires français à Porto : normes locales, suivi à distance, devis clairs.' },
      { title: 'Réseau Local Vérifié', text: 'Artisans de la métropole de Porto dont l\'identité, les qualifications et l\'assurance RC Pro sont vérifiées.' },
      { title: 'Gestion de Projet Complète', text: 'De la première visite technique au nettoyage final, nous coordonnons l\'ensemble du chantier.' },
    ],
    faqs: [
      { question: 'Combien coûte une rénovation d\'appartement à Porto ?', answer: 'Le prix dépend de l\'ampleur des travaux : surface et état du logement, corps de métier concernés, finitions choisies. Il figure dans un devis gratuit et détaillé, remis avant tout travail.' },
      { question: 'Puis-je gérer les travaux depuis la France ?', answer: 'Absolument. Nous envoyons des rapports photo/vidéo via WhatsApp à chaque étape et vous validez les choix de matériaux par email.' },
      { question: 'Combien de temps dure une rénovation complète ?', answer: 'Cela dépend de l\'ampleur des travaux et de l\'état du logement. Un calendrier détaillé vous est remis avec le devis, avant le démarrage.' },
    ],
    ctaTitle: 'Demandez un Devis Gratuit',
    ctaText: 'Décrivez votre projet et recevez un devis détaillé sous 48h. Sans engagement.',
    schemaServiceTypes: ['Renovation', 'Construction', 'Painting', 'Tiling', 'Kitchen Renovation', 'Bathroom Renovation'],
    hreflangAlternates: {
      'fr': '/fr/travaux-appartement-porto/',
      'en': '/en/apartment-renovation-porto/',
      'nl': '/nl/appartement-renovatie-porto/',
      'es': '/es/reformas-apartamento-oporto/',
    },
    relatedSlugs: ['plombier-porto', 'electricien-porto', 'entretien-appartement-porto'],
  },

  // ─── FR: Plomberie ───
  {
    serviceKey: 'plumbing',
    locale: 'fr',
    slug: 'plombier-porto',
    metaTitle: 'Plombier Porto | Dépannage Francophone',
    metaDescription: 'Plombier à Porto pour propriétaires français. Dépannage, réparation fuite, installation sanitaire. Service en français, devis gratuit, intervention rapide.',
    canonicalPath: '/fr/plombier-porto/',
    heroTitle: 'Plombier à Porto, Service Francophone',
    heroSubtitle: 'Fuite d\'eau, canalisation bouchée, chauffe-eau en panne ? Nos plombiers vérifiés interviennent rapidement partout à Porto. Communication en français garantie.',
    introText: `Trouver un plombier fiable à Porto quand on est propriétaire français peut être un vrai casse-tête. Barrière de la langue, méconnaissance des normes locales, difficulté à comparer les prix, VITFIX résout tous ces problèmes.

Notre réseau de plombiers vérifiés couvre l'intégralité de la métropole de Porto : du centre historique à Vila Nova de Gaia, en passant par Matosinhos, Maia et Gondomar. Chaque intervention est coordonnée en français par notre équipe, du premier diagnostic à la facturation.

Que votre appartement Airbnb ait une fuite d'eau urgente entre deux locataires, que votre immeuble d'investissement nécessite une remise aux normes de la plomberie, ou que vous souhaitiez moderniser la salle de bain de votre résidence secondaire, nos plombiers interviennent avec professionnalisme et transparence.

Les interventions les plus courantes incluent : réparation de fuites, débouchage de canalisations, remplacement de chauffe-eau, rénovation de salle de bain, installation de robinetterie et mise en conformité de la plomberie pour les biens anciens. Identité, qualifications et assurance RC Pro de chaque plombier sont vérifiées.`,
    features: [
      { icon: '💧', title: 'Réparation de Fuites', description: 'Détection et réparation rapide de fuites d\'eau, même cachées derrière les murs.' },
      { icon: '🚿', title: 'Salle de Bain Complète', description: 'Rénovation plomberie salle de bain : douche, baignoire, WC, robinetterie.' },
      { icon: '🔥', title: 'Chauffe-eau & Chaudière', description: 'Installation, réparation et entretien de chauffe-eau gaz et électriques.' },
      { icon: '🚰', title: 'Débouchage Urgent', description: 'Débouchage de canalisations, éviers, WC et collecteurs. Intervention rapide.' },
      { icon: '🏠', title: 'Mise aux Normes', description: 'Mise en conformité de la plomberie pour les biens anciens de Porto.' },
      { icon: '📄', title: 'Facture Conforme', description: 'Facturation avec IVA, conforme pour vos déclarations fiscales au Portugal.' },
    ],
    whyChooseUs: [
      { title: 'Intervention Rapide', text: 'Nos plombiers interviennent sous 2-4h pour les urgences et sous 24-48h pour les travaux planifiés.' },
      { title: 'Prix Transparents', text: 'Devis gratuit avant intervention. Pas de surprise, pas de supplément caché.' },
      { title: 'Gestion à Distance', text: 'Idéal pour les propriétaires en France : on gère l\'accès, l\'intervention et le compte-rendu.' },
    ],
    faqs: [
      { question: 'Combien coûte un plombier à Porto ?', answer: 'Le prix dépend de l\'intervention : type de réparation, accès aux canalisations, pièces à remplacer et urgence. Il figure dans un devis gratuit et détaillé, remis avant tout travail.' },
      { question: 'Pouvez-vous intervenir en urgence le week-end ?', answer: 'Oui, nos plombiers d\'urgence sont disponibles 7j/7, y compris week-ends et jours fériés. Le prix d\'une intervention hors horaires ouvrés figure dans le devis gratuit, remis avant l\'intervention.' },
      { question: 'Je suis en France et mon locataire signale une fuite. Que faire ?', answer: 'Contactez-nous par WhatsApp avec les photos du problème. Nous coordonnons l\'intervention directement avec votre locataire ou gestionnaire, et vous tenons informé à chaque étape.' },
      { question: 'Les plombiers parlent-ils français ?', answer: 'Notre équipe de coordination communique en français. Les plombiers eux-mêmes parlent portugais, mais toute la communication avec vous (devis, suivi, facture) se fait en français.' },
    ],
    ctaTitle: 'Devis Plomberie Gratuit',
    ctaText: 'Décrivez votre problème de plomberie et recevez un devis sous 24h.',
    schemaServiceTypes: ['Plumbing', 'Pipe Repair', 'Drain Cleaning', 'Water Heater Repair'],
    hreflangAlternates: {
      'fr': '/fr/plombier-porto/',
      'en': '/en/plumber-porto/',
      'nl': '/nl/loodgieter-porto/',
      'es': '/es/fontanero-oporto/',
    },
    relatedSlugs: ['travaux-appartement-porto', 'electricien-porto', 'entretien-appartement-porto'],
  },

  // ─── FR: Électricité ───
  {
    serviceKey: 'electrical',
    locale: 'fr',
    slug: 'electricien-porto',
    metaTitle: 'Électricien Porto | Dépannage & Installation',
    metaDescription: 'Électricien à Porto pour investisseurs français. Installation, dépannage, mise aux normes, contrôle de sécurité. Service francophone, devis gratuit.',
    canonicalPath: '/fr/electricien-porto/',
    heroTitle: 'Électricien à Porto, Service Francophone',
    heroSubtitle: 'Installation, dépannage et mise aux normes électriques par des professionnels vérifiés. Service coordonné en français pour les propriétaires francophones.',
    introText: `L'électricité est un enjeu majeur pour tout investisseur immobilier à Porto. Les immeubles anciens du centre historique nécessitent souvent une mise aux normes complète du tableau électrique, tandis que les appartements destinés à la location Airbnb doivent répondre aux standards de sécurité portugais.

VITFIX connecte les propriétaires français avec des électriciens vérifiés partout dans la métropole de Porto. Avant qu'un électricien rejoigne notre réseau, nous vérifions son identité, ses qualifications et son assurance responsabilité civile professionnelle (RC Pro).

Nos interventions couvrent l'ensemble des besoins électriques : installation de prises et interrupteurs, mise aux normes du tableau électrique, câblage pour climatisation, installation de luminaires, inspection et contrôle de sécurité de votre installation électrique, et dépannage d'urgence en cas de panne.

Pour les investisseurs français qui rénovent un bien à Porto, nous proposons un service complet : contrôle de l'installation existante, devis détaillé et gratuit, puis réalisation des travaux. Tout est coordonné en français, même si vous êtes en France.`,
    features: [
      { icon: '⚡', title: 'Mise aux Normes', description: 'Mise en conformité du tableau électrique et du câblage aux normes portugaises.' },
      { icon: '💡', title: 'Installation Complète', description: 'Prises, interrupteurs, luminaires, câblage réseau et prises spécifiques.' },
      { icon: '❄️', title: 'Climatisation', description: 'Installation et raccordement électrique de climatisation réversible.' },
      { icon: '📜', title: 'Contrôle de Sécurité', description: 'Inspection et contrôle de sécurité de votre installation électrique.' },
      { icon: '☀️', title: 'Panneaux Solaires', description: 'Installation de panneaux photovoltaïques pour réduire vos charges.' },
      { icon: '🔌', title: 'Dépannage Urgence', description: 'Intervention rapide pour pannes, courts-circuits et coupures.' },
    ],
    whyChooseUs: [
      { title: 'Électriciens Vérifiés', text: 'Identité, qualifications et assurance RC Pro de chaque électricien sont vérifiées.' },
      { title: 'Conformité Garantie', text: 'Travaux conformes aux normes portugaises, détaillés dans le devis et la facture.' },
      { title: 'Documentation Française', text: 'Devis, rapports et factures fournis en français pour votre comptabilité.' },
    ],
    faqs: [
      { question: 'Mon appartement à Porto a un vieux tableau électrique. Faut-il le changer ?', answer: 'Un électricien peut contrôler votre tableau et vous dire s\'il doit être mis aux normes ou remplacé. Le prix dépend de l\'état de l\'installation et des travaux nécessaires ; il figure dans un devis gratuit et détaillé, remis avant tout travail.' },
      { question: 'Combien coûte l\'installation d\'une climatisation à Porto ?', answer: 'Le prix dépend du nombre d\'unités, de leur puissance et de la difficulté d\'installation (fourniture, pose et raccordement électrique). Il figure dans un devis gratuit et détaillé, remis avant tout travail.' },
      { question: 'Pouvez-vous installer des panneaux solaires sur mon immeuble ?', answer: 'Oui, l\'installation de systèmes photovoltaïques est possible sur demande. Le prix dépend de la taille du système et de la configuration du toit ; il figure dans un devis gratuit et détaillé.' },
    ],
    ctaTitle: 'Devis Électricité Gratuit',
    ctaText: 'Décrivez vos besoins électriques et recevez un devis sous 24h.',
    schemaServiceTypes: ['Electrician', 'Electrical Installation', 'Electrical Inspection', 'AC Installation'],
    hreflangAlternates: {
      'fr': '/fr/electricien-porto/',
      'en': '/en/electrician-porto/',
      'nl': '/nl/elektricien-porto/',
      'es': '/es/electricista-oporto/',
    },
    relatedSlugs: ['travaux-appartement-porto', 'plombier-porto', 'entretien-appartement-porto'],
  },

  // ─── FR: Entretien ───
  {
    serviceKey: 'maintenance',
    locale: 'fr',
    slug: 'entretien-appartement-porto',
    metaTitle: 'Entretien Appartement Porto | Gestion à Distance',
    metaDescription: 'Entretien et maintenance de votre appartement à Porto depuis la France. Visites sur demande, dépannages, suivi WhatsApp. Service francophone pour investisseurs.',
    canonicalPath: '/fr/entretien-appartement-porto/',
    heroTitle: 'Entretien & Gestion Technique à Porto',
    heroSubtitle: 'Vous êtes en France, votre appartement est à Porto ? Nous assurons sur demande l\'entretien, les réparations et la maintenance de votre bien immobilier.',
    introText: `Posséder un appartement à Porto depuis la France exige un partenaire de confiance sur place. Que votre bien soit en location longue durée, en Airbnb ou simplement votre résidence secondaire, l'entretien régulier est essentiel pour préserver sa valeur et éviter les mauvaises surprises.

VITFIX propose un service d'entretien et de gestion technique pour les propriétaires français à Porto. Sur demande, nous organisons des visites de contrôle et les petites réparations courantes, et nous assurons la coordination avec vos locataires et la gestion des urgences. Tout est rapporté en français via WhatsApp et email.

Pour les propriétaires Airbnb, des interventions rapides entre les séjours sont possibles sur demande : vérification de la plomberie et de l'électricité, petites réparations, remplacement d'ampoules et d'accessoires, nettoyage technique des filtres de climatisation. Pour les biens en location longue durée, des contrôles avant l'hiver et avant l'été peuvent être organisés sur demande pour prévenir les dommages coûteux.

Vous n'avez pas à vous déplacer pour un artisan : signalez le problème par WhatsApp avec des photos, nous coordonnons la réparation et l'accès avec votre locataire ou votre contact sur place, puis vous recevez les photos du travail terminé. Chaque intervention fait l'objet d'un devis gratuit que vous validez au préalable.`,
    features: [
      { icon: '🏠', title: 'Visites d\'Entretien', description: 'Visites sur demande : plomberie, électricité, humidité et équipements, avec photos.' },
      { icon: '🔑', title: 'Accès Coordonné', description: 'Coordination de l\'accès des artisans avec votre locataire ou votre contact sur place.' },
      { icon: '📱', title: 'Suivi WhatsApp', description: 'Rapports photo/vidéo et communication instantanée en français.' },
      { icon: '🛠️', title: 'Réparations Courantes', description: 'Petits travaux, remplacement d\'équipements, réparations rapides.' },
      { icon: '⚠️', title: 'Urgences 7j/7', description: 'Intervention prioritaire en cas de fuite, panne ou urgence locataire.' },
      { icon: '📊', title: 'Rapports Photo', description: 'Photos par WhatsApp après chaque visite ou réparation : vous connaissez toujours l\'état de votre bien.' },
    ],
    whyChooseUs: [
      { title: 'Partenaire de Confiance', text: 'Un seul interlocuteur pour votre bien à Porto : visites, accès, réparations et urgences.' },
      { title: 'Réactivité Garantie', text: 'Réponse sous 2h pour les urgences, intervention sous 24h pour les réparations planifiées.' },
      { title: 'Tout en Français', text: 'Communication, rapports, devis et factures entièrement en français.' },
    ],
    faqs: [
      { question: 'Combien coûte l\'entretien de mon appartement ?', answer: 'Le prix dépend de votre bien et des interventions demandées : visite de contrôle, petites réparations, urgence. Il figure dans un devis gratuit et détaillé, remis avant tout travail.' },
      { question: 'Mon locataire m\'appelle pour un problème. Pouvez-vous gérer à ma place ?', answer: 'C\'est exactement notre rôle. Votre locataire peut nous contacter directement. Nous diagnostiquons le problème, envoyons un artisan si nécessaire, et vous tenons informé à chaque étape. Vous validez les devis depuis la France.' },
      { question: 'Proposez-vous un service pour les propriétaires Airbnb ?', answer: 'Oui, sur demande : vérification technique entre deux séjours, réparations rapides, remplacement d\'équipements cassés et entretien de la climatisation et de la plomberie. Signalez le besoin par WhatsApp avec des photos, nous coordonnons l\'intervention.' },
      { question: 'Je viens d\'acheter un appartement à Porto. Par quoi commencer ?', answer: 'Commencez par une visite de vérification de votre bien (plomberie, électricité, menuiserie, toiture). Elle permet d\'identifier les travaux prioritaires, détaillés ensuite dans un devis gratuit.' },
    ],
    ctaTitle: 'Demander un Devis Entretien',
    ctaText: 'Décrivez votre bien et vos besoins. Devis personnalisé sous 48h.',
    schemaServiceTypes: ['Property Maintenance', 'Home Inspection', 'Handyman'],
    hreflangAlternates: {
      'fr': '/fr/entretien-appartement-porto/',
      'en': '/en/property-maintenance-porto/',
      'nl': '/nl/appartement-onderhoud-porto/',
      'es': '/es/mantenimiento-apartamento-oporto/',
    },
    relatedSlugs: ['travaux-appartement-porto', 'plombier-porto', 'electricien-porto'],
  },
]

// ─────────────────────────────────────
// DUTCH INVESTOR PAGES
// ─────────────────────────────────────

export const NL_INVESTOR_PAGES: InvestorPage[] = [
  // ─── NL: Renovatie ───
  {
    serviceKey: 'renovation',
    locale: 'nl',
    slug: 'appartement-renovatie-porto',
    metaTitle: 'Appartement Renovatie Porto | Nederlandse Service | VITFIX',
    metaDescription: 'Appartement renoveren in Porto? VITFIX regelt het. Betrouwbare vakmensen, gratis offerte, begeleiding op afstand. Ideaal voor Nederlandse investeerders in Portugal.',
    canonicalPath: '/nl/appartement-renovatie-porto/',
    heroTitle: 'Appartement Renovatie in Porto voor Nederlandse Investeerders',
    heroSubtitle: 'Uw appartement in Porto laten renoveren? Wij regelen alles: betrouwbare vakmensen, gratis offerte en begeleiding op afstand vanuit Nederland of België.',
    introText: `Bezit u een appartement in Porto, of staat u op het punt er een te kopen, terwijl u in Nederland of België woont? Een appartement kopen is één ding, het renoveren op afstand is een andere uitdaging.

VITFIX is uw lokale partner voor alle renovatiewerkzaamheden in Porto. Ons netwerk van geverifieerde vakmensen dekt de hele metropoolregio: Porto centrum, Vila Nova de Gaia, Matosinhos, Maia, Gondomar en Valongo. Wij coördineren uw verbouwing van A tot Z, ook wanneer u in Nederland of België bent.

Onze service is speciaal ontworpen voor buitenlandse eigenaren: gedetailleerde offertes per email, regelmatige foto-updates via WhatsApp, facturatie conform de Portugese wetgeving (IVA inbegrepen). Of het nu gaat om een complete renovatie voor Airbnb-verhuur, het moderniseren van een badkamer, of het upgraden van de elektrische installatie, onze vakmensen leveren kwaliteitswerk.

De meest voorkomende werkzaamheden zijn: badkamer- en keukenrenovatie, binnenschilderwerk, vervanging van oude leidingen, vernieuwing van de meterkast, airco-installatie en thermische isolatie.`,
    features: [
      { icon: '🏗️', title: 'Complete Renovatie', description: 'Keuken, badkamer, vloeren, schilderwerk, totale renovatie van uw woning in Porto.' },
      { icon: '📱', title: 'Begeleiding op Afstand', description: 'WhatsApp foto\'s en video\'s bij elke stap. Beheer uw verbouwing vanuit Nederland.' },
      { icon: '🇬🇧', title: 'Engelse Communicatie', description: 'Alle communicatie in het Engels. Offertes en facturen in het Engels.' },
      { icon: '💰', title: 'Gratis Offerte', description: 'Duidelijke, gedetailleerde offerte zonder verplichtingen. Transparante prijzen.' },
      { icon: '✅', title: 'Geverifieerde Vakmensen', description: 'Identiteit, kwalificaties en beroepsaansprakelijkheidsverzekering (RC Pro) geverifieerd.' },
      { icon: '📋', title: 'Turnkey Project', description: 'Wij coördineren het hele project: de vakmensen, de voortgang en de eindschoonmaak.' },
    ],
    whyChooseUs: [
      { title: 'Specialist Buitenlandse Eigenaren', text: 'Wij kennen de specifieke behoeften van Nederlandse en Belgische vastgoedeigenaren in Porto.' },
      { title: 'Lokaal Geverifieerd Netwerk', text: 'Geverifieerde vakmensen in de metropoolregio Porto.' },
      { title: 'Volledige Projectbegeleiding', text: 'Van de eerste technische inspectie tot de eindoplevering.' },
    ],
    faqs: [
      { question: 'Wat kost een appartement renovatie in Porto?', answer: 'De prijs hangt af van de omvang van de werkzaamheden: oppervlakte en staat van de woning, de betrokken vakmensen en de gekozen afwerking. Die prijs staat in een gratis, gedetailleerde offerte die u ontvangt voordat er werk begint.' },
      { question: 'Kan ik de verbouwing vanuit Nederland beheren?', answer: 'Absoluut. Wij sturen foto- en videorapporten via WhatsApp bij elke fase en u keurt materialen per email goed.' },
      { question: 'Hoe lang duurt een complete renovatie?', answer: 'Dat hangt af van de omvang van de werkzaamheden en de staat van de woning. U ontvangt een gedetailleerde planning samen met de offerte, vóór aanvang.' },
    ],
    ctaTitle: 'Vraag een Gratis Offerte Aan',
    ctaText: 'Beschrijf uw project en ontvang binnen 48 uur een gedetailleerde offerte. Vrijblijvend.',
    schemaServiceTypes: ['Renovation', 'Construction', 'Painting', 'Tiling', 'Kitchen Renovation', 'Bathroom Renovation'],
    hreflangAlternates: {
      'fr': '/fr/travaux-appartement-porto/',
      'en': '/en/apartment-renovation-porto/',
      'nl': '/nl/appartement-renovatie-porto/',
      'es': '/es/reformas-apartamento-oporto/',
    },
    relatedSlugs: ['loodgieter-porto', 'elektricien-porto', 'appartement-onderhoud-porto'],
  },

  // ─── NL: Loodgieter ───
  {
    serviceKey: 'plumbing',
    locale: 'nl',
    slug: 'loodgieter-porto',
    metaTitle: 'Loodgieter Porto | Betrouwbare Service | VITFIX',
    metaDescription: 'Loodgieter nodig in Porto? VITFIX verbindt u met geverifieerde loodgieters. Lekkages, verstoppingen, boiler reparatie. Engelse service, gratis offerte.',
    canonicalPath: '/nl/loodgieter-porto/',
    heroTitle: 'Betrouwbare Loodgieter in Porto',
    heroSubtitle: 'Lekkage, verstopping of boilerproblemen? Onze geverifieerde loodgieters komen snel ter plaatse in heel Porto. Communicatie in het Engels gegarandeerd.',
    introText: `Als Nederlandse of Belgische vastgoedeigenaar in Porto heeft u een betrouwbare loodgieter nodig die u kunt vertrouwen, ook als u er niet bent. VITFIX lost dit op met ons netwerk van geverifieerde loodgieters in de hele metropoolregio Porto.

Of uw Airbnb-appartement een waterlek heeft tussen twee gasten, uw huurwoning nieuwe leidingen nodig heeft, of de boiler van uw vakantiehuis het heeft begeven, onze loodgieters zijn snel ter plaatse. Alle communicatie verloopt in het Engels via onze coördinatie.

Wij dekken Porto centrum, Vila Nova de Gaia, Matosinhos, Maia en Gondomar. Van elke loodgieter in ons netwerk worden identiteit, kwalificaties en beroepsaansprakelijkheidsverzekering (RC Pro) geverifieerd. U ontvangt een duidelijke offerte vooraf, zodat u precies weet wat het kost.

Veelvoorkomende klussen: lekdetectie en reparatie, ontstopping van afvoeren, boilervervanging, badkamerrenovatie (leidingwerk), kraanreparatie en vervanging, en sanitaire installaties voor nieuwbouw of verbouwing.`,
    features: [
      { icon: '💧', title: 'Lekreparatie', description: 'Snelle detectie en reparatie van waterlekken, ook achter muren en onder vloeren.' },
      { icon: '🚿', title: 'Badkamer Leidingwerk', description: 'Complete sanitaire installatie voor badkamerrenovatie: douche, bad, toilet, kranen.' },
      { icon: '🔥', title: 'Boiler Service', description: 'Installatie, reparatie en onderhoud van gas- en elektrische boilers.' },
      { icon: '🚰', title: 'Spoedontverstopping', description: 'Ontstopping van afvoeren, toiletten, gootstenen en hoofdriool.' },
      { icon: '🏠', title: 'Inspectie Leidingen', description: 'Inspectie en vernieuwing van oude leidingen in historische panden.' },
      { icon: '📄', title: 'Conforme Factuur', description: 'Facturatie met IVA, geschikt voor uw Portugese belastingaangifte.' },
    ],
    whyChooseUs: [
      { title: 'Snelle Interventie', text: 'Onze loodgieters komen binnen 2-4 uur voor spoedgevallen en binnen 24-48 uur voor geplande werkzaamheden.' },
      { title: 'Transparante Prijzen', text: 'Gratis offerte vooraf. Geen verrassingen, geen verborgen kosten.' },
      { title: 'Beheer op Afstand', text: 'Ideaal voor eigenaren in Nederland: wij regelen de toegang, de interventie en het verslag.' },
    ],
    faqs: [
      { question: 'Wat kost een loodgieter in Porto?', answer: 'De prijs hangt af van de klus: soort reparatie, bereikbaarheid van de leidingen, te vervangen onderdelen en urgentie. Die prijs staat in een gratis, gedetailleerde offerte die u ontvangt voordat er werk begint.' },
      { question: 'Kunnen jullie in het weekend komen voor een noodgeval?', answer: 'Ja, onze spoedloodgieters zijn 7 dagen per week beschikbaar, inclusief weekenden en feestdagen. De prijs van een interventie buiten kantooruren staat in de gratis offerte die u vooraf ontvangt.' },
      { question: 'Mijn huurder meldt een lekkage en ik ben in Nederland. Wat nu?', answer: 'Stuur ons een WhatsApp met foto\'s van het probleem. Wij coördineren de interventie direct met uw huurder of beheerder en houden u op de hoogte bij elke stap.' },
      { question: 'Spreken de loodgieters Engels?', answer: 'Ons coördinatieteam communiceert in het Engels. De loodgieters spreken Portugees, maar alle communicatie met u (offertes, updates, facturen) verloopt in het Engels.' },
    ],
    ctaTitle: 'Gratis Loodgieter Offerte',
    ctaText: 'Beschrijf uw loodgietersprobleem en ontvang binnen 24 uur een offerte.',
    schemaServiceTypes: ['Plumbing', 'Pipe Repair', 'Drain Cleaning', 'Water Heater Repair'],
    hreflangAlternates: {
      'fr': '/fr/plombier-porto/',
      'en': '/en/plumber-porto/',
      'nl': '/nl/loodgieter-porto/',
      'es': '/es/fontanero-oporto/',
    },
    relatedSlugs: ['appartement-renovatie-porto', 'elektricien-porto', 'appartement-onderhoud-porto'],
  },

  // ─── NL: Elektricien ───
  {
    serviceKey: 'electrical',
    locale: 'nl',
    slug: 'elektricien-porto',
    metaTitle: 'Elektricien Porto | Geverifieerd & Betrouwbaar | VITFIX',
    metaDescription: 'Geverifieerde elektricien in Porto voor Nederlandse investeerders. Installatie, reparatie, inspectie, veiligheidscontrole. Engelse service, gratis offerte.',
    canonicalPath: '/nl/elektricien-porto/',
    heroTitle: 'Betrouwbare Elektricien in Porto',
    heroSubtitle: 'Installatie, reparatie en elektrische inspectie door geverifieerde professionals. Engelse communicatie voor Nederlandse en Belgische eigenaren.',
    introText: `De elektrische installatie is een cruciaal aspect van elke vastgoedinvestering in Porto. Oudere gebouwen in het historische centrum hebben vaak een volledige vernieuwing van de meterkast nodig, terwijl appartementen bestemd voor Airbnb-verhuur moeten voldoen aan de Portugese veiligheidsnormen.

VITFIX verbindt Nederlandse en Belgische eigenaren met geverifieerde elektriciens in de hele metropoolregio Porto. Voordat een elektricien zich bij ons netwerk aansluit, worden zijn identiteit, kwalificaties en beroepsaansprakelijkheidsverzekering (RC Pro) geverifieerd.

Onze diensten omvatten het volledige spectrum: installatie van stopcontacten en schakelaars, vernieuwing van de meterkast, bekabeling voor airconditioning, installatie van verlichting, inspectie en veiligheidscontrole van uw elektrische installatie, en spoedinterventies bij stroomuitval.

Voor Nederlandse investeerders die een woning renoveren in Porto bieden wij een compleet traject: controle van de bestaande installatie, gratis gedetailleerde offerte en uitvoering. Alles wordt in het Engels gecoördineerd.`,
    features: [
      { icon: '⚡', title: 'Meterkast Vernieuwing', description: 'Vernieuwing van de meterkast en bekabeling conform Portugese normen.' },
      { icon: '💡', title: 'Complete Installatie', description: 'Stopcontacten, schakelaars, verlichting, netwerkbekabeling en speciale aansluitingen.' },
      { icon: '❄️', title: 'Airco Installatie', description: 'Installatie en elektrische aansluiting van airconditioningsystemen.' },
      { icon: '📜', title: 'Veiligheidscontrole', description: 'Inspectie en veiligheidscontrole van uw elektrische installatie.' },
      { icon: '☀️', title: 'Zonnepanelen', description: 'Installatie van fotovoltaïsche systemen om uw energiekosten te verlagen.' },
      { icon: '🔌', title: 'Spoedinterventie', description: 'Snelle interventie bij stroomuitval, kortsluiting en storingen.' },
    ],
    whyChooseUs: [
      { title: 'Geverifieerde Elektriciens', text: 'Identiteit, kwalificaties en beroepsaansprakelijkheidsverzekering (RC Pro) van elke elektricien worden geverifieerd.' },
      { title: 'Gegarandeerde Conformiteit', text: 'Werkzaamheden conform Portugese normen, beschreven in de offerte en de factuur.' },
      { title: 'Engelse Documentatie', text: 'Offertes, rapporten en facturen in het Engels voor uw administratie.' },
    ],
    faqs: [
      { question: 'Mijn appartement in Porto heeft een oude meterkast. Moet die vervangen worden?', answer: 'Een elektricien kan uw meterkast controleren en u zeggen of die vernieuwd of vervangen moet worden. De prijs hangt af van de staat van de installatie en de benodigde werkzaamheden; die staat in een gratis, gedetailleerde offerte die u ontvangt voordat er werk begint.' },
      { question: 'Wat kost een airco-installatie in Porto?', answer: 'De prijs hangt af van het aantal units, hun vermogen en de moeilijkheid van de installatie (levering, montage en elektrische aansluiting). Die prijs staat in een gratis, gedetailleerde offerte die u ontvangt voordat er werk begint.' },
      { question: 'Kunnen jullie zonnepanelen installeren op mijn gebouw?', answer: 'Ja, de installatie van fotovoltaïsche systemen is mogelijk op aanvraag. De prijs hangt af van de grootte van het systeem en de configuratie van het dak; die staat in een gratis, gedetailleerde offerte.' },
    ],
    ctaTitle: 'Gratis Elektra Offerte',
    ctaText: 'Beschrijf uw elektrische behoeften en ontvang binnen 24 uur een offerte.',
    schemaServiceTypes: ['Electrician', 'Electrical Installation', 'Electrical Inspection', 'AC Installation'],
    hreflangAlternates: {
      'fr': '/fr/electricien-porto/',
      'en': '/en/electrician-porto/',
      'nl': '/nl/elektricien-porto/',
      'es': '/es/electricista-oporto/',
    },
    relatedSlugs: ['appartement-renovatie-porto', 'loodgieter-porto', 'appartement-onderhoud-porto'],
  },

  // ─── NL: Onderhoud ───
  {
    serviceKey: 'maintenance',
    locale: 'nl',
    slug: 'appartement-onderhoud-porto',
    metaTitle: 'Appartement Onderhoud Porto | Beheer op Afstand | VITFIX',
    metaDescription: 'Onderhoud van uw appartement in Porto vanuit Nederland. Bezoeken op aanvraag, reparaties, updates via WhatsApp. Engelse service voor investeerders.',
    canonicalPath: '/nl/appartement-onderhoud-porto/',
    heroTitle: 'Appartement Onderhoud & Technisch Beheer in Porto',
    heroSubtitle: 'U bent in Nederland, uw appartement staat in Porto? Wij zorgen op aanvraag voor het onderhoud, de reparaties en het technisch beheer van uw vastgoed.',
    introText: `Een appartement bezitten in Porto vanuit Nederland of België vereist een betrouwbare partner ter plaatse. Of uw woning nu wordt verhuurd op lange termijn, via Airbnb of simpelweg uw tweede huis is, regelmatig onderhoud is essentieel om de waarde te behouden en onaangename verrassingen te voorkomen.

VITFIX biedt een technische onderhouds- en beheerdienst voor Nederlandse en Belgische vastgoedeigenaren in Porto. Op aanvraag organiseren wij controlebezoeken, kleine reparaties, coördinatie met uw huurders en het afhandelen van noodgevallen. Alles wordt in het Engels gerapporteerd via WhatsApp en email.

Voor Airbnb-eigenaren zijn snelle interventies tussen boekingen mogelijk op aanvraag: controle van sanitair en elektra, kleine reparaties, vervanging van lampen en accessoires, technische reiniging van airconditioningfilters. Voor langetermijnverhuur kunnen op aanvraag controles voor de winter en voor de zomer worden georganiseerd om kostbare schade te voorkomen.

U hoeft niet te reizen voor een vakman: meld het probleem via WhatsApp met foto's, wij coördineren de reparatie en de toegang met uw huurder of uw contactpersoon ter plaatse, en u ontvangt foto's van het afgeronde werk. Voor elke interventie krijgt u eerst een gratis offerte ter goedkeuring.`,
    features: [
      { icon: '🏠', title: 'Onderhoudsbezoeken', description: 'Bezoeken op aanvraag: sanitair, elektra, vocht en apparatuur, met foto\'s.' },
      { icon: '🔑', title: 'Gecoördineerde Toegang', description: 'Coördinatie van de toegang voor vakmensen met uw huurder of uw contactpersoon ter plaatse.' },
      { icon: '📱', title: 'WhatsApp Updates', description: 'Foto- en videorapporten en directe communicatie in het Engels.' },
      { icon: '🛠️', title: 'Kleine Reparaties', description: 'Kleine klussen, vervanging van apparatuur, snelle reparaties.' },
      { icon: '⚠️', title: 'Spoed 7/7', description: 'Prioritaire interventie bij lekkage, storing of huurdersnoodgeval.' },
      { icon: '📊', title: 'Fotorapporten', description: 'Foto\'s via WhatsApp na elk bezoek of elke reparatie, zodat u altijd weet hoe uw woning erbij staat.' },
    ],
    whyChooseUs: [
      { title: 'Betrouwbare Partner', text: 'Eén aanspreekpunt voor uw woning in Porto: bezoeken, toegang, reparaties en noodgevallen.' },
      { title: 'Gegarandeerde Reactiesnelheid', text: 'Antwoord binnen 2 uur voor noodgevallen, interventie binnen 24 uur voor geplande reparaties.' },
      { title: 'Alles in het Engels', text: 'Communicatie, rapporten, offertes en facturen volledig in het Engels.' },
    ],
    faqs: [
      { question: 'Wat kost het onderhoud van mijn appartement?', answer: 'De prijs hangt af van uw woning en de gevraagde interventies: controlebezoek, kleine reparaties, noodgeval. Die prijs staat in een gratis, gedetailleerde offerte die u ontvangt voordat er werk begint.' },
      { question: 'Mijn huurder belt over een probleem. Kunnen jullie dat voor mij afhandelen?', answer: 'Dat is precies onze rol. Uw huurder kan ons rechtstreeks contacteren. Wij stellen de diagnose, sturen indien nodig een vakman, en houden u bij elke stap op de hoogte. U keurt offertes goed vanuit Nederland.' },
      { question: 'Bieden jullie een service voor Airbnb-eigenaren?', answer: 'Ja, op aanvraag: technische controle tussen boekingen, snelle reparaties, vervanging van kapotte apparatuur en onderhoud van airco en sanitair. Meld het via WhatsApp met foto\'s, wij coördineren de interventie.' },
      { question: 'Ik heb net een appartement in Porto gekocht. Waar begin ik?', answer: 'Begin met een controlebezoek van uw woning (sanitair, elektra, schrijnwerk, dak). Zo worden de prioritaire werkzaamheden duidelijk, die vervolgens in een gratis offerte worden beschreven.' },
    ],
    ctaTitle: 'Vraag een Onderhoudsofferte Aan',
    ctaText: 'Beschrijf uw woning en behoeften. Persoonlijke offerte binnen 48 uur.',
    schemaServiceTypes: ['Property Maintenance', 'Home Inspection', 'Handyman'],
    hreflangAlternates: {
      'fr': '/fr/entretien-appartement-porto/',
      'en': '/en/property-maintenance-porto/',
      'nl': '/nl/appartement-onderhoud-porto/',
      'es': '/es/mantenimiento-apartamento-oporto/',
    },
    relatedSlugs: ['appartement-renovatie-porto', 'loodgieter-porto', 'elektricien-porto'],
  },
]

// ─────────────────────────────────────
// SPANISH INVESTOR PAGES
// ─────────────────────────────────────

export const ES_INVESTOR_PAGES: InvestorPage[] = [
  // ─── ES: Reformas ───
  {
    serviceKey: 'renovation',
    locale: 'es',
    slug: 'reformas-apartamento-oporto',
    metaTitle: 'Reformas Apartamento Oporto | Para Inversores Españoles | VITFIX',
    metaDescription: 'Reformas de apartamento en Oporto para inversores españoles. Obras llave en mano, presupuesto gratis, seguimiento a distancia. Fontanería, electricidad, pintura.',
    canonicalPath: '/es/reformas-apartamento-oporto/',
    heroTitle: 'Reformas y Renovación en Oporto para Inversores Españoles',
    heroSubtitle: 'Su apartamento en Oporto merece los mejores profesionales. Reformas llave en mano con seguimiento a distancia, presupuesto gratis y comunicación en español.',
    introText: `¿Tiene un apartamento en Oporto, o está a punto de comprar uno, y vive en España? Reformar un apartamento a distancia puede ser complicado sin un socio local de confianza.

VITFIX es su aliado en Oporto para todo tipo de obras y reformas. Nuestra red de profesionales verificados cubre toda la zona metropolitana: Oporto centro, Vila Nova de Gaia, Matosinhos, Maia, Gondomar y Valongo. Coordinamos su reforma de principio a fin, incluso cuando usted está en España.

Nuestro servicio está diseñado para propietarios a distancia: presupuestos detallados por email, seguimiento fotográfico por WhatsApp, facturación conforme a la legislación portuguesa (IVA incluido). Ya sea una reforma integral para alquiler vacacional, una renovación de baño, o la puesta al día de la instalación eléctrica, nuestros profesionales trabajan con calidad y transparencia.

Las obras más habituales incluyen: reforma de baños y cocinas, pintura interior, sustitución de tuberías antiguas, actualización del cuadro eléctrico, instalación de aire acondicionado y aislamiento térmico. Cada intervención la realiza un profesional verificado con garantía.`,
    features: [
      { icon: '🏗️', title: 'Reforma Integral', description: 'Cocina, baño, suelos, pintura, renovación completa de su vivienda en Oporto.' },
      { icon: '📱', title: 'Seguimiento a Distancia', description: 'Fotos y vídeos por WhatsApp en cada etapa. Gestione su obra desde España.' },
      { icon: '🇬🇧', title: 'Comunicación en Inglés', description: 'Toda la comunicación en inglés. Presupuestos y facturas en inglés.' },
      { icon: '💰', title: 'Presupuesto Gratis', description: 'Estimación clara y detallada sin compromiso. Precios transparentes.' },
      { icon: '✅', title: 'Profesionales Verificados', description: 'Identidad, cualificaciones y seguro de responsabilidad civil profesional (RC Pro) verificados.' },
      { icon: '📋', title: 'Llave en Mano', description: 'Coordinamos toda la obra: los gremios, el seguimiento de los trabajos y la limpieza final.' },
    ],
    whyChooseUs: [
      { title: 'Especialistas en Inversores Extranjeros', text: 'Conocemos las necesidades de los propietarios españoles en Oporto: normativa local, seguimiento a distancia, presupuestos claros.' },
      { title: 'Red Local Verificada', text: 'Profesionales verificados en la zona metropolitana de Oporto.' },
      { title: 'Gestión Completa del Proyecto', text: 'Desde la primera visita técnica hasta la limpieza final, coordinamos toda la obra.' },
    ],
    faqs: [
      { question: '¿Cuánto cuesta reformar un apartamento en Oporto?', answer: 'El precio depende del alcance de las obras: superficie y estado de la vivienda, gremios implicados y acabados elegidos. Figura en un presupuesto gratuito y detallado, entregado antes de empezar cualquier trabajo.' },
      { question: '¿Puedo gestionar las obras desde España?', answer: 'Por supuesto. Enviamos informes fotográficos y de vídeo por WhatsApp en cada fase y usted aprueba los materiales por email.' },
      { question: '¿Cuánto tiempo dura una reforma completa?', answer: 'Depende del alcance de las obras y del estado de la vivienda. Le entregamos un calendario detallado con el presupuesto, antes de empezar.' },
    ],
    ctaTitle: 'Solicite un Presupuesto Gratis',
    ctaText: 'Describa su proyecto y reciba un presupuesto detallado en 48h. Sin compromiso.',
    schemaServiceTypes: ['Renovation', 'Construction', 'Painting', 'Tiling', 'Kitchen Renovation', 'Bathroom Renovation'],
    hreflangAlternates: {
      'fr': '/fr/travaux-appartement-porto/',
      'en': '/en/apartment-renovation-porto/',
      'nl': '/nl/appartement-renovatie-porto/',
      'es': '/es/reformas-apartamento-oporto/',
    },
    relatedSlugs: ['fontanero-oporto', 'electricista-oporto', 'mantenimiento-apartamento-oporto'],
  },

  // ─── ES: Fontanero ───
  {
    serviceKey: 'plumbing',
    locale: 'es',
    slug: 'fontanero-oporto',
    metaTitle: 'Fontanero Oporto | Servicio Rápido y Fiable | VITFIX',
    metaDescription: 'Fontanero en Oporto para propietarios españoles. Averías, fugas, instalaciones sanitarias. Servicio en inglés, presupuesto gratis, intervención rápida.',
    canonicalPath: '/es/fontanero-oporto/',
    heroTitle: 'Fontanero Profesional en Oporto',
    heroSubtitle: '¿Fuga de agua, atasco o avería del calentador? Nuestros fontaneros verificados intervienen rápidamente en todo Oporto. Comunicación en inglés garantizada.',
    introText: `Encontrar un fontanero de confianza en Oporto como propietario español puede ser complicado. La barrera del idioma, el desconocimiento de la normativa local y la dificultad para comparar precios son problemas reales. VITFIX los resuelve todos.

Nuestra red de fontaneros verificados cubre toda la zona metropolitana de Oporto: desde el centro histórico hasta Vila Nova de Gaia, pasando por Matosinhos, Maia y Gondomar. Cada intervención se coordina a través de nuestro equipo, que se comunica en inglés, desde el primer diagnóstico hasta la facturación.

Tanto si su apartamento Airbnb tiene una fuga urgente entre huéspedes, como si su edificio de inversión necesita una renovación de las tuberías, o quiere modernizar el baño de su segunda residencia, nuestros fontaneros actúan con profesionalidad y transparencia.

Las intervenciones más habituales incluyen: reparación de fugas, desatascos, sustitución de calentadores, renovación de baños, reparación de grifos e instalaciones sanitarias para reformas.`,
    features: [
      { icon: '💧', title: 'Reparación de Fugas', description: 'Detección y reparación rápida de fugas de agua, incluso ocultas tras paredes.' },
      { icon: '🚿', title: 'Baño Completo', description: 'Fontanería completa para reforma de baño: ducha, bañera, WC, grifería.' },
      { icon: '🔥', title: 'Calentador y Caldera', description: 'Instalación, reparación y mantenimiento de calentadores de gas y eléctricos.' },
      { icon: '🚰', title: 'Desatasco Urgente', description: 'Desatasco de tuberías, fregaderos, WC y bajantes. Intervención rápida.' },
      { icon: '🏠', title: 'Puesta a Norma', description: 'Adecuación de las instalaciones de fontanería en edificios antiguos de Oporto.' },
      { icon: '📄', title: 'Factura Legal', description: 'Facturación con IVA, válida para sus declaraciones fiscales en Portugal.' },
    ],
    whyChooseUs: [
      { title: 'Intervención Rápida', text: 'Nuestros fontaneros acuden en 2-4 horas para urgencias y en 24-48 horas para trabajos programados.' },
      { title: 'Precios Claros', text: 'Presupuesto gratis antes de la intervención. Sin sorpresas ni costes ocultos.' },
      { title: 'Gestión a Distancia', text: 'Ideal para propietarios en España: gestionamos el acceso, la intervención y el informe.' },
    ],
    faqs: [
      { question: '¿Cuánto cobra un fontanero en Oporto?', answer: 'El precio depende de la intervención: tipo de reparación, acceso a las tuberías, piezas que sustituir y urgencia. Figura en un presupuesto gratuito y detallado, entregado antes de empezar cualquier trabajo.' },
      { question: '¿Pueden venir en fin de semana por una urgencia?', answer: 'Sí, nuestros fontaneros de urgencia están disponibles los 7 días de la semana, incluidos fines de semana y festivos. El precio de una intervención fuera del horario laboral figura en el presupuesto gratuito que recibe antes de la intervención.' },
      { question: 'Estoy en España y mi inquilino avisa de una fuga. ¿Qué hago?', answer: 'Envíenos un WhatsApp con las fotos del problema. Coordinamos la intervención directamente con su inquilino o gestor, y le mantenemos informado en cada paso.' },
      { question: '¿Los fontaneros hablan español?', answer: 'Nuestro equipo de coordinación se comunica en inglés y puede asistir en español básico. Los fontaneros hablan portugués, pero toda la comunicación con usted (presupuestos, seguimiento, facturas) se realiza en inglés.' },
    ],
    ctaTitle: 'Presupuesto de Fontanería Gratis',
    ctaText: 'Describa su problema de fontanería y reciba un presupuesto en 24h.',
    schemaServiceTypes: ['Plumbing', 'Pipe Repair', 'Drain Cleaning', 'Water Heater Repair'],
    hreflangAlternates: {
      'fr': '/fr/plombier-porto/',
      'en': '/en/plumber-porto/',
      'nl': '/nl/loodgieter-porto/',
      'es': '/es/fontanero-oporto/',
    },
    relatedSlugs: ['reformas-apartamento-oporto', 'electricista-oporto', 'mantenimiento-apartamento-oporto'],
  },

  // ─── ES: Electricista ───
  {
    serviceKey: 'electrical',
    locale: 'es',
    slug: 'electricista-oporto',
    metaTitle: 'Electricista Oporto | Verificado y Profesional | VITFIX',
    metaDescription: 'Electricista verificado en Oporto para inversores españoles. Instalación, reparación, revisión de seguridad, aire acondicionado. Presupuesto gratis.',
    canonicalPath: '/es/electricista-oporto/',
    heroTitle: 'Electricista Profesional en Oporto',
    heroSubtitle: 'Instalaciones, reparaciones y revisiones eléctricas por profesionales verificados. Comunicación en inglés para propietarios españoles.',
    introText: `La instalación eléctrica es un aspecto clave de cualquier inversión inmobiliaria en Oporto. Los edificios antiguos del centro histórico suelen necesitar una renovación completa del cuadro eléctrico, mientras que los apartamentos destinados a alquiler vacacional deben cumplir las normas de seguridad portuguesas.

VITFIX conecta a los propietarios españoles con electricistas verificados en toda la zona metropolitana de Oporto. Antes de que un electricista se una a nuestra red, verificamos su identidad, sus cualificaciones y su seguro de responsabilidad civil profesional (RC Pro).

Nuestras intervenciones cubren todo el espectro eléctrico: instalación de enchufes e interruptores, renovación del cuadro eléctrico, cableado para aire acondicionado, instalación de iluminación, inspección y revisión de seguridad de su instalación eléctrica, e intervenciones de urgencia por cortes de luz.

Para los inversores españoles que reforman una vivienda en Oporto, ofrecemos un servicio completo: revisión de la instalación existente, presupuesto detallado y gratuito, y ejecución de los trabajos.`,
    features: [
      { icon: '⚡', title: 'Cuadro Eléctrico', description: 'Renovación del cuadro eléctrico y cableado conforme a la normativa portuguesa.' },
      { icon: '💡', title: 'Instalación Completa', description: 'Enchufes, interruptores, iluminación, cableado de red y tomas especiales.' },
      { icon: '❄️', title: 'Aire Acondicionado', description: 'Instalación y conexión eléctrica de sistemas de climatización.' },
      { icon: '📜', title: 'Revisión de Seguridad', description: 'Inspección y revisión de seguridad de su instalación eléctrica.' },
      { icon: '☀️', title: 'Paneles Solares', description: 'Instalación de sistemas fotovoltaicos para reducir sus costes energéticos.' },
      { icon: '🔌', title: 'Urgencias', description: 'Intervención rápida en cortes de luz, cortocircuitos y averías.' },
    ],
    whyChooseUs: [
      { title: 'Electricistas Verificados', text: 'Verificamos la identidad, las cualificaciones y el seguro de responsabilidad civil profesional (RC Pro) de cada electricista.' },
      { title: 'Conformidad Garantizada', text: 'Trabajos conformes a la normativa portuguesa, detallados en el presupuesto y la factura.' },
      { title: 'Documentación en Inglés', text: 'Presupuestos, informes y facturas en inglés para su administración.' },
    ],
    faqs: [
      { question: 'Mi apartamento en Oporto tiene un cuadro eléctrico antiguo. ¿Hay que cambiarlo?', answer: 'Un electricista puede revisar su cuadro y decirle si hay que actualizarlo o sustituirlo. El precio depende del estado de la instalación y de los trabajos necesarios; figura en un presupuesto gratuito y detallado, entregado antes de empezar cualquier trabajo.' },
      { question: '¿Cuánto cuesta instalar aire acondicionado en Oporto?', answer: 'El precio depende del número de unidades, de su potencia y de la dificultad de instalación (equipo, montaje y conexión eléctrica). Figura en un presupuesto gratuito y detallado, entregado antes de empezar cualquier trabajo.' },
      { question: '¿Pueden instalar paneles solares en mi edificio?', answer: 'Sí, la instalación de sistemas fotovoltaicos es posible bajo petición. El precio depende del tamaño del sistema y de la configuración del tejado; figura en un presupuesto gratuito y detallado.' },
    ],
    ctaTitle: 'Presupuesto Eléctrico Gratis',
    ctaText: 'Describa sus necesidades eléctricas y reciba un presupuesto en 24h.',
    schemaServiceTypes: ['Electrician', 'Electrical Installation', 'Electrical Inspection', 'AC Installation'],
    hreflangAlternates: {
      'fr': '/fr/electricien-porto/',
      'en': '/en/electrician-porto/',
      'nl': '/nl/elektricien-porto/',
      'es': '/es/electricista-oporto/',
    },
    relatedSlugs: ['reformas-apartamento-oporto', 'fontanero-oporto', 'mantenimiento-apartamento-oporto'],
  },

  // ─── ES: Mantenimiento ───
  {
    serviceKey: 'maintenance',
    locale: 'es',
    slug: 'mantenimiento-apartamento-oporto',
    metaTitle: 'Mantenimiento Apartamento Oporto | Gestión a Distancia | VITFIX',
    metaDescription: 'Mantenimiento de su apartamento en Oporto desde España. Visitas bajo petición, reparaciones, seguimiento por WhatsApp. Servicio en inglés para inversores.',
    canonicalPath: '/es/mantenimiento-apartamento-oporto/',
    heroTitle: 'Mantenimiento y Gestión Técnica en Oporto',
    heroSubtitle: '¿Está en España y su apartamento está en Oporto? Bajo petición, nos encargamos del mantenimiento, las reparaciones y la gestión técnica de su inmueble.',
    introText: `Ser propietario de un apartamento en Oporto desde España requiere un socio de confianza in situ. Ya sea que su vivienda esté en alquiler de larga duración, en Airbnb o sea simplemente su segunda residencia, el mantenimiento regular es esencial para conservar su valor y evitar sorpresas desagradables.

VITFIX ofrece un servicio de mantenimiento y gestión técnica para propietarios españoles en Oporto. Bajo petición, organizamos visitas de revisión, pequeñas reparaciones habituales, coordinación con sus inquilinos y gestión de emergencias. Todo se reporta en inglés por WhatsApp y email.

Para propietarios de Airbnb, las intervenciones rápidas entre estancias son posibles bajo petición: revisión de fontanería y electricidad, pequeñas reparaciones, sustitución de bombillas y accesorios, limpieza técnica de filtros de aire acondicionado. Para alquileres de larga duración, se pueden organizar bajo petición revisiones antes del invierno y antes del verano para prevenir daños costosos.

No tiene que desplazarse para recibir a un técnico: avísenos por WhatsApp con fotos, coordinamos la reparación y el acceso con su inquilino o su contacto local, y recibe las fotos del trabajo terminado. Cada intervención va precedida de un presupuesto gratuito que usted aprueba.`,
    features: [
      { icon: '🏠', title: 'Visitas de Mantenimiento', description: 'Visitas bajo petición: fontanería, electricidad, humedad y equipos, con fotos.' },
      { icon: '🔑', title: 'Acceso Coordinado', description: 'Coordinación del acceso de los profesionales con su inquilino o su contacto local.' },
      { icon: '📱', title: 'Seguimiento WhatsApp', description: 'Informes con fotos y vídeos, comunicación instantánea en inglés.' },
      { icon: '🛠️', title: 'Reparaciones Corrientes', description: 'Pequeños trabajos, sustitución de equipos, reparaciones rápidas.' },
      { icon: '⚠️', title: 'Urgencias 7/7', description: 'Intervención prioritaria en caso de fuga, avería o emergencia del inquilino.' },
      { icon: '📊', title: 'Informes con Fotos', description: 'Fotos por WhatsApp después de cada visita o reparación, para que siempre sepa el estado de su vivienda.' },
    ],
    whyChooseUs: [
      { title: 'Socio de Confianza', text: 'Un único interlocutor para su inmueble en Oporto: visitas, acceso, reparaciones y urgencias.' },
      { title: 'Rapidez Garantizada', text: 'Respuesta en 2 horas para urgencias, intervención en 24 horas para reparaciones programadas.' },
      { title: 'Todo en Inglés', text: 'Comunicación, informes, presupuestos y facturas completamente en inglés.' },
    ],
    faqs: [
      { question: '¿Cuánto cuesta el mantenimiento de mi apartamento?', answer: 'El precio depende de su vivienda y de las intervenciones solicitadas: visita de revisión, pequeñas reparaciones, urgencia. Figura en un presupuesto gratuito y detallado, entregado antes de empezar cualquier trabajo.' },
      { question: 'Mi inquilino llama por un problema. ¿Pueden gestionarlo por mí?', answer: 'Exactamente ese es nuestro papel. Su inquilino puede contactarnos directamente. Diagnosticamos el problema, enviamos un profesional si es necesario, y le mantenemos informado en cada paso. Usted aprueba los presupuestos desde España.' },
      { question: '¿Tienen servicio para propietarios de Airbnb?', answer: 'Sí, bajo petición: revisión técnica entre reservas, reparaciones rápidas, sustitución de equipos dañados y mantenimiento del aire acondicionado y la fontanería. Avísenos por WhatsApp con fotos y coordinamos la intervención.' },
      { question: 'Acabo de comprar un apartamento en Oporto. ¿Por dónde empiezo?', answer: 'Empiece por una visita de revisión de su vivienda (fontanería, electricidad, carpintería, cubierta). Permite identificar los trabajos prioritarios, que luego se detallan en un presupuesto gratuito.' },
    ],
    ctaTitle: 'Solicite un Presupuesto de Mantenimiento',
    ctaText: 'Describa su vivienda y necesidades. Presupuesto personalizado en 48h.',
    schemaServiceTypes: ['Property Maintenance', 'Home Inspection', 'Handyman'],
    hreflangAlternates: {
      'fr': '/fr/entretien-appartement-porto/',
      'en': '/en/property-maintenance-porto/',
      'nl': '/nl/appartement-onderhoud-porto/',
      'es': '/es/mantenimiento-apartamento-oporto/',
    },
    relatedSlugs: ['reformas-apartamento-oporto', 'fontanero-oporto', 'electricista-oporto'],
  },
]

// ─── Helper functions ───

export function getInvestorPage(locale: 'fr' | 'nl' | 'es', slug: string): InvestorPage | undefined {
  const pages = locale === 'fr' ? FR_INVESTOR_PAGES : locale === 'nl' ? NL_INVESTOR_PAGES : ES_INVESTOR_PAGES
  return pages.find(p => p.slug === slug)
}

export function getInvestorPagesByLocale(locale: 'fr' | 'nl' | 'es'): InvestorPage[] {
  return locale === 'fr' ? FR_INVESTOR_PAGES : locale === 'nl' ? NL_INVESTOR_PAGES : ES_INVESTOR_PAGES
}

export function getAllInvestorSlugs(locale: 'fr' | 'nl' | 'es'): string[] {
  return getInvestorPagesByLocale(locale).map(p => p.slug)
}

// Coverage areas shared across all investor pages
export const PORTO_COVERAGE_AREAS = [
  'Porto', 'Vila Nova de Gaia', 'Matosinhos', 'Maia', 'Gondomar', 'Valongo', 'Marco de Canaveses', 'Penafiel',
]
