/**
 * Page client partagée des fiches (app/fr/artisan/[id]/page.tsx), servie aussi par /pt/empresa/ et /pt/profissional/ :
 * le parcours de réservation (fiche et panier d'estimation, choix du motif, calendrier, formulaire, messages d'erreur)
 * était resté en grande partie en français sous /pt. Depuis #1033, le lien de réservation d'une société BTP portugaise
 * mène à /pt/empresa/ : un client portugais y lisait les deux langues mêlées (relevé du 18/12/2026).
 *
 * Chaque étape est parcourue sous la locale pt et tout le texte affiché (contenu, placeholder, title, alt) est passé au
 * crible d'une liste de mots propres au français ; sous la locale fr, les mêmes étapes gardent leurs textes d'avant.
 * La page est montée avec un client Supabase simulé (fiche et prestations d'un professionnel portugais, saisies en
 * portugais) et des réponses simulées des routes /api (créneaux, réservations, avis).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import ArtisanProfilePage from '@/app/fr/artisan/[id]/page'

type Locale = 'pt' | 'fr'

const etat = vi.hoisted(() => {
  const ficheId = 'c0a8e2f4-1b3d-4c5e-8f70-9a1b2c3d4e5f'
  const prestation = (id: string, name: string, description: string, autres: Record<string, unknown> = {}) => ({
    id, artisan_id: ficheId, name, description, price_ht: 0, price_ttc: 0, duration_minutes: 60, active: true, ...autres,
  })
  return {
    locale: 'pt' as 'pt' | 'fr',
    session: null as null | { access_token: string; user: Record<string, unknown> },
    reponseReservation: (() => new Promise(() => {})) as () => Promise<unknown>,
    reservations: [] as Record<string, unknown>[],
    envois: [] as Record<string, unknown>[],
    fiche: {
      id: ficheId,
      slug: 'construcoes-ribeiro',
      company_name: 'Construções Ribeiro',
      legal_form: 'Lda',
      siret: '509 123 456',
      company_address: 'Rua de Santa Catarina 100',
      company_postal_code: '4000-447',
      company_city: 'Porto',
      bio: 'Construção e remodelação no distrito do Porto.',
      categories: ['Construção civil'],
      rating_avg: 4.8,
      rating_count: 12,
      verified: true,
      portfolio_photos: [
        { id: 'p1', url: '/fotos/obra-1.jpg', title: 'Fachada renovada' },
        { id: 'p2', url: '/fotos/obra-2.jpg', title: 'Cozinha' },
      ],
    },
    prestations: [
      prestation('s-poda', 'Poda de árvores', 'Poda e limpeza de copas'),
      prestation('s-relva', 'Corte de relva', 'Relvados e jardins'),
      prestation('s-sebes', 'Aparar sebes', 'Sebes e arbustos'),
      prestation('s-pintura', 'Pintura interior', 'Paredes e tetos', { duration_minutes: 480, validation_auto: false }),
      prestation('s-fachada', 'Pintura de fachada', 'Pintura exterior [unit:m2|min:10|max:20]'),
      prestation('s-loica', 'Montagem de loiça sanitária', 'Por peça [unit:unite|min:40|max:60]'),
      prestation('s-canal', 'Reparação de canalização', 'Fugas e entupimentos', { price_ttc: 80 }),
      // Unités enregistrées en abréviations françaises (« heure » côté artisan, « jour » côté BTP)
      prestation('s-hora', 'Mão de obra à hora', 'Pequenas reparações [unit:heure|min:35|max:50]'),
      prestation('s-dia', 'Equipa ao dia', 'Dia de trabalho [unit:jour|min:200|max:300]'),
      prestation('s-abate', 'Abate de pinheiro', 'Corte e remoção'),
    ],
  }
})

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useParams: () => ({ slug: 'construcoes-ribeiro' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => (etat.locale === 'pt' ? '/pt/empresa/construcoes-ribeiro/' : '/fr/artisan/construcoes-ribeiro/'),
}))

vi.mock('@/lib/i18n/context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/i18n/context')>()),
  useLocale: () => etat.locale,
}))

vi.mock('@/lib/supabase', () => {
  const requete = (table: string) => {
    const chaine = {
      select: () => chaine,
      eq: () => chaine,
      in: () => chaine,
      single: async () => ({ data: etat.fiche, error: null }),
      then: (suite: (reponse: unknown) => unknown) =>
        Promise.resolve({ data: table === 'services' ? etat.prestations : [], error: null }).then(suite),
    }
    return chaine
  }
  return {
    supabase: { from: requete, auth: { getSession: async () => ({ data: { session: etat.session } }) } },
  }
})

const json = (corps: unknown) => Promise.resolve({ ok: true, json: async () => corps })
const DISPONIBILITES = [0, 1, 2, 3, 4, 5, 6].flatMap((jour) => ['rdv', 'visite'].map((slot_type) => ({
  day_of_week: jour, is_available: true, start_time: '09:00:00', end_time: '12:00:00', slot_type,
})))
let disponibilites = DISPONIBILITES

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 21, 8, 0)) // lundi 21 décembre 2026
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      etat.envois.push(JSON.parse(String(init.body)))
      return etat.reponseReservation()
    }
    if (url.startsWith('/api/availability-services')) return json({ data: { 1: ['s-poda'] } })
    if (url.startsWith('/api/availability')) return json({ data: disponibilites })
    if (url.startsWith('/api/bookings')) return json({ data: etat.reservations })
    if (url.startsWith('/api/reviews')) return json({ reviews: [] })
    if (url.startsWith('/api/favorites')) return json({ favorites: [] })
    return new Promise(() => {})
  }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  etat.session = null
  etat.reponseReservation = () => new Promise(() => {})
  etat.reservations = []
  etat.envois = []
  disponibilites = DISPONIBILITES
})

// Mots propres au français (absents du portugais) et lettres que le portugais n'emploie pas : un seul signale un texte
// resté en français.
const FRANCAIS = new RegExp(
  `(?<![\\p{L}\\d])(?:${[
    'le', 'les', 'du', 'des', 'au', 'aux', 'une?', 'et', 'est', 'vous', 'votre', 'vos', 'je', 'pour', 'avec', 'sur',
    'dans', 'ce', 'cette', 'pas', 'aucune?', 'ci-dessus', 'oui', 'non', 'retour', 'annuler', 'continuer', 'confirmer',
    'choisi\\p{L}*', 's[ée]lection\\p{L}*', 'cr[ée]neaux?', 'r[ée]servation', 'r[ée]capitulatif', 'aujourd',
    'indisponible', 'motif', 'devis', 't[ée]l[ée]phone', 'adresse', 'nom', 'informations?', 'estimations?', 'hauteur',
    'envergure', 'superficie', 'panier', 'quantit[ée]', 'facultatif', 'renseignez', 'montants?', 'rendez-vous', 'rdv',
    'artisan', 'accepte', 'messagerie', 'connect[ée]', 'calendrier', 'heure', 'dur[ée]e', 'date', 'services?', 'ttc',
    'autre', 'photos?', '[ée]lagage', 'tarif', 'selon', 'arbre', 'lin[ée]aires', 'unit[ée]', 'erreur', 'veuillez',
    'lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim', 'jour', 'semaine',
  ].join('|')})(?![\\p{L}\\d])|[èëîïûùœ]|(?<!\\p{L})(?:[dlj]|qu)['’]\\p{L}`,
  'giu',
)
const ATTRIBUTS = ['placeholder', 'title', 'alt', 'aria-label']

function attributsAffiches(): string[] {
  return Array.from(document.querySelectorAll(ATTRIBUTS.map((nom) => `[${nom}]`).join(', '))).flatMap((element) =>
    ATTRIBUTS.map((nom) => element.getAttribute(nom) ?? ''),
  )
}

/** Chaque nœud de texte à part : deux éléments voisins (« Lun », « Mar ») ne se fondent pas en un seul mot. */
function motsFrancais(): string[] {
  const textes = attributsAffiches()
  const parcours = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let noeud = parcours.nextNode(); noeud; noeud = parcours.nextNode()) textes.push(noeud.textContent ?? '')
  return textes.flatMap((texte) => Array.from(texte.matchAll(FRANCAIS), (trouve) => trouve[0]))
}

