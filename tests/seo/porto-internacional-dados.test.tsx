// tests/seo/porto-internacional-dados.test.tsx
//
// Audit SEO de décembre 2026, pages Porto du sitemap 3 : services anglais (lib/data/en-services-data.ts, app/en/[slug]),
// urgence /en/emergency-home-repair-porto/ et pages investisseurs FR, NL et ES (lib/data/investor-pages-data.ts,
// components/investor/InvestorPageTemplate.tsx). Règle 0.2 du plan SEO PT : aucune donnée inventée ; décision déléguée par
// le propriétaire le 19/12/2026 (« fais au mieux le plus cohérent pro et efficace pour le SEO »).
// - Aucun prix de ces pages n'est confirmé : ni montant (euros, tarif horaire, supplément en %, prix au m², formule
//   mensuelle, retour sur investissement), ni durée de chantier chiffrée ; une question de prix reste, avec une réponse
//   sans chiffre qui renvoie au devis gratuit.
// - Ni certification ni licence affirmée, ni « keuring » (le contrôle électrique officiel en Belgique) : seule la
//   vérification réelle de la plateforme (identité, qualifications, assurance RC Pro, /pt/profissionais-verificados/). Ni
//   certificat énergétique délivré par nos électriciens, ni certificat électrique dit obligatoire pour vendre ou louer.
// - Ni permis de travaux ni démarches administratives promis : la FAQ du permis des quatre pages de rénovation est retirée
//   (« a Câmara Municipal permit is required » contredisait l'article PT relu contre le RJUE, lib/data/seo-pages-data.ts,
//   et aucune affirmation légale n'est ajoutée).
// - Ni Golden Visa, ni régime NHR, ni fiscalité, ni chiffres de marché, ni réseau ou popularité affirmés ; ni formule
//   d'entretien, ni garde de clés, ni coordinateur dédié, ni gestion de propriété (seulement la gestion technique, sur
//   demande).
// - JSON-LD : un `Service` fourni par l'entité unique #business (components/common/CoquilleRacine.tsx), comme les pages PT
//   (lib/seo/pt-schemas.ts) ; plus de LocalBusiness à une adresse et des coordonnées inventées au centre de Porto, ni
//   FAQPage, ni Offer.
// Les motifs portent sur chaque champ des données, sur le texte rendu des trois gabarits (textes écrits en dur compris) et
// sur les métadonnées de la page d'urgence ; une contre-épreuve vérifie qu'ils attrapent les formules retirées par l'audit
// et celles relevées en relecture.
// Gardés : les délais de réponse, confirmés par le propriétaire le 13/10/2026 ; la garantie des travaux (« Conformité
// Garantie », « avec garantie sur les travaux »), Vitfix ayant sa propre équipe (rappel du propriétaire le 19/12/2026) ;
// autant de blocs sur les pages d'entretien. Avis et clientèle affirmée du texte rendu :
// tests/seo/pt-sinais-confianca.test.tsx.

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

// next.config.ts déclare trailingSlash: true ; next/link lit cette variable pour normaliser les href rendus.
vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/',
  notFound: () => { throw new Error('notFound') },
}))

import EnServicePage from '@/app/en/[slug]/page'
import EnEmergencyPage, { metadata as metadataUrgence } from '@/app/en/emergency-home-repair-porto/page'
import InvestorPageTemplate from '@/components/investor/InvestorPageTemplate'
import { EN_SERVICE_PAGES } from '@/lib/data/en-services-data'
import { FR_INVESTOR_PAGES, NL_INVESTOR_PAGES, ES_INVESTOR_PAGES } from '@/lib/data/investor-pages-data'
import { ENTITE_PT } from '@/lib/seo/entite-pt'

const INVESTISSEURS = [...FR_INVESTOR_PAGES, ...NL_INVESTOR_PAGES, ...ES_INVESTOR_PAGES]
const PAGES = [...EN_SERVICE_PAGES, ...INVESTISSEURS]

/** Chaque texte d'une entrée, avec le chemin de son champ (« faqs.2.answer »), tableaux et objets imbriqués compris. */
function textes(valeur: unknown, chemin = ''): Array<[string, string]> {
  if (typeof valeur === 'string') return [[chemin, valeur]]
  if (Array.isArray(valeur)) return valeur.flatMap((v, i) => textes(v, `${chemin}.${i}`))
  if (valeur && typeof valeur === 'object') {
    return Object.entries(valeur).flatMap(([cle, v]) => textes(v, chemin ? `${chemin}.${cle}` : cle))
  }
  return []
}

