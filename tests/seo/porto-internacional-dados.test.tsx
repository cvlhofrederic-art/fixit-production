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
// - Dans les textes anglais, ni devis, ni factures, ni rapports remis en anglais : aucun générateur de documents ne
//   produit d'anglais (les documents BTP suivent la fiche de la société, en portugais ou en français :
//   lib/btp/langue-documents.ts). Reste la communication en anglais : l'équipe parle portugais, français, anglais et
//   espagnol (propriétaire, 19/12/2026). En français, néerlandais et espagnol, LANGUE_DES_DOCUMENTS de
//   tests/seo/porto-bloc-urgence-langue.test.tsx (PR #1066) vise, dans les données des pages investisseurs, un document
//   de sa liste suivi, à quarante caractères au plus et sans . : ; ni « communic » ou « comunic » entre les deux, de
//   « en » ou « in het » puis français, Engels, español ou inglés (« devis … en français », « rapports fournis en
//   français », « offertes in het Portugees en Engels »). Il ne vise ni le document qualifié par sa langue, ni la
//   facturation, ni « documents », ni les singuliers offerte, factuur, presupuesto et informe, mais n'exempte pas les
//   explications (« Nous vous expliquons le devis en français » est visé).
// - JSON-LD : un `Service` fourni par l'entité unique #business (components/common/CoquilleRacine.tsx), comme les pages PT
//   (lib/seo/pt-schemas.ts) ; plus de LocalBusiness à une adresse et des coordonnées inventées au centre de Porto, ni
//   FAQPage, ni Offer.
// Les motifs portent sur chaque champ des données, sur le texte rendu des trois gabarits (textes écrits en dur compris) et
// sur les métadonnées de la page d'urgence ; une contre-épreuve vérifie qu'ils attrapent les formules retirées par l'audit
// et celles relevées en relecture.
// Gardés : les délais de réponse, confirmés par le propriétaire le 13/10/2026 ; la garantie des travaux (« Conformité
// Garantie », « avec garantie sur les travaux ») et « nous faisons » là où l'équipe fait le travail (« We handle
// everything » sans les permis, réparations faites par Vitfix plutôt que coordonnées), Vitfix ayant sa propre équipe
// (rappel du propriétaire le 19/12/2026) ; autant de blocs sur les pages d'entretien. Avis et clientèle affirmée du texte
// rendu : tests/seo/pt-sinais-confianca.test.tsx.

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
// Documents promis en anglais, en quatre formes nommées :
// - un document qualifié d'anglais : « English invoices », « English-language » ou « English language », « bilingual »,
//   « translated », « English or Portuguese invoices », « an English version of your quote » ;
// - un document « in English », avec ou sans adverbe (also, always, all, only, both, fully, entirely : « quotes always
//   in English », « invoices in both Portuguese and English », « invoices in Portuguese and in English », « quotes in
//   plain English », « Written quote, in English »), sauf expliqué : précédé, à six mots au plus séparés chacun par
//   une seule espace (« document and » ou « document or » compte pour un ; un mot n'a que des lettres sans accent, des
//   chiffres, « _ », des traits d'union et des apostrophes droites : une virgule, un deux-points, une parenthèse, un
//   tiret cadratin ou demi-cadratin, une apostrophe courbe ou une lettre accentuée rompent donc l'explication), d'un
//   mot d'explication (explain, explanation, discuss, review, answer, question, walk, talk ou take you through, help
//   you understand, ask ou talk about, avec ou sans « us » ou « to us », suivis d'un déterminant, go, goes, going ou
//   went over ou through), sans « and », « or », « then », « but », « with » ni « to » entre les deux, hors « to you »
//   et « and » ou « or » entre deux documents, le second précédé ou non d'un déterminant, lui-même suivi au plus d'un
//   mot (« We explain your quote and the detailed invoice in English » reste ; « We explain and provide invoices in
//   English », « We explain your quote and send invoices in English », « We explain the job with clear quotes in
//   English » et « Ask about receiving your quote in English » sont visés) ; suivi, avec ou sans virgule ou
//   deux-points, d'une copule (is, are, come, comes, ou will ou can, avec ou sans also ou always, puis be ou come :
//   « your invoice will be in English », « quotes will always be in English », « All documents, from the first quote
//   to the final invoice, are in English »), le document est visé même après un mot d'explication (« We explain your
//   quote and the final invoice is in English ») ;
// - un document remis en anglais : le document puis, à quarante caractères au plus, sans « and », « & » ni . ? ! , ; :
//   entre les deux (un tiret ou une parenthèse n'arrête pas la fenêtre), un participe de remise (provided, issued,
//   delivered, written, drafted, translated, sent, prepared, supplied, available, emailed), précédé ou non d'un mot et
//   de « and » ou « & », puis, facultatifs, « to you » ou « for you » et only, entirely ou fully, puis « in », « into »
//   ou « to », puis, facultatifs, « both », « Portuguese and » ou « Portuguese or » et « plain », et « English », sauf
//   suivi, après un tiret ou une espace, de « speaking » ou « speaker » (« reports provided in English », « sent to you
//   in English », « Invoices are available in Portuguese and English », « Quotes prepared and sent in English »,
//   « Quotes prepared & sent in English », « Every invoice written in plain English speaks for itself » ; « Detailed
//   quotes provided to English-speaking homeowners » et « Quotes sent to English speakers on request » restent) ; ou
//   un mot commençant par « translat » (translate, translation…), suivi ou non de « of », puis le document, précédé
//   d'un déterminant et d'un mot, l'un et l'autre facultatifs, puis, à trente caractères au plus, « in », « into » ou
//   « to English » (« We translate your Portuguese invoice into English », « Translation of your invoice into
//   English »). « Support provided in English », « Free quote and support provided in English » et « Free quote &
//   support provided in English » restent. « Report » suivi d'un déterminant, de it, issue(s), problem(s), on, via ou
//   to est un verbe, pas un rapport ; « reports » est toujours un rapport, nom pluriel comme verbe (« inspection
//   reports all in English », « English reports every visit », et aussi « Your tenant reports the leak via WhatsApp to
//   get updates sent in English » : écrire « Your tenant can report… ») ;
// - la facturation en anglais : « invoicing », « billing » ou « quoting » puis « in English » dans la même phrase, sans
//   mot commençant par « explain » entre les deux (« billing questions » et « Transparent billing, explained in English »
//   restent ; « no unexplained charges » n'arrête pas la fenêtre), et « in English » suivi d'une facture, d'un reçu, de
//   la facturation ou de la documentation dans la même phrase : nommer la facture dans une autre phrase.
// Des tournures sont visées sans promettre de document, entre autres : « in Portuguese, English », lu comme une liste
// de langues (« Invoices in Portuguese, English support on WhatsApp » : mettre un point après « Portuguese ») ; « ask
// about » ou « talk about » suivis d'un mot hors des déterminants, et « talk to someone about » (« Can I ask about my
// quote in English? » : écrire « your quote » ; « Can I talk to someone about my invoice in English? » : écrire « Can
// you explain my invoice in English? ») ; une explication coupée par une ponctuation (« We explain, line by line,
// your quote in English » : écrire « We explain your quote in English, line by line ») ; un document nommé sans en
// être le sujet, juste avant la copule, ou avant le participe, à quarante caractères au plus et sans « and », « & »
// ni . ? ! , ; : entre les deux (« Support, from the first quote to the final invoice, is in English », « Updates on
// your quote will come in English », « Help with your invoice from our team is available in English ») : nommer le
// document dans une autre phrase (« Help is available in English. Ask us about your invoice. ») ; une question qui
// nomme le document et la langue (« Is my quote in English? ») : écrire « Which language are invoices in? » et
// nommer le document dans la réponse.
// Ne sont pas vus, entre autres : une parenthèse ou un tiret entre le document et la copule (« Quotes (and invoices)
// are in English »), une copule qui ne suit pas le document (« The invoice you receive will be in English »), un
// « and » ou un « & » entre le document et le participe, ailleurs que juste devant lui après un seul mot (« Quotes for
// repairs & renovations provided in English », prix de « Free quote and support provided in English » ; « Your quote
// is checked and sent in English » est vu), un adverbe autre que only, entirely ou fully entre le participe et « in »
// (« Quotes and invoices provided all in English »), « translate » et deux mots avant le document (« We can translate
// the official Portuguese invoice into English »).
// Les fenêtres s'arrêtent à la ponctuation forte et à la fin d'un bloc du texte rendu.
const DETERMINANT = String.raw`(?:the|a|an|your|our|any|all|every|each)`
const DOCUMENT = String.raw`(?:invoic(?:e|es)|quot(?:e|es|ation|ations)|estimates?|receipts?|documents?|documentation|reports|report(?! (?:${DETERMINANT}|it|issues?|problems?|on|via|to)\b)|translations?|certificates?|bills?|contracts?)`
const EXPLICATION = String.raw`(?:explain\w*|explanation\w*|discuss\w*|review\w*|answer\w*|question\w*|(?:walk|talk|take)\w* you through|help\w* you understand|(?:ask|talk)\w* (?:to )?(?:us )?about(?= ${DETERMINANT}\b)|(?:go(?:es|ing)?|went) (?:over|through))`
const INTERDITS: Array<[string, RegExp]> = [
  ['montant', /€|\d\s*(eur|euros?)\b|\d\s*%|m²|\b(per|par|por) (hour|heure|uur|hora|month|mois|maand|mes)\b|\/(mois|maand|mes|month)\b/i],
  ['durée de chantier chiffrée', /\b\d+\s*(weeks?|semaines?|weken|semanas?|months?|mois|maanden|meses)\b|\b\d+\s*(-\s*\d+\s*)?(days?|jours?|dagen|d[ií]as)\b(?!\s+(?:a|per|de la|a la|in de)\s+(?:week|semaine|semana)\b|\s+sur\s+7\b)/i],
  ['certification ou licence', /certifi|licen[cs]|agréé|DGEG|gecertific|certificad|certificac|energiecertific|(?<!goed)keuring|erkend|acreditad|homologad/i],
  ['obligation légale', /obligatoire|\bverplichte?\b|obligatori[oa]s?\b|mandatory|compulsory|law requires|required by law|legally required|\b(is|are|be) required\b|\brequise?s?\b|\bvereist\b(?!\s+(een|de|het|uw)\b)|\bse requieren?\b|requeridas por la legislaci[óo]n|exig[ée]e?s? par la loi|exigid[oa]s? por (la )?ley|wettelijk/i],
  ['permis ou démarches promis', /\bpermits?\b|\bpermis\b|vergunning|paperwork|démarches administratives|regelen de administratie|\btrámites\b/i],
  ['Golden Visa ou NHR', /golden[- ]?visa|\bNHR\b|non[- ]habitual|non habituel|residente (n[ãa]o|no) habitual|niet[- ]gewoon/i],
  ['marché affirmé', /retour sur investissement|terugverdientijd|amortizaci[óo]n|rental yields?|rendements? locatifs?|huurrendement|rentabilidad|excellent returns|most attractive|tourism demand|demande touristique|toerisme|demanda tur[íi]stica|destinos favoritos|fiscalit[ée]|fiscalidad/i],
  ['réseau ou popularité affirmés', /many of our|most of our|popular with|populairste|thousands|hundreds of|des milliers|milliers d.investisseurs|duizenden|honderden|miles de|cientos de|\bpopulaires?\b|\bpopular\b/i],
  ['offre ou engagement non documentés', /key holding|spare key|\bkeys\b|\bclés\b(?! en main)|sleutelbeheer|reservesleutel|\bsleutels?\b|\bllaves\b|maintenance coordinator|recurring maintenance|regular (?:upkeep|maintenance)|rental management|gestion locative|verhuurbeheer|gesti[óo]n de alquiler|property management|gestion (de )?propri[ée]t[ée]|vastgoedbeheer|gesti[óo]n de (la )?propiedad|\bpay (only )?after\b|\bpackages?\b|\bformul(e|es|a|as)\b|f[óo]rmulas?\b|monthly or quarterly|mensuelles ou trimestrielles|maandelijkse of driemaandelijkse|mensuales o trimestrales|rapport annuel|jaarlijks rapport|informe anual/i],
  ['documents promis en anglais (« English invoices »)', new RegExp(String.raw`\b(?:English(?:[- ]language)?(?: (?:and|or) Portuguese)?|bilingual|translated) ${DOCUMENT}\b|\bEnglish (?:version|copy) of (?:[\w'-]+ ){0,2}${DOCUMENT}\b`, 'i')],
  ['documents promis en anglais (« invoices in English »)', new RegExp(String.raw`(?:(?<!\b${EXPLICATION} (?:(?!(?:and|or|then|but|with|to(?! you\b))\b)[\w'-]+ |${DOCUMENT} (?:and|or) (?=(?:${DETERMINANT} (?:[\w'-]+ )?)?${DOCUMENT}\b)){0,6})\b${DOCUMENT}[,:]? |\b${DOCUMENT}[,:]? (?:is|are|(?:will|can)(?: (?:also|always))? (?:be|come)|comes?) )(?:(?:also|always|all|only|both|fully|entirely) )?in (?:both )?(?:Portuguese(?:,| and| or) (?:in )?)?(?:plain )?English\b`, 'i')],
  ['documents promis en anglais (« provided in English »)', new RegExp(String.raw`\b${DOCUMENT}\b(?:(?! (?:and|&) )[^.?!\n,;:]){0,40}\b(?:\w+ (?:and|&) )?(?:provided|issued|delivered|written|drafted|translated|sent|prepared|supplied|available|emailed) (?:(?:to|for) you )?(?:(?:only|entirely|fully) )?(?:in|into|to) (?:both )?(?:Portuguese (?:and|or) )?(?:plain )?English\b(?![- ]speak(?:ing|er))|\btranslat\w* (?:of )?(?:${DETERMINANT} )?(?:[\w'-]+ )?${DOCUMENT}\b[^.?!\n,;:]{0,30}\b(?:in|into|to) English\b`, 'i')],
  ['documents promis en anglais (facturation)', /\b(?:invoicing|billing|quoting)\b(?! (?:questions?|queries|enquiries)\b)(?:(?!\bexplain)[^.?!\n]){0,60}\bin English\b|\bin English\b[^.?!\n]{0,80}\b(?:invoic(?:e|es|ing)|billing|receipts?|documentation)\b/i],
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

/** Bloc de texte : un lien qui y est placé fait partie de la phrase. */
const BLOC_DE_TEXTE = 'p, li, h1, h2, h3, h4, h5, h6, dt, dd, summary, td, th'

/** Texte rendu, avec un saut de ligne à la fin de chaque bloc, script et lien hors d'un bloc de texte : textContent colle
 * sinon un titre à son paragraphe (« Detailed InvoicesEvery job… »), deux puces ou deux cartes voisines (« Learn more
 * →Emergency Plumber ») ou le JSON-LD au fil d'Ariane, et un motif lirait de l'un à l'autre. Le texte en ligne (span,
 * strong, lien dans une phrase) reste d'un tenant. Lu sur une copie : noeudsJsonLd lit l'original. */
function texteRendu(container: HTMLElement): string {
  const copie = container.cloneNode(true) as HTMLElement
  copie.querySelectorAll(`${BLOC_DE_TEXTE}, div, section, nav, header, footer, a, button, script`).forEach((bloc) => {
    if (bloc.tagName !== 'A' || !bloc.parentElement?.closest(BLOC_DE_TEXTE)) bloc.append('\n')
  })
  return copie.textContent ?? ''
}

/** Les 22 pages rendues une à une : texte (textes écrits en dur du gabarit et JSON-LD compris), nœuds JSON-LD et attendus du Service. */
async function pagesRendues(): Promise<PageRendue[]> {
  const rendues: PageRendue[] = []
  const lire = (nom: string, { container, unmount }: { container: HTMLElement; unmount: () => void }, attendu: Attendu) => {
    rendues.push({ nom, texte: texteRendu(container), noeuds: noeudsJsonLd(container), attendu })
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
  it('aucun champ texte des pages anglaises et des pages investisseurs FR, NL et ES : ni montant, ni durée de chantier, ni certification, licence, keuring ou obligation légale, ni permis ou démarches promis, ni Golden Visa ou NHR, ni marché, réseau, gestion de propriété ou autre offre non documentés, ni documents promis en anglais', () => {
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
      'Preventing expensive damage with regular upkeep', 'Regular maintenance visits', 'gestión de alquileres', 'Property Management', 'Entretien & Gestion de Propriété à Porto', 'Appartement Onderhoud & Vastgoedbeheer in Porto',
      'Mantenimiento y Gestión de Propiedad en Oporto',
      'Renovation takes 10-15 days', 'Erkend installateur', 'Electricistas acreditados', 'Travaux exigés par la loi',
      'exigidas por la ley', 'Een wettelijke controle', 'Fiscalité avantageuse', 'Le quartier le plus populaire', 'Un barrio muy popular',
    ]
    expect(formules.filter((formule) => interdits(formule).length === 0)).toEqual([])
    // Documents promis en anglais : les douze textes retirés des pages plombier, rénovation et électricien, la carte de
    // l'électricien d'avant l'audit (« …certificates provided in English. »), puis d'autres tournures de la même promesse.
    // Avec la liste des explications, elles éprouvent chaque alternative (|), chaque élément facultatif (? ou {0,N}) et
    // chaque condition (lookahead, lookbehind) des motifs, tels qu'écrits : en retirer un fait échouer l'une des deux
    // listes ; un fragment partagé (DETERMINANT, DOCUMENT) l'est dans l'un au moins de ses usages.
    const documentsEnAnglais = [
      'Every step in English — from booking to quote to job completion and invoicing.', 'Clear quotes in English with no hidden costs.',
      'English Invoices', 'Receive professional invoices and receipts in English for your records.', 'Need English documentation for landlord or insurance',
      'Every step in English: quotes, progress reports, invoices and final handover documentation.',
      'Booking, quoting, work and invoicing all conducted in English.', 'English Documentation', 'Quotes, invoices and inspection reports provided in English.',
      'Need English documentation for insurance claim', 'Can I get my documents in English?',
      'Your quote, any inspection report and your invoice can be provided in English for your records and understanding.',
      'Quotes, invoices and certificates provided in English.',
      'English-language invoices for your records', 'Bilingual invoices (Portuguese and English)', 'Your invoice translated into English',
      'All documents are in English', 'Your invoice will be in English', 'Quotes and invoices sent in English', 'Itemised quotation in English',
      'Written estimate in English', 'Documents prepared in English', 'we can provide an English translation alongside the official document',
      'Booking, quoting, work and billing all conducted in English.', 'Quotes and invoices available in English on request.',
      'Your invoice can be in English.', 'Quotes and receipts are also in English.', 'Invoices in Portuguese and English.',
      'English or Portuguese invoices.', 'Invoice translated to English', 'We explain and provide invoices in English.',
      'English language invoices.', 'An English version of your quote and invoice on request.', 'Translated invoices on request.',
      'Quotes can also be in English.', 'Your invoice comes in English.', 'Quotes are always in English.',
      'Quote, invoice and report: all in English.', 'Written quote, in English.', 'Quotes and invoices in both Portuguese and English.',
      'Quotes in Portuguese, English or French.', 'Your bill in English.', 'Contract in English.',
      'We explain the job then send quotes in English.', 'We explain the job with clear quotes in English.',
      'We explain how to get invoices in English.', 'We explain or send invoices in English.',
      'Invoices issued entirely in English.', 'Receipts delivered in English.', 'Estimate drafted in English.', 'Documents supplied in English.',
      'Your quote will be sent to you in English.', 'Invoices provided to you in English.', 'Quotes written in plain English.',
      'Quotes for every job available in English.', 'We translate your quote into English.',
      'We can translate your invoice into English for your insurer.', 'Every step in English, with full documentation.',
      'Everything in English, including billing.', 'Booking and quoting in English.',
      'We translate a quote into English.', 'We translate an invoice into English.', 'We translate all invoices into English.',
      'We translate each quote into English.', 'Quotations in English.', 'Written estimates in English.', 'Translations in English on request.',
      'Your bills in English.', 'Contracts in English.', 'English and Portuguese invoices.', 'An English copy of your invoice.',
      'We explain the job but send quotes in English.', 'We explain your quote and send invoices in English.', 'Your quote is in English.',
      'Invoices are only in English.', 'Quotes in Portuguese or English.', 'Quotes in plain English.', 'Quotes written for you in English.',
      'Quotes provided only in English.', 'Invoices written fully in English.', 'We can translate your quote for the insurer in English.',
      'We translate your invoice to English.', 'Invoicing in English.', 'Billing in English.', 'Everything in English, including the invoice.',
      'Everything in English, invoices included.', 'Everything in English, receipts included.',
      'Quotes, invoices and inspection reports all in English.', 'English reports every visit.', 'Reports all written in English.',
      'Ask about receiving your quote in English.', 'We translate your Portuguese invoice into English.',
      'Invoices in Portuguese and in English.', 'Quotes prepared and sent in English.',
      'Transparent billing with no unexplained charges, all in English.',
      'We explain your quote and the final invoice is in English.', 'Quotes prepared & sent in English.',
      'All documents, from the first quote to the final invoice, are in English.', 'Quotes are fully in English.',
      'Your quote will always be in English.', 'Your invoice will come in both Portuguese and English.',
      'Your quote and invoice are both in English.', 'Your invoice is entirely in English.',
      'Invoices emailed to you in English.', 'Invoices are available in Portuguese and English.',
      'Quotes provided in Portuguese or English.', 'Invoices available in both Portuguese and English.',
      'Translation of your invoice into English on request.', 'Quotes: are always in English.',
      'Every invoice written in plain English speaks for itself.',
    ]
    expect(documentsEnAnglais.filter((formule) => !interdits(formule).some((nom) => nom.startsWith('documents promis en anglais')))).toEqual([])
    // Disponibilité, pas durée de chantier : ces tournures restent permises.
    const permises = ['7 days a week', '7 jours sur 7', '7 dagen per week', '7 dagen in de week', '7 días de la semana', '7 días a la semana']
    expect(permises.filter((formule) => interdits(formule).length > 0)).toEqual([])
    // Explication ou communication en anglais, sans document remis en anglais : ces tournures restent permises.
    const explications = [
      'Prices explained in English before work begins.', 'Every job ends with a detailed invoice for the work carried out.',
      'Your quote, the work done and any inspection findings explained to you in English.',
      'From booking to follow-up, our team communicates with you in English.',
      'No. Our team speaks English and handles your request in English, from booking to completion.',
      'We explain your quote in English.', 'Get help in English, day or night.', 'Receive booking updates in English on WhatsApp.',
      'Support provided in English.', 'Updates sent in English on WhatsApp.', 'We walk you through your quote in English.',
      'Our team will explain every line of your quote in English.', 'An explanation of your quote in English.',
      'Every step in English — from booking to job completion.',
      'Every step in English with our team, from the first visit to the final handover.',
      'We go over your quote in English.', 'We talk you through your invoice in English.', 'We went over your quote in English.',
      'We discuss your quote in English before any work starts.', 'We review your quote in English with you.',
      'Questions about your quote in English? Message us on WhatsApp.', 'We answer questions about your invoice in English.',
      'We explain your quote and invoice in English.', 'Our team explains the quote and the invoice in English.',
      'We explain to you the quote in English.', "We'll explain every single line of your quote in English.",
      'We explain your follow-up quote in English.', 'Billing questions answered in English.',
      'Report the issue on WhatsApp and get updates sent in English.', 'Report issues via WhatsApp to get updates sent in English.',
      'Free quote and support provided in English.', 'Request a quote on WhatsApp and get answers provided in English.',
      'Get a free quote from an English-speaking electrician.',
      'We explain your quote and our invoice in English.', 'We explain your quote and any invoice in English.',
      'We explain the quote and every invoice in English.', 'We explain your quote or invoice in English.',
      'Report the leak via WhatsApp to get updates sent in English.', 'Report it on WhatsApp to get updates sent in English.',
      'Report problems via WhatsApp to get updates sent in English.', 'Report on WhatsApp to get updates sent in English.',
      'Report via WhatsApp to get updates sent in English.', 'Report to us via WhatsApp to get updates sent in English.',
      "We'll take you through your quote in English.", 'We help you understand your quote in English.', 'Ask us about your quote in English.',
      'Talk to us about your invoice in English.', 'Our team goes over your invoice in English.', 'We are going over your quote in English.',
      'We go through your quote in English.', 'We answer every concern about your quote in English.', 'Billing queries answered in English.',
      'Billing enquiries answered in English.', 'Transparent billing, explained in English.',
      'Report all issues via WhatsApp to get updates sent in English.', 'Report a leak via WhatsApp to get updates sent in English.',
      'Report an issue on WhatsApp to get updates sent in English.', 'Report each leak via WhatsApp to get updates sent in English.',
      'Report any leak via WhatsApp to get updates sent in English.', 'Report every leak via WhatsApp to get updates sent in English.',
      'Report your issue via WhatsApp to get updates sent in English.',
      'We explain your quote and the detailed invoice in English.', 'Free quote & support provided in English.',
      'Detailed quotes provided to English-speaking homeowners across Porto.',
      'Quotes sent to English speakers on request.',
    ]
    expect(explications.filter((formule) => interdits(formule).length > 0)).toEqual([])
    // Texte rendu : un lien placé dans une phrase en fait partie, des liens de carte voisins restent séparés.
    const { container, unmount } = render(
      <div><p>Ask for your <a href="#devis">quotes</a> in English.</p><a href="#devis">Learn more →</a><a href="#devis">Electrician</a></div>,
    )
    expect(texteRendu(container)).toContain('Ask for your quotes in English.\nLearn more →\nElectrician')
    unmount()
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

  it('« nous faisons », pas « nous coordonnons » : réparations et chantiers que #1045 présentait comme coordonnés ou organisés par Vitfix, lus à leur place (Vitfix a sa propre équipe, rappel du propriétaire le 19/12/2026)', () => {
    const champsDe = (chemin: string) => new Map(textes(PAGES.find((page) => page.canonicalPath === chemin)))
    /** Le champ `nom` voisin du premier champ dont le chemin et le texte correspondent (titre → description, question → réponse). */
    const voisin = (chemin: string, champ: RegExp, texte: RegExp, nom: string) => {
      const champs = champsDe(chemin)
      const trouve = [...champs].find(([c, t]) => champ.test(c) && texte.test(t))
      return trouve ? (champs.get(trouve[0].replace(/[^.]+$/, nom)) ?? '') : ''
    }
    const carte = (chemin: string) =>
      voisin(chemin, /^features\.\d+\.title$/, /^(Turnkey Project( Management)?|Clé en Main|Llave en Mano)$/, 'description')
    const faq = (chemin: string, question: RegExp) => voisin(chemin, /^faqs\.\d+\.question$/, question, 'answer')
    const airbnb = (chemin: string) => faq(chemin, /Airbnb/)
    const champ = (chemin: string, nom: string) => champsDe(chemin).get(nom) ?? ''
    const [fr, nl, es] = ['/fr/entretien-appartement-porto/', '/nl/appartement-onderhoud-porto/', '/es/mantenimiento-apartamento-oporto/']
    // [où, texte lu, ce qu'il doit dire] : dix-sept textes de #1045 ; seize disent que l'équipe fait le travail, le
    // sous-titre ne parle plus de coordination.
    const lus: Array<[string, string, string]> = [
      ['/en/apartment-renovation-porto/ carte clé en main', carte('/en/apartment-renovation-porto/'), 'We handle everything:'],
      ['/fr/travaux-appartement-porto/ carte clé en main', carte('/fr/travaux-appartement-porto/'), 'On gère tout :'],
      ['/nl/appartement-renovatie-porto/ carte clé en main', carte('/nl/appartement-renovatie-porto/'), 'Wij regelen alles:'],
      ['/es/reformas-apartamento-oporto/ carte clé en main', carte('/es/reformas-apartamento-oporto/'), 'Lo gestionamos todo:'],
      ['/en/handyman-porto/ FAQ Airbnb', airbnb('/en/handyman-porto/'), 'Our handymen can handle quick repairs between guest stays'],
      ['/en/property-maintenance-porto/ FAQ Airbnb', airbnb('/en/property-maintenance-porto/'), 'We handle quick repairs between guest stays'],
      ['/en/property-maintenance-porto/ sous-titre', champ('/en/property-maintenance-porto/', 'heroSubtitle'), 'emergency repairs and WhatsApp updates'],
      ['/en/property-maintenance-porto/ FAQ « How does… work? »', faq('/en/property-maintenance-porto/', /^How does/), 'carry out the repair once you approve it'],
      [`${fr} FAQ Airbnb`, airbnb(fr), 'avec des photos, nous intervenons.'],
      [`${fr} introduction`, champ(fr, 'introText'), 'nous effectuons des visites de contrôle et les petites réparations courantes'],
      [`${fr} introduction`, champ(fr, 'introText'), 'sur place et nous intervenons, puis vous recevez'],
      [`${nl} FAQ Airbnb`, airbnb(nl), 'en wij voeren het werk uit.'],
      [`${nl} introduction`, champ(nl, 'introText'), 'voeren wij controlebezoeken en kleine reparaties uit'],
      [`${nl} introduction`, champ(nl, 'introText'), 'ter plaatse en voeren de reparatie uit, waarna u'],
      [`${es} FAQ Airbnb`, airbnb(es), 'y realizamos el trabajo.'],
      [`${es} introduction`, champ(es, 'introText'), 'realizamos visitas de revisión y pequeñas reparaciones habituales'],
      [`${es} introduction`, champ(es, 'introText'), 'realizamos la reparación y usted recibe'],
    ]
    // Les tournures de #1045, dans ces mêmes champs ; la coordination des corps de métier et celle de l'accès restent. Les
    // « coordonner » et « mettre en relation » d'avant #1045 (carte « Remote Management », FAQ plombier « Nous coordonnons
    // l'intervention directement avec votre locataire », « Nous coordonnons vos chantiers de A à Z »…) ne sont pas lus :
    // à la décision du propriétaire.
    const ORGANISATEUR =
      /\bcoordinate the (?:project|repair)\b|\brepair coordination\b|\bcan be arranged on request\b|\bnous coordonnons (?:tout le chantier|la réparation|l'intervention)|\bnous organisons des visites\b|\bwij coördineren (?:het hele project|de reparatie|de interventie)\b|\borganiseren wij\b|\bcoordinamos (?:toda la obra|la reparación|la intervención)|\borganizamos visitas\b/i
    // Un seul toEqual : sur des données fautives, chaque écart apparaît à la fois.
    expect({
      manquants: lus.filter(([, texte, attendu]) => !texte.includes(attendu)).map(([ou, , attendu]) => `${ou} : ${attendu}`),
      organisateur: [...new Set(lus.filter(([, texte]) => ORGANISATEUR.test(texte)).map(([ou]) => ou))],
    }).toEqual({ manquants: [], organisateur: [] })
  })

  it('« RC Pro », abréviation française : précédée de son nom en clair sur les pages anglaises, néerlandaises et espagnoles', () => {
    const EN_CLAIR = /(?:professional liability insurance|beroepsaansprakelijkheidsverzekering|responsabilidad civil profesional) \(RC Pro\)/g
    const seules = PAGES.filter((page) => !page.canonicalPath.startsWith('/fr/')).flatMap((page) =>
      textes(page)
        .filter(([, texte]) => texte.replace(EN_CLAIR, '').includes('RC Pro'))
        .map(([champ]) => `${page.canonicalPath} ${champ}`),
    )
    expect(seules).toEqual([])
  })

  it('pages néerlandaises : aucun rapport annoncé en anglais', () => {
    const RAPPORT_EN_ANGLAIS =
      /(?:rapport(?:en)?|verslag(?:en)?|gerapporteerd)\b[^.\n]*\bin het Engels\b|\bin het Engels gerapporteerd\b|\bEngels(?:e|talige) (?:foto)?(?:rapport|verslag)/i
    for (const formule of ['fotorapporten via WhatsApp, in het Engels', 'Alles wordt in het Engels gerapporteerd', 'een kort verslag in het Engels', 'Engelstalige fotorapporten']) {
      expect(formule).toMatch(RAPPORT_EN_ANGLAIS)
    }
    const trouves = NL_INVESTOR_PAGES.flatMap((page) =>
      textes(page)
        .filter(([, texte]) => RAPPORT_EN_ANGLAIS.test(texte))
        .map(([champ]) => `${page.canonicalPath} ${champ}`),
    )
    expect(trouves).toEqual([])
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