// Textes français attendus à chaque étape sous /fr : ceux d'avant la traduction, inchangés.
const ATTENDU_FR: Record<string, string[]> = {
  fiche: ['Retour', '(2 photos)', 'Ajouter au panier', 'Selon hauteur'],
  panier: ['Service sélectionné', 'Estimation 🛒', 'Prendre RDV 📅'],
  'estimation vide': ['📋 Récapitulatif de votre demande', 'Retirer', 'Quantité (m²) :', 'Renseignez la quantité pour une estimation',
    'Renseignez les quantités ci-dessus pour obtenir une estimation, ou passez directement au rendez-vous.', 'Modifier ma sélection'],
  'estimation totale': ['Votre intervention est estimée entre :', 'TTC', '* Ceci est une estimation indicative.'],
  'estimation partielle': ['Estimation partielle (sans les éléments non renseignés) :', '+ montants non estimés', 'Quantité (unité(s)) :',
    "Facultatif — si vous ne savez pas, l'artisan évaluera sur place", '✅ Oui, je prends rendez-vous'],
  'estimation unités': ['35 – 50€/heure', '200 – 300€/jour'],
  calendrier: ['Choisissez votre créneau', 'Sélectionnez une date et un horaire disponible', 'LunMarMerJeuVenSamDim', "Aujourd'hui",
    'Sélectionné', 'Indisponible', 'Sélectionnez une date', 'Choisissez un jour disponible dans le calendrier ci-dessus', 'Récapitulatif',
    'Service', '50 unité(s)', 'Date', 'Durée', 'Total TTC', 'Estimation indicative', 'Vos informations', 'Nom complet', 'Ex: Marie Dupont',
    'marie@exemple.com', 'Téléphone', '06 12 34 56 78', "Adresse d'intervention", '123 rue de la Paix, 13600 La Ciotat',
    "Note supplémentaire / Question pour l'artisan", "infos d'accès (code porte, étage, parking, etc.)",
    "L'artisan pourra vous répondre via la messagerie après la réservation",
    "J'accepte les conditions générales d'utilisation et la politique de confidentialité. *", 'Confirmer la réservation',
    'Retour au choix du motif'],
  créneaux: ['Créneaux du Mardi 22 Décembre', "Sélectionnez l'heure de début d'intervention"],
  'erreur connexion': ['Vous devez être connecté pour réserver. Veuillez vous connecter.'],
  'calendrier vide': ['Service-', 'TotalSur devis'],
  motif: ["🔧 Choisissez votre motif d'intervention", 'Sélectionnez le service souhaité pour continuer votre réservation',
    'Aucun motif sélectionné', 'Annuler', 'Continuer vers le calendrier', 'LunMarMerJeuVenSamDim', '🌳 Tarif selon hauteur & envergure'],
  poda: ["📏 Hauteur de l'arbre", 'Sélectionner', '⚠️ Sélectionnez une hauteur pour continuer', 'Motif sélectionné'],
  relva: ['📐 Connaissez-vous la superficie à traiter ?', '✅ Oui, je connais', '❌ Non / à estimer', '⚠️ Répondez pour continuer vers le calendrier'],
  'relva oui': ['💰 Estimation du prix', '80 – 180€ pour 100 m²', '* Estimation indicative. Le montant final dépendra'],
  'relva non': ["Pas de problème, l'artisan mesurera et vous confirmera le prix sur place. ✓", '· superficie à mesurer sur place'],
  sebes: ['mètres linéaires'],
  devis: ['Pintura interiorSur devis'],
  'autre vide': ['Aucun motif sélectionné', 'Décrivez votre problème ou le service souhaité...'],
  autre: ['Autre : Fuga na cozinha'],
  'calendrier autre': ['Autre intervention : Fuga na cozinha', 'TotalSur devis'],
  visite: ['Visite & devis, Ce motif nécessite une inspection sur place.', 'Aucun créneau disponible', 'Tous les créneaux sont pris ce jour'],
  'poda calendrier': ['🌳 Élagage 5 – 10 m', 'Hauteur 5 – 10 m'],
  connecté: ['Connecté — vos informations sont pré-remplies depuis votre profil',
    "Adresse de votre profil par défaut — modifiable si l'intervention est ailleurs"],
  envoi: ['Réservation en cours...'],
}

