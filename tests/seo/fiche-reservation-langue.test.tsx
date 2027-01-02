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
      // Sans IVA : le client lit le prix saisi. Une société, qui la facture, a ses propres tests en fin de fichier.
      legal_form: 'Empresário em Nome Individual' as string,
      language: 'pt',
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
      prestation('s-canal', 'Reparação de canalização', 'Fugas e entupimentos', { price_ttc: 80, validation_auto: true }),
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
const CATALOGUE = etat.prestations
const FICHE = etat.fiche
let disponibilites = DISPONIBILITES
let conges: { start_date: string; end_date: string }[] = []
let arriveeDesConges: Promise<void> = Promise.resolve()
const PRESTATIONS_PAR_JOUR: Record<number, string[]> = { 1: ['s-poda'] }
let prestationsParJour = PRESTATIONS_PAR_JOUR

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 21, 8, 0)) // lundi 21 décembre 2026
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    // Le navigateur peut garder dix minutes les rendez-vous et les congés : lus sans « no-store », les derniers manquent.
    const aJour = init?.cache === 'no-store'
    if (init?.method === 'POST') {
      etat.envois.push(JSON.parse(String(init.body)))
      return etat.reponseReservation()
    }
    if (url.startsWith('/api/availability-services')) return json({ data: prestationsParJour })
    if (url.startsWith('/api/availability')) return json({ data: disponibilites })
    if (url.startsWith('/api/bookings')) return json({ data: aJour ? etat.reservations : [] })
    if (url.startsWith('/api/artisan-absences')) return arriveeDesConges.then(() => json({ data: aJour ? conges : [] }))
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
  etat.prestations = CATALOGUE
  etat.fiche = FICHE
  disponibilites = DISPONIBILITES
  conges = []
  arriveeDesConges = Promise.resolve()
  prestationsParJour = PRESTATIONS_PAR_JOUR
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
  fiche: ['Retour', '(2 photos)', 'Ajouter au panier', 'Selon hauteur', '10 – 20€/m²', '40 – 60€/u', '35 – 50€/h', '200 – 300€/jour'],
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
    'marie@example.com', 'Téléphone', '06 12 34 56 78', "Adresse d'intervention", '123 rue de la Paix, 13600 La Ciotat',
    "Note supplémentaire / Question pour l'artisan", "infos d'accès (code porte, étage, parking, etc.)",
    "L'artisan pourra vous répondre via la messagerie après la réservation",
    "J'accepte les conditions générales d'utilisation et la politique de confidentialité. *", 'Confirmer la réservation',
    'Retour au choix du motif'],
  créneaux: ['Créneaux du Mardi 22 Décembre', "Sélectionnez l'heure de début d'intervention"],
  'erreur connexion': ['Vous devez être connecté pour réserver. Veuillez vous connecter.'],
  motif: ["🔧 Choisissez votre motif d'intervention", 'Sélectionnez le service souhaité pour continuer votre réservation',
    'Annuler', 'Continuer vers le calendrier', 'LunMarMerJeuVenSamDim', '🌳 Tarif selon hauteur & envergure'],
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
    // Panier vidé dans l'estimation : plus rien à réserver.
    choisirPrestation('Pintura de fachada')
    cliquer(l.rdv)
    cliquer(l.retirer)
    expect(screen.getByText(l.ouiRdv)).toBeDisabled()
    cliquer(l.modifier)
    allerAuCalendrier(locale)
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
        id: 'client-1', email: 'maria@example.com',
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