const texteDe = (valeur: unknown) => textes(valeur).map(([, texte]) => texte).join('\n')

// Ce qu'aucun texte de ces pages ne doit plus contenir. Un mot courant qui a aussi un emploi légitime dans ces pages est
// borné à son contexte : « required » après is, are ou be (« no commitment required » reste), « vereist » sauf suivi d'un
// article (« vereist een betrouwbare partner » reste), « clés » sauf « clés en main », « keuring » sauf « goedkeuring »,
// « sleutel(s) » et « llaves » en mot entier (« sleutelklaar », « Llave en Mano » restent). Depuis le retrait de la FAQ du
// permis, aucun « licencia » légitime ne reste : tout « licen… » est visé.
const INTERDITS: Array<[string, RegExp]> = [
  ['montant', /€|\d\s*(eur|euros?)\b|\d\s*%|m²|\b(per|par|por) (hour|heure|uur|hora|month|mois|maand|mes)\b|\/(mois|maand|mes|month)\b/i],
  ['durée de chantier chiffrée', /\b\d+\s*(weeks?|semaines?|weken|semanas?|months?|mois|maanden|meses)\b|\b\d+\s*(-\s*\d+\s*)?(days?|jours?|dagen|d[ií]as)\b(?!\s+(?:a|per|de la|a la|in de)\s+(?:week|semaine|semana)\b|\s+sur\s+7\b)/i],
  ['certification ou licence', /certifi|licen[cs]|agréé|DGEG|gecertific|certificad|certificac|energiecertific|(?<!goed)keuring|erkend|acreditad|homologad/i],
  ['obligation légale', /obligatoire|\bverplichte?\b|obligatori[oa]s?\b|mandatory|compulsory|law requires|required by law|legally required|\b(is|are|be) required\b|\brequise?s?\b|\bvereist\b(?!\s+(een|de|het|uw)\b)|\bse requieren?\b|requeridas por la legislaci[óo]n|exig[ée]e?s? par la loi|exigid[oa]s? por (la )?ley|wettelijk/i],
  ['permis ou démarches promis', /\bpermits?\b|\bpermis\b|vergunning|paperwork|démarches administratives|regelen de administratie|\btrámites\b/i],
  ['Golden Visa ou NHR', /golden[- ]?visa|\bNHR\b|non[- ]habitual|non habituel|residente (n[ãa]o|no) habitual|niet[- ]gewoon/i],
  ['marché affirmé', /retour sur investissement|terugverdientijd|amortizaci[óo]n|rental yields?|rendements? locatifs?|huurrendement|rentabilidad|excellent returns|most attractive|tourism demand|demande touristique|toerisme|demanda tur[íi]stica|destinos favoritos|fiscalit[ée]|fiscalidad/i],
  ['réseau ou popularité affirmés', /many of our|most of our|popular with|populairste|thousands|hundreds of|des milliers|milliers d.investisseurs|duizenden|honderden|miles de|cientos de|\bpopulaires?\b|\bpopular\b/i],
  ['offre ou engagement non documentés', /key holding|spare key|\bkeys\b|\bclés\b(?! en main)|sleutelbeheer|reservesleutel|\bsleutels?\b|\bllaves\b|maintenance coordinator|recurring maintenance|rental management|gestion locative|verhuurbeheer|gesti[óo]n de alquiler|property management|gestion (de )?propri[ée]t[ée]|vastgoedbeheer|gesti[óo]n de (la )?propiedad|\bpay (only )?after\b|\bpackages?\b|\bformul(e|es|a|as)\b|f[óo]rmulas?\b|monthly or quarterly|mensuelles ou trimestrielles|maandelijkse of driemaandelijkse|mensuales o trimestrales|rapport annuel|jaarlijks rapport|informe anual/i],
]

/** Les catégories d'INTERDITS présentes dans un texte. */
const interdits = (texte: string) => INTERDITS.filter(([, motif]) => motif.test(texte)).map(([nom]) => nom)

type Noeud = Record<string, unknown>