function controle(etape: string) {
  if (etat.locale === 'pt') {
    expect(motsFrancais(), etape).toEqual([])
    return
  }
  const texte = [document.body.textContent ?? '', ...attributsAffiches()].join('\n')
  for (const attendu of ATTENDU_FR[etape] ?? []) expect(texte, etape).toContain(attendu)
}

const LIBELLES = {
  pt: {
    rdv: 'Marcar 📅', ouiRdv: '✅ Sim, quero marcar', modifier: 'Alterar a minha seleção', retirer: 'Remover',
    retourMotif: 'Voltar à escolha do motivo', choisirMotif: 'Escolher o motivo', continuer: 'Continuar para o calendário',
    oui: '✅ Sim, sei', non: '❌ Não / a estimar', autre: 'Outra intervenção', confirmer: 'Confirmar a reserva',
    nom: 'Ex: Maria Silva', tel: '912 345 678', avisVide: 'Ainda sem avaliações',
  },
  fr: {
    rdv: 'Prendre RDV 📅', ouiRdv: '✅ Oui, je prends rendez-vous', modifier: 'Modifier ma sélection', retirer: 'Retirer',
    retourMotif: 'Retour au choix du motif', choisirMotif: 'Choisir le motif', continuer: 'Continuer vers le calendrier',
    oui: '✅ Oui, je connais', non: '❌ Non / à estimer', autre: 'Autre intervention', confirmer: 'Confirmer la réservation',
    nom: 'Ex: Marie Dupont', tel: '06 12 34 56 78', avisVide: "Pas encore d'avis",
  },
}