// Relevés du 22/12/2026 : le panier de la fiche restait en mémoire quand le client revenait choisir un autre motif, et la
// demande partait pour la prestation du panier, confirmée d'office même quand le motif choisi demande l'accord du pro.
// Un autre motif remplace maintenant le panier ; tant que le client n'en choisit pas d'autre, le panier part en entier.
describe('fiche publique, la demande part pour ce que le client a choisi', () => {
  const l = LIBELLES.fr
  const CANAL = 'Reparação de canalização' // validation automatique, 1 h
  const ABATE = 'Abate de pinheiro' // 1 h
  const PINTURA = 'Pintura interior' // validation manuelle, 8 h
  const FACHADA = 'Pintura de fachada' // 10 à 20 € le m²
  const RELVA = 'Corte de relva' // 0,80 à 1,80 € le m², surface demandée à l'étape du motif
  const PINTURA_SEM_PRECO = 'Pintura de teto' // ni étiquette de prix ni prix

  /** Semaine du pro : RDV du lundi au vendredi, sans plage « visite ». */
  const semaine = (start_time: string, end_time: string) => [1, 2, 3, 4, 5].map((day_of_week) => (
    { day_of_week, is_available: true, start_time, end_time, slot_type: 'rdv' }
  ))

  beforeEach(() => {
    disponibilites = semaine('08:00:00', '17:30:00')
    etat.session = { access_token: 'jeton', user: { id: 'client-1', user_metadata: { full_name: 'Marie Dupont' } } }
  })

  /** Fiche → panier de plusieurs prestations → calendrier → retour au choix du motif. */
  async function revenirAuMotif(...panier: string[]) {
    await ouvrirFiche('fr')
    panier.slice(1).forEach(choisirPrestation)
    allerAuCalendrier('fr', panier[0])
    cliquer(l.retourMotif)
  }

  async function demandeEnvoyee(heure = '08:00') {
    envoyerReservation('fr', heure)
    await waitFor(() => expect(etat.envois).toHaveLength(1))
    return etat.envois[0]
  }

  const heuresLibres = () => screen.getAllByRole('button')
    .filter((bouton) => /^\d\d:\d\d$/.test(bouton.textContent ?? '') && !bouton.hasAttribute('disabled'))
    .map((bouton) => bouton.textContent)

  it('un autre motif remplace le panier, au prix affiché pour la surface donnée', async () => {
    await revenirAuMotif(CANAL)
    choisirPrestation(RELVA)
    cliquer(l.oui)
    saisir(screen.getByPlaceholderText('ex: 150'), '100')
    cliquer(l.continuer)
    expect(document.body.textContent).toContain('Total TTC80 – 180 €')
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-relva', duration_minutes: 60, price_ht: 80, price_ttc: 180 })
    expect(demande.notes).toMatch(/^Quantité: 100 m²\. Estimation: 80–180€\. Client: /)
  })

  it.each([
    ['au camion, au nom lu au m² par le barème', 'Carregamento de entulho', 'camion|min:150|max:250', '150 – 250€/camion', 'ex: 3', 'quantité', '300 – 500€ pour 2 camion', 300],
    ['au « m² » d’une société BTP', 'Demolição de paredes', 'm²|min:25|max:40', '25 – 40€/m²', 'ex: 150', 'superficie à traiter', '50 – 80€ pour 2 m²', 50],
    ['à prix unique', 'Montagem de tomada', 'unite|min:40|max:40', '40€/u', 'ex: 3', 'quantité', '80€ pour 2 unité(s)', 80],
  ])('étape du motif, prestation %s : son prix et sa quantité sont ceux du catalogue', async (_cas, name, prix, carte, exemple, question, montant, price_ht) => {
    etat.prestations = [...CATALOGUE, { ...CATALOGUE[0], id: 's-motif', name, description: `[unit:${prix}]` }]
    await revenirAuMotif(CANAL)
    choisirPrestation(name)
    expect(screen.getAllByText(new RegExp(`${carte}$`))).toHaveLength(2) // la carte et la barre du bas
    expect(document.body.textContent).toContain(`Connaissez-vous la ${question} ?`)
    cliquer(l.continuer)
    expect(screen.queryByText(l.retourMotif)).toBeNull() // une réponse est attendue
    cliquer(l.oui)
    const champ = screen.getByPlaceholderText(exemple)
    saisir(champ, '2')
    expect(screen.getByText(montant)).toBeInTheDocument()
    const [total, quantite] = montant.split(' pour ')
    expect(champ.nextElementSibling).toHaveTextContent(quantite.replace('2 ', ''))
    expect(screen.getByText(`📐 ${quantite} → ${total}`)).toBeInTheDocument()
    cliquer(l.continuer)
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-motif', price_ht })
    expect(demande.notes).toContain(`Quantité: ${quantite}. Estimation: ${price_ht}–${demande.price_ttc}€. Client: `)
  })

  it.each([
    ['au forfait', 'forfait|min:45|max:45', '45€', 45, 45],
    ['à l’heure', 'heure|min:35|max:50', '⏱ 35 – 50€/h', 35, 50],
  ])('étape du motif, prestation %s au nom lu au m² par le barème : aucune surface demandée', async (_cas, prix, carte, price_ht, price_ttc) => {
    etat.prestations = CATALOGUE.map((p) => (p.id === 's-relva' ? { ...p, description: `[unit:${prix}]` } : p))
    await revenirAuMotif(CANAL)
    expect(within(screen.getByRole('heading', { name: RELVA }).parentElement as HTMLElement).getByText(carte)).toBeInTheDocument()
    choisirPrestation(RELVA)
    expect(screen.queryByText(l.oui)).toBeNull()
    cliquer(l.continuer)
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-relva', price_ht, price_ttc })
    expect(demande.notes).toMatch(/^Estimation: /)
  })

  it('étape du motif, prestation « Sur devis » au nom chiffré par le barème : aucun prix, sa surface part', async () => {
    etat.prestations = CATALOGUE.map((p) => (p.id === 's-relva' ? { ...p, description: '[unit:m2|min:0|max:0]' } : p))
    await revenirAuMotif(CANAL)
    choisirPrestation(RELVA)
    expect(document.body.textContent).not.toContain('1,80')
    cliquer(l.oui)
    saisir(screen.getByPlaceholderText('ex: 150'), '100')
    expect(screen.getByText('📐 100 m² → Sur devis')).toBeInTheDocument()
    cliquer(l.continuer)
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-relva', price_ht: 0, price_ttc: 0 })
    expect(demande.notes).toMatch(/^Quantité: 100 m²\. Client: /)
  })

  it('une quantité à évaluer sur place se lit à l’étape du motif, au récapitulatif et dans la note', async () => {
    await revenirAuMotif(CANAL)
    choisirPrestation('Montagem de loiça sanitária')
    cliquer(l.non)
    expect(screen.getByText('📐 40 – 60€/u · quantité à évaluer sur place')).toBeInTheDocument()
    cliquer(l.continuer)
    expect(document.body.textContent).toContain('Montagem de loiça sanitáriaÀ mesurer sur placeSur devis')
    expect((await demandeEnvoyee()).notes).toMatch(/^Quantité à mesurer sur place\. Client: /)
  })

  describe('sous /pt, la note du pro est en portugais', () => {
    const pt = LIBELLES.pt

    async function noteEnvoyee() {
      envoyerReservation('pt', '08:00')
      await waitFor(() => expect(etat.envois).toHaveLength(1))
      return etat.envois[0].notes
    }

    it('panier au montant partiel', async () => {
      await ouvrirFiche('pt')
      choisirPrestation(CANAL)
      allerAuCalendrier('pt')
      expect(await noteEnvoyee()).toMatch(/^Serviços: Reparação de canalização, Pintura de fachada\. Estimativa parcial: 80–80€\. Client: /)
    })

    it.each([
      ['surface donnée', RELVA, () => { cliquer(pt.oui); saisir(screen.getByPlaceholderText('ex: 150'), '100') }, /^Quantidade: 100 m²\. Estimativa: 80–180€\. Client: /],
      ['surface à mesurer', RELVA, () => cliquer(pt.non), /^Quantidade a medir no local\. Client: /],
      ['hauteur d’arbre', 'Poda de árvores', () => cliquer('🌳 < 5 m'), /^Altura da árvore < 5 m\. Client: /],
      ['autre intervention', pt.autre, () => saisir(screen.getByRole('textbox'), 'Fuga na cozinha'), /^Motivo: Fuga na cozinha\. Client: /],
    ])('étape du motif, %s', async (_cas, motif, repondre, note) => {
      await ouvrirFiche('pt')
      allerAuCalendrier('pt', CANAL)
      cliquer(pt.retourMotif)
      choisirPrestation(motif)
      repondre()
      cliquer(pt.continuer)
      expect(await noteEnvoyee()).toMatch(note)
    })

    // La hauteur désignait la première « Poda … » du catalogue, avec son prix, sa durée et sa validation.
    it.each([
      ['un arbre, avec sa hauteur', 'Poda de árvores de fruto', () => cliquer('🌳 < 5 m'),
        { service_id: 's-fruto', duration_minutes: 180, price_ht: 0, price_ttc: 0 }, /^Altura da árvore < 5 m\. Client: /],
      ['une haie, avec ses mètres', 'Poda de sebes', () => { cliquer(pt.oui); saisir(screen.getByPlaceholderText('ex: 150'), '40') },
        { service_id: 's-sebes', duration_minutes: 120, price_ht: 200, price_ttc: 400 }, /^Quantidade: 40 ml\. Estimativa: 200–400€\. Client: /],
    ])('plusieurs « Poda … » au catalogue : la demande part pour celle choisie, %s', async (_cas, motif, repondre, demande, note) => {
      const poda = (id: string, name: string, prix: string, duration_minutes: number) => ({ ...CATALOGUE[0], id, name, description: `[unit:${prix}]`, duration_minutes })
      etat.prestations = [
        poda('s-arvores', 'Poda de árvores', 'arbre|min:150|max:350', 60), poda('s-fruto', 'Poda de árvores de fruto', 'arbre|min:80|max:120', 180),
        poda('s-sebes', 'Poda de sebes', 'ml|min:5|max:10', 120), ...CATALOGUE.filter((p) => p.name === CANAL),
      ]
      await ouvrirFiche('pt')
      allerAuCalendrier('pt', CANAL)
      cliquer(pt.retourMotif)
      choisirPrestation(motif)
      repondre()
      cliquer(pt.continuer)
      expect(await noteEnvoyee()).toMatch(note)
      expect(etat.envois[0]).toMatchObject(demande)
    })
  })

  it.each([
    ['sans sa quantité', FACHADA],
    ['« Sur devis »', 'Telhado novo'],
    ['sans prix', PINTURA_SEM_PRECO],
    ['d’une société BTP, au « m² » sans sa surface', 'Demolição de paredes'],
    ['d’une société BTP, au sac sans leur nombre', 'Argamassa'],
  ])('une prestation %s ne compte pas dans le montant envoyé, comme au récapitulatif', async (_cas, prestation) => {
    etat.prestations = [
      ...CATALOGUE,
      { ...CATALOGUE[0], id: 's-telhado', name: 'Telhado novo', description: '[unit:forfait|min:0|max:0]' },
      { ...CATALOGUE[0], id: 's-sem-preco', name: PINTURA_SEM_PRECO },
      { ...CATALOGUE[0], id: 's-demolicao', name: 'Demolição de paredes', description: '[unit:m²|min:25|max:40]' },
      { ...CATALOGUE[0], id: 's-argamassa', name: 'Argamassa', description: '[unit:sac|min:25|max:40]' },
    ]
    await ouvrirFiche('fr')
    expect(screen.queryByText('0€')).toBeNull()
    choisirPrestation(CANAL)
    allerAuCalendrier('fr', prestation)
    expect(document.body.textContent).toContain(`${prestation}Sur devis`)
    expect(document.body.textContent).toContain('Total TTC80 €Estimation partielle')
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-canal', price_ht: 80, price_ttc: 80 })
    expect(demande.notes).toContain('. Estimation partielle: 80–80€. Client: ')
  })

  it('panier : la surface d’une prestation ne sert pas à une autre, laissée sans nombre', async () => {
    await ouvrirFiche('fr')
    choisirPrestation(FACHADA)
    choisirPrestation('Montagem de loiça sanitária')
    cliquer(l.rdv)
    saisir(screen.getAllByPlaceholderText('ex: 50')[0], '50')
    cliquer(l.ouiRdv)
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-fachada', price_ht: 500, price_ttc: 1000 })
    expect(demande.notes).toMatch(/^Services: Pintura de fachada \(50 m²\), Montagem de loiça sanitária\. Estimation partielle: 500–/)
  })

  it('la quantité d’une prestation BTP part avec son unité', async () => {
    etat.prestations = [{ ...CATALOGUE[0], id: 's-argamassa', name: 'Argamassa', description: '[unit:sac|min:25|max:40]' }]
    await ouvrirFiche('fr')
    choisirPrestation('Argamassa')
    cliquer(l.rdv)
    saisir(screen.getByPlaceholderText('ex: 50'), '10')
    cliquer(l.ouiRdv)
    expect(document.body.textContent).toContain('Argamassa10 sac250 – 400 €')
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ price_ht: 250, price_ttc: 400 })
    expect(demande.notes).toMatch(/^Services: Argamassa \(10 sac\)\. Estimation: 250–400€\. Client: /)
  })

  it('une prestation sans étiquette de prix, au m² d’après son nom, a son champ de surface dans l’estimation', async () => {
    await ouvrirFiche('fr')
    choisirPrestation(RELVA)
    cliquer(l.rdv)
    expect(document.body.textContent).toContain('Quantité (m²) :')
    saisir(screen.getByPlaceholderText('ex: 50'), '100')
    expect(screen.getByText('80 – 180€', { selector: '.text-right > span' })).toBeInTheDocument()
    cliquer(l.ouiRdv)
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-relva', price_ht: 80, price_ttc: 180 })
    expect(demande.notes).toMatch(/^Services: Corte de relva \(100 m²\)\. Estimation: 80–180€\. Client: /)
  })

  it('une quantité de 0 ne se lit pas au récapitulatif et ne part pas', async () => {
    await ouvrirFiche('fr')
    choisirPrestation(FACHADA)
    cliquer(l.rdv)
    saisir(screen.getByPlaceholderText('ex: 50'), '0')
    cliquer(l.ouiRdv)
    expect(document.body.textContent).not.toContain('0 m²')
    expect((await demandeEnvoyee()).notes).toMatch(/^Services: Pintura de fachada\. Client: /)
  })

  it('une quantité de 0 donnée au panier est redemandée à l’étape du motif', async () => {
    await ouvrirFiche('fr')
    choisirPrestation(CANAL)
    choisirPrestation(FACHADA)
    cliquer(l.rdv)
    saisir(screen.getByPlaceholderText('ex: 50'), '0')
    cliquer(l.ouiRdv)
    cliquer(l.retourMotif)
    choisirPrestation(FACHADA)
    expect(screen.queryByPlaceholderText('ex: 150')).toBeNull()
    expect(screen.getByText('⚠️ Répondez pour continuer vers le calendrier')).toBeInTheDocument()
  })

  it('une prestation retirée de l’estimation perd la quantité donnée', async () => {
    await ouvrirFiche('fr')
    choisirPrestation(CANAL)
    choisirPrestation(FACHADA)
    cliquer(l.rdv)
    saisir(screen.getByPlaceholderText('ex: 50'), '50')
    fireEvent.click(screen.getAllByText(l.retirer)[1])
    cliquer(l.ouiRdv)
    cliquer(l.retourMotif)
    choisirPrestation(FACHADA)
    expect(screen.queryByPlaceholderText('ex: 150')).toBeNull()
    cliquer(l.non)
    cliquer(l.continuer)
    expect(await demandeEnvoyee()).toMatchObject({ service_id: 's-fachada', price_ht: 0, price_ttc: 0 })
  })

  it('un motif repris au panier garde la quantité donnée là', async () => {
    await ouvrirFiche('fr')
    choisirPrestation(CANAL)
    choisirPrestation(FACHADA)
    cliquer(l.rdv)
    saisir(screen.getByPlaceholderText('ex: 50'), '50')
    cliquer(l.ouiRdv)
    cliquer(l.retourMotif)
    choisirPrestation(FACHADA)
    expect(screen.getByPlaceholderText('ex: 150')).toHaveValue(50)
    cliquer(l.continuer)
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-fachada', duration_minutes: 60, price_ht: 500, price_ttc: 1000 })
    expect(demande.notes).toMatch(/^Quantité: 50 m²\. Estimation: /)
  })

  it('un motif repris au panier part avec la surface redonnée à l’étape du motif', async () => {
    etat.prestations = CATALOGUE.map((p) => (p.id === 's-relva' ? { ...p, description: 'Relvados [unit:m2|min:1|max:2]' } : p))
    await ouvrirFiche('fr')
    choisirPrestation(CANAL)
    choisirPrestation(RELVA)
    cliquer(l.rdv)
    saisir(screen.getByPlaceholderText('ex: 50'), '50')
    cliquer(l.ouiRdv)
    cliquer(l.retourMotif)
    choisirPrestation(RELVA)
    saisir(screen.getByPlaceholderText('ex: 150'), '100')
    cliquer(l.continuer)
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-relva', price_ht: 100, price_ttc: 200 })
    expect(demande.notes).toMatch(/^Quantité: 100 m²\. /)
  })

  it.each([
    ['un second clic', () => choisirPrestation(FACHADA)],
    ['un détour par un autre motif', () => { choisirPrestation(ABATE); choisirPrestation(FACHADA) }],
  ])('la surface redonnée à l’étape du motif reste après %s', async (_geste, geste) => {
    await ouvrirFiche('fr')
    choisirPrestation(CANAL)
    choisirPrestation(FACHADA)
    cliquer(l.rdv)
    saisir(screen.getByPlaceholderText('ex: 50'), '50')
    cliquer(l.ouiRdv)
    cliquer(l.retourMotif)
    choisirPrestation(FACHADA)
    saisir(screen.getByPlaceholderText('ex: 150'), '100')
    geste()
    expect(screen.getByPlaceholderText('ex: 150')).toHaveValue(100)
    cliquer(l.continuer)
    expect(await demandeEnvoyee()).toMatchObject({ service_id: 's-fachada', price_ht: 1000, price_ttc: 2000 })
  })

  it('une surface donnée, puis « Non / à estimer » : elle ne part pas', async () => {
    await revenirAuMotif(CANAL)
    choisirPrestation(FACHADA)
    cliquer(l.oui)
    saisir(screen.getByPlaceholderText('ex: 150'), '100')
    cliquer(l.non)
    cliquer(l.continuer)
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-fachada', price_ht: 0, price_ttc: 0 })
    expect(demande.notes).toMatch(/^Quantité à mesurer sur place\. Client: /)
  })

  it.each([
    ['« Annuler »', () => { cliquer('Annuler'); cliquer(l.rdv); cliquer(l.ouiRdv) }],
    ['le retour au premier motif', () => { choisirPrestation(RELVA); cliquer(l.continuer) }],
  ])('« Non / à estimer », puis %s : le panier garde ses surfaces', async (_geste, geste) => {
    await ouvrirFiche('fr')
    choisirPrestation(RELVA)
    choisirPrestation(FACHADA)
    cliquer(l.rdv)
    screen.getAllByPlaceholderText('ex: 50').forEach((champ) => saisir(champ, '50'))
    cliquer(l.ouiRdv)
    cliquer(l.retourMotif)
    choisirPrestation(FACHADA)
    cliquer(l.non)
    geste()
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-relva', price_ht: 540, price_ttc: 1090 })
    expect(demande.notes).toMatch(/^Services: Corte de relva \(50 m²\), Pintura de fachada \(50 m²\)\. Estimation: /)
  })

  it('« Autre intervention » : ni le panier ni le palier d’un motif abandonné ne partent', async () => {
    await revenirAuMotif(CANAL)
    choisirPrestation('Poda de árvores')
    cliquer('🌳 5 – 10 m')
    choisirPrestation(l.autre)
    // Au-delà, la note de 2 000 caractères couperait le nom et le téléphone du client.
    expect(screen.getByRole('textbox')).toHaveAttribute('maxlength', '1500')
    saisir(screen.getByRole('textbox'), 'Fuite dans la cuisine')
    cliquer(l.continuer)
    const demande = await demandeEnvoyee()
    expect(demande).not.toHaveProperty('service_id')
    expect(demande.notes).toMatch(/^Motif: Fuite dans la cuisine\. Client: /)
  })

  it.each([
    ['sans rien toucher', () => {}],
    ['en recliquant la carte déjà cochée', () => choisirPrestation(FACHADA)],
  ])('retour au motif %s : le panier part en entier, avec sa surface', async (_geste, geste) => {
    await ouvrirFiche('fr')
    choisirPrestation(FACHADA)
    choisirPrestation(CANAL)
    cliquer(l.rdv)
    saisir(screen.getByPlaceholderText('ex: 50'), '50')
    cliquer(l.ouiRdv)
    cliquer(l.retourMotif)
    geste()
    cliquer(l.continuer)
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-fachada', duration_minutes: 120, price_ht: 580, price_ttc: 1080 })
    expect(demande.notes).toMatch(/^Services: Pintura de fachada \(50 m²\), Reparação de canalização\. Estimation: /)
  })

  it('la surface du panier n’est pas redemandée au retour : « Continuer » mène au calendrier', async () => {
    await revenirAuMotif(RELVA)
    expect(screen.queryByText(l.oui)).toBeNull()
    cliquer(l.continuer)
    expect(await demandeEnvoyee()).toMatchObject({ service_id: 's-relva' })
  })

  it('un autre motif puis « Annuler » : le panier est toujours là, et rien du motif abandonné ne part', async () => {
    await revenirAuMotif(CANAL, ABATE)
    choisirPrestation(l.autre)
    saisir(screen.getByRole('textbox'), 'Portail bloqué')
    cliquer('Annuler')
    expect(screen.getByText(`${ABATE} · ${CANAL}`)).toBeInTheDocument()
    cliquer(l.rdv)
    cliquer(l.ouiRdv)
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-abate', duration_minutes: 120 })
    expect(demande.notes).not.toContain('Portail')
  })

  it('panier mêlant les deux validations : la demande reste à valider par le pro', async () => {
    await ouvrirFiche('fr')
    choisirPrestation(CANAL)
    allerAuCalendrier('fr', PINTURA)
    expect(document.body.textContent).toContain('Visite & devis')
    cliquer(l.retourMotif)
    cliquer(l.continuer)
    const demande = await demandeEnvoyee()
    expect(demande).toMatchObject({ service_id: 's-pintura', duration_minutes: 480 })
    expect(demande.notes).toContain(`Services: ${CANAL}, ${PINTURA}`)
  })

  describe('carte unique de l’élagage', () => {
    const PETIT = 'Élagage petit arbre (< 5m)' // validation automatique, 1 h
    const GRAND = 'Élagage grand arbre (10-20m)' // validation manuelle, 4 h
    const elagage = (id: string, name: string, prix: number, duration_minutes: number, validation_auto: boolean) => (
      {
        ...CATALOGUE[0], id, name, description: `Taille [unit:arbre|min:${prix}|max:${2 * prix}]`,
        price_ht: prix, price_ttc: 2 * prix, duration_minutes, validation_auto,
      }
    )

    beforeEach(() => {
      const canal = CATALOGUE.filter((prestation) => prestation.name === CANAL)
      etat.prestations = [elagage('s-petit', PETIT, 150, 60, true), elagage('s-grand', GRAND, 800, 240, false), ...canal]
    })

    it('elle garde la taille d’arbre du panier, sans montant tant que le nombre d’arbres manque', async () => {
      await revenirAuMotif(GRAND)
      choisirPrestation('Élagage arbre')
      expect(screen.queryByText('🌳 5 – 10 m')).toBeNull()
      cliquer(l.continuer)
      expect(document.body.textContent).toContain('Total TTCSur devis')
      expect(await demandeEnvoyee()).toMatchObject({ service_id: 's-grand', duration_minutes: 240, price_ht: 0, price_ttc: 0 })
    })

    it('deux tailles au panier : la carte est celle qui porte la demande, et le panier reste entier', async () => {
      await revenirAuMotif(GRAND, PETIT)
      choisirPrestation(l.autre)
      choisirPrestation('Élagage arbre')
      cliquer(l.continuer)
      expect(await demandeEnvoyee()).toMatchObject({ service_id: 's-grand', duration_minutes: 300 })
    })

    it('la hauteur, attendue, désigne la prestation du catalogue, avec sa durée et sa validation', async () => {
      await revenirAuMotif(CANAL)
      choisirPrestation('Élagage arbre')
      cliquer(l.continuer)
      expect(screen.getByText('⚠️ Sélectionnez une hauteur pour continuer')).toBeInTheDocument()
      cliquer('🌳 10 – 20 m')
      expect(screen.getAllByText('🌳 10 – 20 m')).toHaveLength(2) // le bouton et la barre du bas
      cliquer(l.continuer)
      expect(document.body.textContent).toContain('Visite & devis')
      const demande = await demandeEnvoyee()
      expect(demande).toMatchObject({ service_id: 's-grand', duration_minutes: 240, price_ht: 0, price_ttc: 0 })
      expect(demande.notes).toMatch(/^Arbre hauteur 10 – 20 m\. Client: /)
    })

    it('la hauteur choisie, le calendrier est celui de sa prestation : ses jours et ses heures de visite', async () => {
      disponibilites = [...disponibilites, { day_of_week: 6, is_available: true, start_time: '13:00:00', end_time: '17:00:00', slot_type: 'visite' }]
      await revenirAuMotif(PETIT, CANAL)
      choisirPrestation('Élagage arbre')
      cliquer('🌳 10 – 20 m')
      cliquer(l.continuer)
      choisirJour('26') // un samedi, sans plage RDV
      expect(heuresLibres()).toEqual(['13:00'])
    })

    it('un « Élagage » qui vaut toutes les tailles, placé avant elle, ne prend pas la place de la bonne', async () => {
      etat.prestations.unshift(elagage('s-toutes', 'Élagage arbre', 100, 60, true))
      await revenirAuMotif(CANAL)
      choisirPrestation('Élagage arbre')
      cliquer('🌳 10 – 20 m')
      cliquer(l.continuer)
      expect(await demandeEnvoyee()).toMatchObject({ service_id: 's-grand', duration_minutes: 240 })
    })

    it.each([
      ['à l’arbre', 'Taille [unit:arbre|min:150|max:350]'],
      ['au forfait', 'Taille [unit:forfait|min:150|max:350]'],
      ['sans étiquette de prix', 'Taille'],
    ])('hauteur absente du catalogue, qui n’a qu’un petit arbre %s : la demande part à valider, sans prestation ni montant', async (_cas, description) => {
      etat.prestations = etat.prestations.filter((p) => p.id !== 's-grand').map((p) => (p.id === 's-petit' ? { ...p, description } : p))
      await revenirAuMotif(CANAL)
      choisirPrestation('Élagage arbre')
      cliquer('🌳 < 5 m')
      cliquer(l.continuer)
      expect(document.body.textContent).toContain('Élagage petit arbre (< 5m)Hauteur < 5 m')
      expect(document.body.textContent).not.toContain('Visite & devis')
      cliquer(l.retourMotif)
      cliquer('🌳 > 20 m')
      cliquer(l.continuer)
      expect(document.body.textContent).toContain('Visite & devis')
      expect(document.body.textContent).toContain('Élagage arbreHauteur > 20 mSur devis')
      const demande = await demandeEnvoyee()
      expect(demande).not.toHaveProperty('service_id')
      expect(demande).toMatchObject({ duration_minutes: 60, price_ht: 0, price_ttc: 0 })
      expect(demande.notes).toMatch(/^Motif: Élagage arbre\. Arbre hauteur > 20 m\. Client: /)
    })

    it.each([
      ['de leur prestation', PETIT, '🌳 < 5 m', 'Élagage petit arbre (< 5m)Hauteur < 5 m · 3 unité(s)450 – 900 €', /^Arbre hauteur < 5 m\. Quantité: 3 unité\(s\)\. Estimation: 450–900€\. /],
      ['d’une prestation qui les vaut toutes', 'Élagage toutes tailles', '🌳 5 – 10 m', 'Élagage toutes taillesHauteur 5 – 10 m · 3 unité(s)450 – 900 €', /^Arbre hauteur 5 – 10 m\. Quantité: 3 unité\(s\)\. Estimation: 450–900€\. /],
    ])('trois arbres au panier, puis une hauteur %s : leur nombre suit', async (_cas, name, hauteur, recapitulatif, note) => {
      etat.prestations = etat.prestations.map((p) => (p.id === 's-petit' ? { ...p, name } : p))
      await ouvrirFiche('fr')
      choisirPrestation(CANAL)
      choisirPrestation(name)
      cliquer(l.rdv)
      saisir(screen.getByPlaceholderText('ex: 3'), '3')
      cliquer(l.ouiRdv)
      cliquer(l.retourMotif)
      choisirPrestation('Élagage arbre')
      cliquer(hauteur)
      cliquer(l.continuer)
      expect(document.body.textContent).toContain(recapitulatif)
      const demande = await demandeEnvoyee()
      expect(demande).toMatchObject({ service_id: 's-petit', price_ht: 450, price_ttc: 900 })
      expect(demande.notes).toMatch(note)
    })

    it.each([
      [[PETIT, GRAND], '🌳 10 – 20 m', { service_id: 's-grand', price_ht: 1600, price_ttc: 3200 }],
      [[GRAND, PETIT], '🌳 < 5 m', { service_id: 's-petit', price_ht: 450, price_ttc: 900 }],
    ])('3 petits arbres et 2 grands au panier (%s) : « %s » part avec son nombre à elle', async (tailles, hauteur, attendue) => {
      etat.prestations = etat.prestations.map((p) => ({ ...p, validation_auto: true }))
      await ouvrirFiche('fr')
      ;[CANAL, ...tailles].forEach(choisirPrestation)
      cliquer(l.rdv)
      screen.getAllByPlaceholderText('ex: 3').forEach((champ, i) => saisir(champ, tailles[i] === PETIT ? '3' : '2'))
      cliquer(l.ouiRdv)
      cliquer(l.retourMotif)
      choisirPrestation('Élagage arbre')
      cliquer(hauteur)
      cliquer(l.continuer)
      expect(await demandeEnvoyee()).toMatchObject(attendue)
    })

    it.each(['arbre', 'u', 'pce'])('trois arbres au panier (unité « %s »), puis une hauteur absente du catalogue : leur nombre reste dans la note', async (unite) => {
      etat.prestations = etat.prestations.filter((p) => p.id !== 's-grand')
        .map((p) => (p.id === 's-petit' ? { ...p, description: `[unit:${unite}|min:150|max:300]` } : p))
      await ouvrirFiche('fr')
      choisirPrestation(CANAL)
      choisirPrestation(PETIT)
      cliquer(l.rdv)
      saisir(screen.getByRole('spinbutton'), '3')
      cliquer(l.ouiRdv)
      cliquer(l.retourMotif)
      choisirPrestation('Élagage arbre')
      cliquer('🌳 > 20 m')
      cliquer(l.continuer)
      expect(document.body.textContent).toContain('Élagage arbreHauteur > 20 m · 3 unité(s)Sur devis')
      const demande = await demandeEnvoyee()
      expect(demande).not.toHaveProperty('service_id')
      expect(demande).toMatchObject({ price_ht: 0, price_ttc: 0 })
      expect(demande.notes).toMatch(/^Motif: Élagage arbre\. Arbre hauteur > 20 m\. Quantité: 3 unité\(s\)\. Client: /)
    })

    it.each([['Élagage de haie', 'ml|min:5|max:10'], ['Élagage et débroussaillage', 'm2|min:1|max:3']])('« %s » au panier (%s), puis un arbre : ses mètres ne deviennent pas un nombre d’arbres', async (name, prix) => {
      etat.prestations.push({ ...CATALOGUE[0], id: 's-haie', name, description: `[unit:${prix}]` })
      await ouvrirFiche('fr')
      choisirPrestation(CANAL)
      choisirPrestation(name)
      cliquer(l.rdv)
      saisir(screen.getByPlaceholderText('ex: 50'), '40')
      cliquer(l.ouiRdv)
      cliquer(l.retourMotif)
      choisirPrestation('Élagage arbre')
      cliquer('🌳 < 5 m')
      cliquer(l.continuer)
      const demande = await demandeEnvoyee()
      expect(demande).toMatchObject({ service_id: 's-petit', price_ht: 0, price_ttc: 0 })
      expect(demande.notes).toMatch(/^Arbre hauteur < 5 m\. Client: /)
    })

    // « Élagage arbre », créé d'office à l'inscription, ne dit pas la taille : aucun autre écran ne la demande.
    it('arbre sans taille porté par le panier : sa hauteur peut se dire au retour au motif, et le panier part entier', async () => {
      etat.prestations.unshift(elagage('s-toutes', 'Élagage arbre', 0, 60, false))
      await ouvrirFiche('fr')
      choisirPrestation(CANAL)
      choisirPrestation('Élagage arbre')
      cliquer(l.rdv)
      saisir(screen.getByPlaceholderText('ex: 3'), '2')
      cliquer(l.ouiRdv)
      cliquer(l.retourMotif)
      expect(screen.queryByText(/Sélectionnez une hauteur pour continuer/)).toBeNull()
      cliquer('🌳 10 – 20 m')
      cliquer(l.continuer)
      expect(document.body.textContent).toContain('Reparação de canalização80 €')
      expect(document.body.textContent).toContain('Élagage arbreHauteur 10 – 20 m · 2 unité(s)Sur devis')
      const demande = await demandeEnvoyee()
      expect(demande).toMatchObject({ service_id: 's-toutes', duration_minutes: 120, price_ht: 80, price_ttc: 80 })
      expect(demande.notes).toMatch(/^Services: Reparação de canalização, Élagage arbre \(2 unité\(s\)\)\. Arbre hauteur 10 – 20 m\. Estimation partielle: /)
    })

    it('arbre sans taille porté par le panier : sa hauteur reste facultative', async () => {
      etat.prestations.unshift(elagage('s-toutes', 'Élagage arbre', 0, 60, false))
      await revenirAuMotif('Élagage arbre', CANAL)
      choisirPrestation('Élagage arbre')
      cliquer(l.continuer)
      expect((await demandeEnvoyee()).notes).toMatch(/^Services: Reparação de canalização, Élagage arbre\. Estimation partielle: /)
    })

    it('sous /pt, la taille prise au panier reste choisie au retour suivant', async () => {
      etat.prestations.reverse() // la première taille du catalogue n'est pas celle du panier
      await ouvrirFiche('pt')
      choisirPrestation(CANAL)
      choisirPrestation(PETIT)
      cliquer(LIBELLES.pt.rdv)
      cliquer(LIBELLES.pt.ouiRdv)
      cliquer(LIBELLES.pt.retourMotif)
      choisirPrestation('Poda de árvores')
      cliquer('🌳 5 – 10 m')
      cliquer(LIBELLES.pt.continuer)
      cliquer(LIBELLES.pt.retourMotif)
      // Le bouton d'une hauteur choisie n'invite plus à la sélectionner.
      expect(screen.getByRole('button', { name: '🌳 5 – 10 m' })).toBeInTheDocument()
    })
  })

  it('les heures proposées tiennent compte de toute la durée du panier', async () => {
    etat.reservations = [{ booking_date: '2026-12-22', booking_time: '11:00:00', duration_minutes: 60, status: 'confirmed' }]
    await ouvrirFiche('fr')
    choisirPrestation(CANAL)
    allerAuCalendrier('fr', ABATE)
    choisirJour('22')
    expect(heuresLibres()).toEqual(['08:00', '09:00', '12:00', '13:00', '14:00', '15:00'])
  })

  it('une réservation du matin ne ferme pas la journée d’un panier qui tient encore après elle', async () => {
    disponibilites = semaine('08:00:00', '11:00:00')
    etat.reservations = [{ booking_date: '2026-12-22', booking_time: '08:00:00', duration_minutes: 60, status: 'confirmed' }]
    await ouvrirFiche('fr')
    choisirPrestation(CANAL)
    allerAuCalendrier('fr', ABATE)
    choisirJour('22')
    expect(heuresLibres()).toEqual(['09:00'])
  })

  it('un panier plus long que la journée ouverte commence à l’ouverture, pas une prestation seule', async () => {
    disponibilites = semaine('09:00:00', '12:00:00')
    await ouvrirFiche('fr')
    allerAuCalendrier('fr', PINTURA)
    choisirJour('22')
    expect(heuresLibres()).toEqual([])
    cliquer(LIBELLES.fr.retourMotif)
    cliquer('Annuler')
    allerAuCalendrier('fr', CANAL)
    choisirJour('22')
    expect(heuresLibres()).toEqual(['09:00'])
  })

  it('un jour où l’une des prestations du panier ne se fait pas est fermé', async () => {
    prestationsParJour = { 2: ['s-canal'], 3: ['s-canal', 's-abate'] }
    await ouvrirFiche('fr')
    choisirPrestation(CANAL)
    allerAuCalendrier('fr', ABATE)
    expect(screen.getByRole('button', { name: '22' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '23' })).toBeEnabled()
  })

  it.each([
    ['fermé', 'rdv', false],
    ['ouvert aux seules visites', 'visite', true],
  ])('le seul jour commun aux prestations du panier est %s : celle qui porte la demande garde ses jours', async (_cas, slot_type, is_available) => {
    disponibilites = [...disponibilites, { day_of_week: 0, is_available, start_time: '08:00:00', end_time: '17:30:00', slot_type }]
    prestationsParJour = { 0: ['s-canal', 's-abate'], 1: ['s-canal'], 2: ['s-canal'], 3: ['s-abate'], 4: ['s-abate'], 5: ['s-abate'] }
    await ouvrirFiche('fr')
    choisirPrestation(CANAL)
    allerAuCalendrier('fr', ABATE)
    expect(screen.getByRole('button', { name: '22' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: '23' })).toBeDisabled()
  })

  it('un jour de congé du pro ne se réserve pas, les jours autour restent ouverts', async () => {
    conges = [{ start_date: '2026-12-22', end_date: '2026-12-23' }]
    await ouvrirFiche('fr')
    allerAuCalendrier('fr', CANAL)
    await waitFor(() => expect(screen.getByRole('button', { name: '22' })).toBeDisabled())
    expect(screen.getByRole('button', { name: '23' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '21' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '24' })).toBeEnabled()
  })

  it('des congés que le serveur refuse de rendre laissent une trace', async () => {
    const avertissement = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(fetch).mockImplementationOnce(() => Promise.resolve(new Response('{"error":"Too many requests"}', { status: 429 })))
    await ouvrirFiche('fr')
    expect(avertissement).toHaveBeenCalledWith('[fiche] congés illisibles :', new Error('réponse 429'))
  })

  it('un congé reçu après le choix du jour en retire les heures', async () => {
    let recevoir = () => {}
    arriveeDesConges = new Promise((suite) => { recevoir = suite })
    conges = [{ start_date: '2026-12-22', end_date: '2026-12-22' }]
    await ouvrirFiche('fr')
    allerAuCalendrier('fr', CANAL)
    choisirJour('22')
    expect(heuresLibres()).toContain('08:00')
    recevoir()
    await waitFor(() => expect(screen.getByRole('button', { name: '22' })).toBeDisabled())
    expect(heuresLibres()).toEqual([])
  })

  it('aujourd’hui, une heure déjà passée ne se réserve plus', async () => {
    disponibilites = semaine('08:30:00', '13:00:00')
    vi.setSystemTime(new Date(2026, 11, 21, 10, 45))
    await ouvrirFiche('fr')
    allerAuCalendrier('fr', CANAL)
    choisirJour('21')
    expect(heuresLibres()).toEqual(['11:30'])
    choisirJour('22')
    expect(heuresLibres()).toEqual(['08:30', '09:30', '10:30', '11:30'])
  })

  it.each([
    ['dix minutes plus tard', new Date(2026, 11, 21, 10, 5)],
    ['le lendemain, page restée ouverte', new Date(2026, 11, 22, 7, 0)],
  ])('une heure choisie puis dépassée (%s) ne se confirme plus', async (_moment, plusTard) => {
    vi.setSystemTime(new Date(2026, 11, 21, 9, 55))
    await ouvrirFiche('fr')
    allerAuCalendrier('fr', CANAL)
    choisirJour('21')
    fireEvent.click(screen.getByRole('button', { name: '10:00' }))
    saisir(screen.getByPlaceholderText(l.tel), '912345678')
    fireEvent.click(screen.getByRole('checkbox'))
    const confirmer = screen.getByRole('button', { name: l.confirmer })
    expect(confirmer).toBeEnabled()
    vi.setSystemTime(plusTard)
    // La page n'a pas bougé depuis : c'est l'envoi qui relit l'heure.
    fireEvent.click(confirmer)
    expect(document.body.textContent).toContain("Ce créneau n'est plus disponible. Choisissez une autre heure.")
    expect(document.body.textContent).toContain('Heure-')
    expect(confirmer).toBeDisabled()
    expect(etat.envois).toEqual([])
    // Une autre heure choisie, le message n'a plus lieu d'être.
    choisirJour('23')
    fireEvent.click(screen.getByRole('button', { name: '10:00' }))
    expect(document.body.textContent).not.toContain('Choisissez une autre heure.')
  })

  it.each([
    ['à prix unique : le prix de toute la quantité', '[unit:unite|min:40|max:40]', '3', '120€'],
    ['avec une quantité de 0 : rien, pas le prix d’une unité', '[unit:unite|min:40|max:40]', '0', 'Renseignez la quantité pour une estimation'],
    ['sans prix : « Sur devis »', 'Tomada simples', null, 'Sur devis'],
  ])('fenêtre d’estimation, ligne d’une prestation %s', async (_cas, description, quantite, ligne) => {
    etat.prestations = [{ ...CATALOGUE[0], id: 's-tomada', name: 'Montagem de tomada', description }]
    await ouvrirFiche('fr')
    choisirPrestation('Montagem de tomada')
    cliquer(l.rdv)
    if (quantite) saisir(screen.getByPlaceholderText('ex: 50'), quantite)
    expect(screen.getByText(ligne, { selector: '.text-right > span' })).toBeInTheDocument()
  })
})