/** Les nœuds JSON-LD rendus dans le conteneur, objets imbriqués compris (adresse, coordonnées, offre, fil d'Ariane). */
function noeudsJsonLd(container: HTMLElement): Noeud[] {
  const noeuds: Noeud[] = []
  const parcourir = (valeur: unknown) => {
    if (Array.isArray(valeur)) valeur.forEach(parcourir)
    else if (valeur && typeof valeur === 'object') {
      noeuds.push(valeur as Noeud)
      Object.values(valeur).forEach(parcourir)
    }
  }
  container.querySelectorAll('script[type="application/ld+json"]').forEach((script) => parcourir(JSON.parse(script.textContent ?? '')))
  return noeuds
}

const typesDe = (noeud: Noeud) => ([] as unknown[]).concat(noeud['@type'] ?? []).map(String)

const TYPES_INTERDITS = ['LocalBusiness', 'EmergencyService', 'HomeAndConstructionBusiness', 'FAQPage', 'GeoCoordinates', 'Offer', 'PostalAddress', 'AggregateRating', 'Review']
const CLES_INTERDITES = ['address', 'geo', 'telephone', 'priceRange', 'availableLanguage', 'offers', 'openingHoursSpecification', 'hoursAvailable', 'aggregateRating', 'review']

type Attendu = { url?: string; description?: string; filAriane?: boolean }

/** Écarts du graphe d'une page : un seul Service, fourni par #business, servi dans des villes, rien de ce que la règle 0.2 retire. */
function ecartsJsonLd(nom: string, noeuds: Noeud[], attendu: Attendu): string[] {
  const ecarts: string[] = []
  const services = noeuds.filter((n) => typesDe(n).includes('Service'))
  if (services.length !== 1) ecarts.push(`${nom} : ${services.length} nœud(s) Service`)
  for (const service of services) {
    const provider = service.provider as Noeud | undefined
    if (provider?.['@id'] !== ENTITE_PT.id || Object.keys(provider ?? {}).length !== 1) ecarts.push(`${nom} : provider ${JSON.stringify(provider)}`)
    if (!JSON.stringify(service.areaServed ?? null).includes('"@type":"City"')) ecarts.push(`${nom} : areaServed sans City`)
    if (attendu.url && service.url !== attendu.url) ecarts.push(`${nom} : url ${String(service.url)}`)
    if (attendu.description && service.description !== attendu.description) ecarts.push(`${nom} : description`)
  }
  for (const type of noeuds.flatMap(typesDe)) if (TYPES_INTERDITS.includes(type)) ecarts.push(`${nom} : ${type}`)
  for (const cle of CLES_INTERDITES) if (noeuds.some((n) => cle in n)) ecarts.push(`${nom} : clé ${cle}`)
  if (attendu.filAriane && !noeuds.some((n) => typesDe(n).includes('BreadcrumbList'))) ecarts.push(`${nom} : sans fil d'Ariane`)
  return ecarts
}

type PageRendue = { nom: string; texte: string; noeuds: Noeud[]; attendu: Attendu }

/** Les 22 pages rendues une à une : texte (textes écrits en dur du gabarit et JSON-LD compris), nœuds JSON-LD et attendus du Service. */
async function pagesRendues(): Promise<PageRendue[]> {
  const rendues: PageRendue[] = []
  const lire = (nom: string, { container, unmount }: { container: HTMLElement; unmount: () => void }, attendu: Attendu) => {
    rendues.push({ nom, texte: container.textContent ?? '', noeuds: noeudsJsonLd(container), attendu })
    unmount()
  }
  const attenduDe = (page: { canonicalPath: string; metaDescription: string }): Attendu => ({
    url: `https://vitfix.io${page.canonicalPath}`,
    description: page.metaDescription,
    filAriane: true,
  })
  for (const page of EN_SERVICE_PAGES) {
    lire(page.canonicalPath, render(await EnServicePage({ params: Promise.resolve({ slug: page.slug }) })), attenduDe(page))
  }
  for (const page of INVESTISSEURS) lire(page.canonicalPath, render(<InvestorPageTemplate page={page} />), attenduDe(page))
  lire('/en/emergency-home-repair-porto/', render(<EnEmergencyPage />), {})
  return rendues
}