const cliquer = (texte: string) => fireEvent.click(screen.getByText(texte))
const choisirPrestation = (nom: string) => fireEvent.click(screen.getByRole('heading', { name: nom }))
const saisir = (champ: HTMLElement, valeur: string) => fireEvent.change(champ, { target: { value: valeur } })
const choisirJour = (jour: string) => fireEvent.click(screen.getByRole('button', { name: jour }))

async function ouvrirFiche(locale: Locale) {
  etat.locale = locale
  render(<ArtisanProfilePage />)
  await screen.findByRole('heading', { level: 1, name: 'Construções Ribeiro' })
  await screen.findByText(LIBELLES[locale].avisVide)
}

/** Fiche → panier (une prestation, au m² sauf autre choix) → calendrier. */
function allerAuCalendrier(locale: Locale, prestation = 'Pintura de fachada') {
  choisirPrestation(prestation)
  cliquer(LIBELLES[locale].rdv)
  cliquer(LIBELLES[locale].ouiRdv)
}

function envoyerReservation(locale: Locale, heure = '10:00') {
  choisirJour('22')
  fireEvent.click(screen.getByRole('button', { name: heure }))
  saisir(screen.getByPlaceholderText(LIBELLES[locale].nom), 'Maria Silva')
  saisir(screen.getByPlaceholderText(LIBELLES[locale].tel), '912345678')
  fireEvent.click(screen.getByRole('checkbox'))
  cliquer(LIBELLES[locale].confirmer)
}