// Décision de Frédéric du 23/12/2026 (lib/prix-client.ts) : un professionnel qui facture la TVA saisit hors taxe, et le
// client lit partout ce qu'il paiera, au taux normal du pays. La fiche écrivait « TTC » à côté du prix hors taxe.
describe.each([
  ['fr' as const, { legal_form: 'SARL', language: 'fr' }, {
    cartes: ['12 – 24€/m²', '48 – 72€/u', '96€', '42 – 60€/h'],
    ligne: '606 – 1212€', total: '606 € – 1\u202f212 €TTC', recapitulatif: 'Total TTC606 – 1\u202f212 €',
    note: /^Services: Pintura de fachada \(50\.5 m²\)\. Estimation: 606–1\u202f212€\. Client: /, price_ht: 606, price_ttc: 1212,
  }],
  ['pt' as const, { legal_form: 'Lda', language: 'pt' }, {
    cartes: ['12,30 – 24,60€/m²', '49,20 – 73,80€/u', '98,40€', '43,05 – 61,50€/h'],
    ligne: '621,15 – 1242,30€', total: '621,15 € – 1242,30 €c/ IVA', recapitulatif: 'Total c/ IVA621,15 – 1242,30 €',
    note: /^Serviços: Pintura de fachada \(50\.5 m²\)\. Estimativa: 621,15–1242,30€\. Client: /, price_ht: 621.15, price_ttc: 1242.3,
  }],
])('fiche d’une société, qui facture la TVA, sous la locale %s', (locale, forme, lu) => {
  const l = LIBELLES[locale]

  beforeEach(() => {
    etat.fiche = { ...FICHE, ...forme }
    etat.session = { access_token: 'jeton', user: { id: 'client-1', user_metadata: { full_name: 'Marie Dupont' } } }
  })

  it('le prix TVA comprise se lit de la carte au récapitulatif, et part avec la demande', async () => {
    await ouvrirFiche(locale)
    for (const prix of lu.cartes) expect(document.body.textContent).toContain(prix)
    choisirPrestation('Pintura de fachada')
    cliquer(l.rdv)
    saisir(screen.getByPlaceholderText('ex: 50'), '50.5')
    expect(screen.getByText(lu.ligne, { selector: '.text-right > span' })).toBeInTheDocument()
    expect(document.body.textContent).toContain(lu.total)
    cliquer(l.ouiRdv)
    expect(document.body.textContent).toContain(lu.recapitulatif)
    envoyerReservation(locale)
    await waitFor(() => expect(etat.envois).toHaveLength(1))
    expect(etat.envois[0]).toMatchObject({ price_ht: lu.price_ht, price_ttc: lu.price_ttc })
    expect(etat.envois[0].notes).toMatch(lu.note)
  })

  it('à l’étape du motif aussi ; le barème tiré du nom, qui n’est pas un prix saisi, reste tel quel', async () => {
    await ouvrirFiche(locale)
    allerAuCalendrier(locale)
    cliquer(l.retourMotif)
    for (const prix of [...lu.cartes, '0,80 – 1,80€/m²']) expect(document.body.textContent).toContain(prix)
  })
})