describe('pages Porto du sitemap 3 : ni prix, ni certification, ni marché inventés (audit SEO de décembre 2026)', () => {
  it('aucun champ texte des pages anglaises et des pages investisseurs FR, NL et ES : ni montant, ni durée de chantier, ni certification, licence, keuring ou obligation légale, ni permis ou démarches promis, ni Golden Visa ou NHR, ni marché, réseau, gestion de propriété ou autre offre non documentés', () => {
    expect([EN_SERVICE_PAGES.length, INVESTISSEURS.length]).toEqual([9, 12])
    const trouves = PAGES.flatMap((page) =>
      textes(page).flatMap(([champ, texte]) => interdits(texte).map((nom) => `${page.canonicalPath} ${champ} : ${nom}`)),
    )
    expect(trouves).toEqual([])
  })

  it('texte rendu des trois gabarits, textes écrits en dur compris, et métadonnées de la page d’urgence : rien de ce qui est interdit', async () => {
    const lus: Array<[string, string]> = [
      ...(await pagesRendues()).map(({ nom, texte }): [string, string] => [nom, texte]),
      ['/en/emergency-home-repair-porto/ (métadonnées)', texteDe(metadataUrgence)],
    ]
    expect(lus).toHaveLength(23)
    expect(lus.flatMap(([nom, texte]) => interdits(texte).map((motif) => `${nom} : ${motif}`))).toEqual([])
  })

  it('contre-épreuve : les motifs attrapent les formules retirées par l’audit et celles relevées en relecture', () => {
    const formules = [
      'from €30 for simple repairs', 'between 25-40 per hour', 'takes 6-10 weeks depending on complexity', 'A full renovation takes 6 weeks',
      'Licensed & Certified', 'valid Portuguese DGEG licenses', 'Electricistas con licencia en Oporto', 'Installatie, reparatie en elektrische keuring',
      'An electrical inspection is mandatory before letting your flat', 'a Câmara Municipal permit is required. We handle all paperwork.',
      'une autorisation de la Câmara Municipal est requise', 'is een vergunning van de Câmara Municipal vereist.',
      'se requiere autorización de la Câmara Municipal', 'Nous gérons les démarches administratives', 'Wij regelen de administratie',
      'Nosotros gestionamos los trámites', 'the Golden Visa programme', 'Met het Golden-Visa-programma', 'el régimen de residente no habitual',
      'strong rental yields (5-8% for Airbnb)', 'Many of our handymen specialize', 'Thousands of investors already trust us',
      'Des milliers de propriétaires', 'Key Holding Service', 'We hold a spare key for you', 'Pay only after the job is done',
      'gestión de alquileres', 'Property Management', 'Entretien & Gestion de Propriété à Porto', 'Appartement Onderhoud & Vastgoedbeheer in Porto',
      'Mantenimiento y Gestión de Propiedad en Oporto',
      'Renovation takes 10-15 days', 'Erkend installateur', 'Electricistas acreditados', 'Travaux exigés par la loi',
      'exigidas por la ley', 'Een wettelijke controle', 'Fiscalité avantageuse', 'Le quartier le plus populaire', 'Un barrio muy popular',
    ]
    expect(formules.filter((formule) => interdits(formule).length === 0)).toEqual([])
    // Disponibilité, pas durée de chantier : ces tournures restent permises.
    const permises = ['7 days a week', '7 jours sur 7', '7 dagen per week', '7 dagen in de week', '7 días de la semana', '7 días a la semana']
    expect(permises.filter((formule) => interdits(formule).length > 0)).toEqual([])
  })

  it('questions de prix gardées, avec une réponse sans chiffre qui renvoie au devis gratuit', () => {
    const questionsDePrix = PAGES.flatMap((page) =>
      page.faqs
        .filter((faq) => /\b(cost|co[uû]te?|tarifs?|kost|kosten|cuesta|cuestan|cobra)\b/i.test(faq.question))
        .map((faq) => ({ page: page.canonicalPath, ...faq })),
    )
    expect(questionsDePrix.length).toBeGreaterThanOrEqual(16)
    expect(questionsDePrix.filter((faq) => !/quote|devis|offerte|presupuesto/i.test(faq.answer)).map((faq) => `${faq.page} ${faq.question}`)).toEqual([])
  })

  it('délais de réponse confirmés par le propriétaire le 13/10/2026 : gardés', () => {
    const tout = texteDe(PAGES)
    for (const delai of [
      'within 1 hour', '30-60 minutes', 'within 90 minutes', 'Average arrival time of 45 minutes', 'within 2-4 hours', 'within 24 hours',
      'sous 2-4h', 'Réponse sous 2h', 'binnen 2-4 uur', 'Antwoord binnen 2 uur', 'en 2-4 horas', 'Respuesta en 2 horas',
    ]) expect(tout, delai).toContain(delai)
  })

  it('garantie des travaux gardée : Vitfix a sa propre équipe (rappel du propriétaire le 19/12/2026)', () => {
    const tout = texteDe(PAGES)
    for (const garantie of ['Conformité Garantie', 'avec garantie sur les travaux', 'Gegarandeerde Conformiteit', 'Conformidad Garantizada', 'verificado con garantía']) {
      expect(tout, garantie).toContain(garantie)
    }
  })

  it('pages d’entretien : autant de blocs qu’avant, aux contenus vrais (visites et réparations sur demande, WhatsApp)', () => {
    const en = EN_SERVICE_PAGES.find((p) => p.slug === 'property-maintenance-porto')
    expect([en?.features.length, en?.problemsWeSolve.length, en?.faqs.length]).toEqual([6, 5, 3])
    const entretien = [en, ...INVESTISSEURS.filter((p) => p.serviceKey === 'maintenance')]
    expect(INVESTISSEURS.filter((p) => p.serviceKey === 'maintenance').map((p) => [p.slug, p.introText.split('\n\n').length, p.features.length, p.whyChooseUs.length, p.faqs.length])).toEqual([
      ['entretien-appartement-porto', 4, 6, 3, 4],
      ['appartement-onderhoud-porto', 4, 6, 3, 4],
      ['mantenimiento-apartamento-oporto', 4, 6, 3, 4],
    ])
    for (const page of entretien) {
      expect(texteDe(page), page?.slug).toMatch(/on request|sur demande|op aanvraag|bajo petición/)
      expect(texteDe(page), page?.slug).toContain('WhatsApp')
    }
  })

  it('odeur ou fuite de gaz : aucune intervention proposée, seulement la consigne des pages PT (sortir, appeler le 112)', () => {
    // « Gas Leak Response » proposait une intervention ; les pages PT disent « Fuga de gás (cheiro a gás), ligue 112
    // primeiro ». Chaque bloc (carte, problème, question) qui parle d'une odeur ou d'une fuite de gaz donne le 112.
    const GAZ = /gas (leak|smell)|gas leaks|smell of gas|fuite de gaz|odeur de gaz|gaslek|gaslucht|fuga de gas|olor a gas/i
    const blocs = PAGES.flatMap((page) => {
      const parBloc = new Map<string, string>()
      for (const [champ, texte] of textes(page)) {
        const bloc = `${page.canonicalPath} ${champ.split('.').slice(0, 2).join('.')}`
        parBloc.set(bloc, `${parBloc.get(bloc) ?? ''}\n${texte}`)
      }
      return [...parBloc].filter(([, texte]) => GAZ.test(texte))
    })
    expect(blocs.map(([bloc]) => bloc)).toEqual(['/en/emergency-plumber-porto/ features.5'])
    // Le 112 et la ligne d'urgence de la compagnie du gaz avant tout, comme les pages PT (« ligue 112 primeiro », « a
    // prioridade é ligar para o 112 e para a empresa de gás ») ; aucune intervention proposée à côté.
    expect(blocs.filter(([, texte]) => !/call 112 and your gas company/i.test(texte)).map(([bloc]) => bloc)).toEqual([])
    expect(blocs.filter(([, texte]) => /repair|detect|isolat|\b(we|our)\b/i.test(texte)).map(([bloc]) => bloc)).toEqual([])
    const { container, unmount } = render(<EnEmergencyPage />)
    expect(container.textContent).not.toMatch(GAZ)
    unmount()
  })

  it('JSON-LD propre à chaque page (hors nœud #business de la coquille) des pages anglaises, des pages investisseurs et de la page d’urgence : un Service fourni par #business, sans LocalBusiness, EmergencyService, HomeAndConstructionBusiness, FAQPage, GeoCoordinates, Offer, note, avis ni adresse inventée', async () => {
    const ecarts = (await pagesRendues()).flatMap(({ nom, noeuds, attendu }) => ecartsJsonLd(nom, noeuds, attendu))
    expect(ecarts).toEqual([])
  })
})