describe.each(['pt', 'fr'] as const)('fiche publique, parcours de réservation sous la locale %s', (locale) => {
  const l = LIBELLES[locale]

  it('fiche et panier d’estimation', async () => {
    await ouvrirFiche(locale)
    controle('fiche')
    if (locale === 'pt') expect(screen.getByRole('button', { name: 'Voltar' })).toBeInTheDocument()

    choisirPrestation('Pintura de fachada')
    controle('panier')
    cliquer(l.rdv)
    controle('estimation vide')
    saisir(screen.getByPlaceholderText('ex: 50'), '50')
    controle('estimation totale')
    cliquer(l.modifier)
    choisirPrestation('Montagem de loiça sanitária')
    cliquer(l.rdv)
    controle('estimation partielle')
    cliquer(l.modifier)
    choisirPrestation('Mão de obra à hora')
    choisirPrestation('Equipa ao dia')
    cliquer(l.rdv)
    controle('estimation unités')
    if (locale === 'pt') {
      expect(document.body.textContent).toContain('35 – 50€/h')
      expect(document.body.textContent).toContain('200 – 300€/dia')
    }
  })

  it('calendrier, formulaire et compte non connecté', async () => {
    await ouvrirFiche(locale)
    choisirPrestation('Montagem de loiça sanitária')
    cliquer(l.rdv)
    saisir(screen.getByPlaceholderText('ex: 50'), '50')
    cliquer(l.ouiRdv)
    controle('calendrier')
    if (locale === 'pt') expect(document.body.textContent).toContain('SegTerQuaQuiSexSábDom')

    choisirJour('22')
    controle('créneaux')
    fireEvent.click(screen.getByRole('button', { name: '10:00' }))
    saisir(screen.getByPlaceholderText(l.nom), 'Maria Silva')
    saisir(screen.getByPlaceholderText(l.tel), '912345678')
    fireEvent.click(screen.getByRole('checkbox'))
    cliquer(l.confirmer)
    await screen.findByText(locale === 'pt'
      ? 'Tem de iniciar sessão para reservar. Por favor, inicie sessão.'
      : 'Vous devez être connecté pour réserver. Veuillez vous connecter.')
    controle('erreur connexion')
  })

  it('choix du motif : paliers, surface, longueur, sur devis, autre intervention, visite', async () => {
    await ouvrirFiche(locale)
    // Panier vidé dans l'estimation : calendrier sans prestation, puis choix du motif sans panier.
    choisirPrestation('Pintura de fachada')
    cliquer(l.rdv)
    cliquer(l.retirer)
    cliquer(l.ouiRdv)
    controle('calendrier vide')
    cliquer(l.retourMotif)
    controle('motif')

    choisirPrestation('Poda de árvores')
    controle('poda')
    choisirPrestation('Corte de relva')
    controle('relva')
    cliquer(l.oui)
    saisir(screen.getByPlaceholderText('ex: 150'), '100')
    controle('relva oui')
    if (locale === 'pt') expect(document.body.textContent).toContain('80 – 180€ para 100 m²')
    cliquer(l.non)
    controle('relva non')
    choisirPrestation('Aparar sebes')
    cliquer(l.oui)
    controle('sebes')
    if (locale === 'pt') expect(document.body.textContent).toContain('metros lineares')
    choisirPrestation('Pintura interior')
    controle('devis')
    if (locale === 'pt') expect(document.body.textContent).toContain('Pintura interiorSob orçamento')
    // Libellé déjà portugais de getSmartPrice (abate) : gardé tel quel.
    choisirPrestation('Abate de pinheiro')
    expect(document.body.textContent).toContain('Abate de pinheiroOrçamento no local')

    choisirPrestation(l.autre)
    controle('autre vide')
    saisir(screen.getByRole('textbox'), 'Fuga na cozinha')
    controle('autre')
    cliquer(l.continuer)
    controle('calendrier autre')

    cliquer(l.choisirMotif)
    choisirPrestation('Pintura interior')
    cliquer(l.continuer)
    choisirJour('22')
    controle('visite')

    cliquer(l.choisirMotif)
    choisirPrestation('Poda de árvores')
    cliquer('🌳 5 – 10 m')
    cliquer(l.continuer)
    choisirJour('28')
    controle('poda calendrier')
  })

  it('compte connecté : formulaire prérempli, envoi en cours, erreurs renvoyées par le serveur', async () => {
    etat.session = {
      access_token: 'jeton',
      user: {
        id: 'client-1', email: 'maria@exemplo.pt',
        user_metadata: { full_name: 'Maria Silva', phone: '912345678', address: 'Rua da Paz 123', postal_code: '1000-001', city: 'Lisboa' },
      },
    }
    // Un envoi par clic sur « Confirmer », chacun en attente de la réponse que le test lui donne.
    const envois: ((corps: unknown, status: number) => void)[] = []
    etat.reponseReservation = () => new Promise((resoudre) => {
      envois.push((corps, status) => resoudre({ ok: false, status, json: async () => corps }))
    })
    await ouvrirFiche(locale)
    allerAuCalendrier(locale)
    controle('connecté')

    envoyerReservation(locale)
    await screen.findByText(locale === 'pt' ? 'A efetuar a reserva...' : 'Réservation en cours...')
    controle('envoi')

    // Réponses de POST /api/bookings (textes de app/api/bookings/route.ts) et message affiché.
    const delai = 'Ce créneau ne respecte pas le délai minimum de 24h avant intervention.'
    const erreurs: [unknown, number, string][] = locale === 'pt'
      ? [
          [{ error: delai }, 400, 'Este horário não respeita a antecedência mínima de 24h exigida para esta intervenção.'],
          [{ error: 'Non authentifié' }, 401, 'Sessão expirada, por favor inicie sessão novamente.'],
          [{ error: 'Failed to create booking' }, 500, 'Erro ao efetuar a reserva. Tente novamente.'],
          [{}, 500, 'Erro ao efetuar a reserva. Tente novamente.'],
        ]
      : [
          [{ error: delai }, 400, delai],
          [{ error: 'Non authentifié' }, 401, 'Non authentifié'],
          [{ error: 'Failed to create booking' }, 500, 'Failed to create booking'],
          [{}, 500, 'Erreur lors de la réservation. Veuillez réessayer.'],
        ]
    for (const [rang, [corps, status, message]] of erreurs.entries()) {
      if (rang > 0) cliquer(l.confirmer)
      await waitFor(() => expect(envois).toHaveLength(rang + 1))
      envois[rang](corps, status)
      expect(await screen.findByText(message)).toBeInTheDocument()
      if (locale === 'pt') expect(motsFrancais()).toEqual([])
    }
  })
})

// submitBooking reconnaît le refus du délai minimum à son texte français pour l'afficher en portugais sous /pt : si la
// route le reformule, ce test le signale au lieu de laisser la fiche retomber sur le message générique.
it('la route des réservations écrit toujours « délai minimum de <n>h », que la fiche traduit sous /pt', () => {
  const route = readFileSync(join(process.cwd(), 'app', 'api', 'bookings', 'route.ts'), 'utf8')
  expect(route).toMatch(/délai minimum de \$\{\w+\}h/)
})

// Le jour choisi dans le calendrier est une date locale à 0 h. Converti par toISOString, il devenait la veille dès que
// le fuseau du navigateur est en avance sur UTC (France toute l'année, Portugal l'été) : la réservation partait à la
// veille du jour choisi, et les créneaux déjà pris se cherchaient sur la veille (relevé le 19/12/2026, présent depuis
// février 2026). Le fuseau est fixé avant l'horloge figée du beforeEach (lundi 21 décembre 2026, 8 h à Paris).
describe('fiche publique, jour de la réservation dans un fuseau en avance sur UTC (Paris)', () => {
  const fuseauInitial = process.env.TZ
  beforeAll(() => {
    process.env.TZ = 'Europe/Paris'
  })
  afterAll(() => {
    if (fuseauInitial === undefined) delete process.env.TZ
    else process.env.TZ = fuseauInitial
  })

  it('la réservation part au jour choisi, pas à la veille', async () => {
    etat.session = { access_token: 'jeton', user: { id: 'client-1', user_metadata: { full_name: 'Marie Dupont' } } }
    await ouvrirFiche('fr')
    allerAuCalendrier('fr')
    envoyerReservation('fr')
    await waitFor(() => expect(etat.envois).toHaveLength(1))
    expect(etat.envois[0]).toMatchObject({ booking_date: '2026-12-22', booking_time: '10:00' })
  })

  it('un créneau déjà pris ce jour-là est indisponible, et celui de la veille ne déborde pas sur lui', async () => {
    etat.reservations = [
      { booking_date: '2026-12-22', booking_time: '10:00:00', duration_minutes: 60, status: 'confirmed' },
      { booking_date: '2026-12-21', booking_time: '11:00:00', duration_minutes: 60, status: 'confirmed' },
    ]
    await ouvrirFiche('fr')
    allerAuCalendrier('fr')
    choisirJour('22')
    expect(screen.getByRole('button', { name: '10:00' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '11:00' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '09:00' })).toBeEnabled()
  })
})

// Une prestation est créée en validation manuelle, et le tableau de bord crée les plages « visite » fermées : tant que le
// pro n'en ouvrait aucune, tous les jours du calendrier étaient barrés (relevé le 22/12/2026, présent depuis avril 2026).
// Ses plages RDV sont alors proposées ; dès qu'il ouvre une plage « visite », c'est elle qui compte.
describe('fiche publique, prestation en validation manuelle (« Pintura interior », 8 h)', () => {
  /** Semaine du pro : RDV du lundi au vendredi, plage « visite » ouverte les seuls jours donnés (8 h y tiennent). */
  const semaine = (joursVisite: number[]) => [0, 1, 2, 3, 4, 5, 6].flatMap((jour) => [
    { day_of_week: jour, is_available: jour >= 1 && jour <= 5, start_time: '08:00:00', end_time: '17:30:00', slot_type: 'rdv' },
    { day_of_week: jour, is_available: joursVisite.includes(jour), start_time: '09:00:00', end_time: '17:30:00', slot_type: 'visite' },
  ])
  /** Pastille d'un jour sur la carte d'une prestation, à l'étape du motif. */
  const pastille = (prestation: string, jour: string) =>
    within(screen.getByRole('heading', { name: prestation }).closest<HTMLElement>('.cursor-pointer')!).getByText(jour)

  it('aucune plage « visite » ouverte : le client réserve sur les plages RDV du pro', async () => {
    disponibilites = semaine([])
    etat.session = { access_token: 'jeton', user: { id: 'client-1', user_metadata: { full_name: 'Marie Dupont' } } }
    await ouvrirFiche('fr')
    allerAuCalendrier('fr', 'Pintura interior')
    expect(document.body.textContent).toContain('Visite & devis')
    envoyerReservation('fr', '08:00')
    await waitFor(() => expect(etat.envois).toHaveLength(1))
    expect(etat.envois[0]).toMatchObject({ service_id: 's-pintura', booking_date: '2026-12-22', booking_time: '08:00' })
  })

  it('aucune plage « visite » ouverte : la carte du motif montre les jours RDV', async () => {
    disponibilites = semaine([])
    await ouvrirFiche('fr')
    allerAuCalendrier('fr', 'Pintura interior')
    cliquer(LIBELLES.fr.retourMotif)
    expect(pastille('Pintura interior', 'Mar')).toHaveClass('bg-green-100')
    expect(pastille('Pintura interior', 'Sam')).not.toHaveClass('bg-green-100')
  })

  it('une plage « visite » ouverte le samedi : jours, heures et pastilles viennent d’elle, les autres prestations gardent les RDV', async () => {
    disponibilites = semaine([6])
    await ouvrirFiche('fr')
    allerAuCalendrier('fr', 'Pintura interior')
    expect(screen.queryByRole('button', { name: '22' })).toBeNull()
    choisirJour('26')
    expect(screen.getByRole('button', { name: '09:00' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: '08:00' })).toBeNull()

    cliquer(LIBELLES.fr.retourMotif)
    expect(pastille('Pintura interior', 'Sam')).toHaveClass('bg-green-100')
    expect(pastille('Pintura interior', 'Mar')).not.toHaveClass('bg-green-100')
    expect(pastille('Reparação de canalização', 'Mar')).toHaveClass('bg-green-100')
    expect(pastille('Reparação de canalização', 'Sam')).not.toHaveClass('bg-green-100')

    choisirPrestation('Reparação de canalização')
    cliquer(LIBELLES.fr.continuer)
    expect(screen.getByRole('button', { name: '22' })).toBeEnabled()
  })
})
