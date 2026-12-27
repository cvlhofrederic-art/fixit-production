/**
 * Écran Bourse d'opportunités du design final d'une société BTP (components/dashboard/final/bolsa), monté avec ses vrais
 * hooks : seul le réseau est simulé. Les calculs ont leurs propres tests (marches-annonces) ; ici, ce que l'écran demande,
 * montre et envoie, dans les deux langues, selon les droits et quand une lecture échoue.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr', succes: vi.fn(), erreur: vi.fn() }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, error: etat.erreur } }))
vi.mock('@/lib/realtime-reconnect', () => ({ subscribeWithReconnect: () => {} }))
vi.mock('@/lib/supabase', () => {
  const canal = { on: () => canal }
  return { supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton' } } }) }, channel: () => canal, removeChannel: () => {} } }
})

import BolsaFinal from '@/components/dashboard/final/bolsa/BolsaFinal'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

type Props = Parameters<typeof BolsaFinal>[0]
type Ligne = Record<string, unknown>
interface Appel { methode: string; adresse: string; corps?: Ligne }

const FICHE = 'fiche-1'
const PREFERENCES = '/api/artisan-marches-prefs'
const fiche = (plus: Ligne = {}) => ({ id: FICHE, user_id: 'compte-1', company_name: 'Société Exemple', country: 'FR', language: 'fr', categories: [], ...plus }) as unknown as Props['artisan']

const annonce = (id: string, title: string, plus: Ligne = {}): Ligne => ({
  id, title, description: `Description de ${title}`, category: 'pintura', publisher_name: 'Cliente A', publisher_type: 'particulier', location_city: 'Ville A',
  budget_max: 1000, deadline: '2030-05-20', created_at: '2030-05-01T09:00:00', status: 'open', ...plus,
})
const publique = (id: string, title: string, plus: Ligne = {}) => annonce(id, title, { source: 'boamp', url_source: 'https://exemple.test/avis', publisher_name: 'Commune A', ...plus })
const candidature = (id: string, status: string, title: string, plus: Ligne = {}, marche: Ligne = {}): Ligne => ({
  id, marche_id: `m-${id}`, status, price: 500, timeline: '2 semaines', created_at: '2030-05-02T09:00:00', updated_at: '2030-05-05T09:00:00',
  marche: { title, publisher_name: 'Cliente B', publisher_type: 'particulier', location_city: 'Ville B', status: 'open', ...marche }, ...plus,
})

let appels: Appel[]
/** Réponse de chaque route : « MÉTHODE début d'adresse ». Le premier qui convient l'emporte. */
let reponses: [route: string, corps: unknown, statut?: number][]
const preferences = { marches_opt_in: true, marches_categories: ['pintura', 'telhados'], marches_work_mode: 'forfait', marches_tarif_journalier: 200, marches_tarif_horaire: null, marches_description: 'Présentation de la société' }
const repondre = (route: string, corps: unknown, statut = 200) => { reponses.unshift([route, corps, statut]) }

const ouvrir = async (plus: Partial<Props> = {}) => {
  const vue = render(<BolsaFinal {...{ artisan: fiche(), droits: toutOuvrir, rubrique: 'Rubrique', aller: vi.fn(), ...plus }} />)
  await waitFor(() => expect(screen.queryByText(/^(Chargement|A carregar)…$/)).toBeNull())
  return vue
}
const appuyer = (nom: string | RegExp, dans: HTMLElement = document.body) => act(async () => { fireEvent.click(within(dans).getByRole('button', { name: nom })) })
const onglet = (nom: string) => act(async () => { fireEvent.click(screen.getByRole('tab', { name: nom })) })
const carte = (titre: string) => screen.getByRole('heading', { level: 3, name: titre }).closest('article')!
const champ = (nom: string | RegExp) => screen.getByLabelText<HTMLInputElement>(nom)
const ecrire = (nom: string | RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })
const envoyes = (methode = 'POST') => appels.filter((appel) => appel.methode === methode)
const titresDesCartes = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
const envoyerLaFenetre = () => act(async () => { fireEvent.submit(screen.getByRole('dialog').closest('form')!) })
/** « 12e » dans un champ de nombre : le navigateur le montre, mais rend une valeur vide. */
const malTape = (nombre: HTMLInputElement) => { Object.defineProperty(nombre, 'validity', { value: { badInput: true } }) }

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2030, 4, 10, 10, 0) })
  localStorage.clear()
  // La recherche automatique a eu lieu ce matin, sauf dans les essais qui la regardent.
  localStorage.setItem(`fixit_scan_last_${FICHE}`, String(new Date(2030, 4, 10, 6, 0).getTime()))
  Object.assign(etat, { locale: 'fr' })
  appels = []
  reponses = [
    ['GET /api/marches?my_bids', { candidatures: [
      candidature('c1', 'pending', 'Façade nord'), candidature('c2', 'rejected', 'Muret'), candidature('c3', 'accepted', 'Peinture du hall', { publisher_evaluated: true }, { status: 'awarded' }),
    ] }],
    ['GET /api/marches/m-c3/evaluation', { evaluations: [{ evaluator_type: 'publisher', note_globale: 4, commentaire: 'Bon travail' }] }],
    ['GET /api/marches/m-c1/messages', { messages: [
      { id: 'a', sender_type: 'publisher', content: 'Bonjour', created_at: '2030-05-09T09:40:00' }, { id: 'b', sender_type: 'artisan', content: 'Merci', created_at: '2030-05-10T08:15:00' },
    ] }],
    ['GET /api/marches?', { marches: [
      publique('p1', 'École primaire', { deadline: '2030-05-12', created_at: '2030-05-09T09:00:00', budget_max: 9000 }),
      annonce('a1', 'Séjour', { require_decennale: true, require_rge: true }),
      annonce('a2', 'Entrepôt', { source_type: 'btp_sous_traitance', btp_company_name: 'Société B', deadline: '2030-05-10', category: 'telhados' }),
      annonce('a3', 'Vieille annonce', { deadline: '2030-05-08' }),
      annonce('m-c1', 'Façade nord'),
    ] }],
    [`GET ${PREFERENCES}`, preferences],
    ['POST ', {}],
  ]
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    const methode = options?.method ?? 'GET'
    const adresse = String(url)
    appels.push({ methode, adresse, corps: options?.body ? JSON.parse(String(options.body)) : undefined })
    const [, corps, statut] = reponses.find(([route]) => `${methode} ${adresse}`.startsWith(route)) ?? ['', {}, 404]
    if (corps instanceof Error) throw corps
    return Response.json(await corps, { status: statut ?? 200 })
  }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('ce que l’écran demande', () => {
  it('les annonces du pays de la société, ses candidatures et ses préférences, sans choix de liste dans l’adresse', async () => {
    await ouvrir()
    const lectures = appels.map(({ methode, adresse }) => `${methode} ${adresse}`)
    expect(lectures.sort((a, b) => a.localeCompare(b))).toEqual([
      `GET ${PREFERENCES}`, `GET /api/marches?my_bids=true&artisan_id=${FICHE}&per_page=500`,
      'GET /api/marches?pays=FR&status=open&metiers=pintura%2Ctelhados&per_page=500',
    ])
  })

  it('les annonces attendent les spécialités : jamais une liste vide avant la bonne', async () => {
    let arriver = (_reponse: unknown): void => {}
    repondre('GET /api/marches?pays', new Promise((resolve) => { arriver = resolve }))
    repondre('GET /api/marches?pays=FR&status=open&metiers=canalizacao', { marches: [] })
    render(<BolsaFinal {...{ artisan: fiche({ categories: ['canalizacao'] }), droits: toutOuvrir, rubrique: 'Rubrique', aller: vi.fn() }} />)
    await waitFor(() => expect(appels.some(({ adresse }) => adresse.includes('metiers=pintura'))).toBe(true))
    await act(async () => {})
    expect([screen.queryByText(/disponible/), screen.queryByText(/dans vos spécialités/)]).toEqual([null, null])
    await act(async () => { arriver({ marches: [annonce('a1', 'Séjour')] }) })
    expect(await screen.findByText('1 opportunité disponible')).toBeInTheDocument()
  })

  it('le pays est celui de la fiche, pas celui de la langue', async () => {
    etat.locale = 'pt'
    await ouvrir({ artisan: fiche({ country: 'FR' }) })
    expect(appels.filter(({ adresse }) => adresse.includes('status=open')).every(({ adresse }) => adresse.includes('pays=FR'))).toBe(true)
  })

  it('filtrer la liste ne redemande rien', async () => {
    await ouvrir()
    const avant = appels.length
    ecrire('Catégorie', 'telhados')
    ecrire('Type', 'prives')
    expect([titresDesCartes(), appels.length - avant]).toEqual([['Entrepôt'], 0])
  })

  it('une catégorie retirée des spécialités ne filtre plus', async () => {
    await ouvrir()
    ecrire('Catégorie', 'telhados')
    await onglet('Paramètres')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Toitures' }))
    await appuyer('Enregistrer les préférences')
    await onglet("Appels d'offres")
    expect([champ('Catégorie').value, titresDesCartes().includes('Séjour')]).toEqual(['', true])
  })

  it('sans ville, une société française qui lit en portugais ne cherche pas à Porto', async () => {
    etat.locale = 'pt'
    await ouvrir()
    await appuyer('Pesquisar concursos')
    expect(envoyes()[0].corps).toMatchObject({ country: 'FR', location: 'Marseille' })
  })

  it('la recherche part seule quand la dernière date de plus d’un jour', async () => {
    localStorage.setItem(`fixit_scan_last_${FICHE}`, String(new Date(2030, 4, 9, 9, 0).getTime()))
    await ouvrir()
    await waitFor(() => expect(envoyes()).toHaveLength(1))
    expect(envoyes()[0]).toMatchObject({ adresse: '/api/marches/scan', corps: { country: 'FR', metiers: ['pintura', 'telhados'] } })
  })
})

describe('les annonces', () => {
  it('indicateurs : neuves, candidatures en cours, plus gros budget ouvert, délais de trois jours au plus', async () => {
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual([
      'Nouvelles 1 publiées il y a 2 jours ou moins', 'Candidatures 3 1 en cours', 'Budget max. 9 000 € parmi les opportunités disponibles', 'Délai urgent 2 se terminent dans 3 jours ou moins',
    ])
  })

  it('infobulles : le délai le plus proche d’abord, la date de publication, chaque candidature à la couleur de son statut', async () => {
    const { container } = await ouvrir()
    poserLesMiniGraphiques()
    const [neuves, envoyees, , urgentes] = [...container.querySelectorAll('.kpi')].map(bulles)
    expect(neuves.slice(0, 3)).toEqual([['c-n', 'Entrepôt · 01/05'], ['c-y', 'École primaire · 09/05'], ['c-n', 'Séjour · 01/05']])
    expect(envoyees).toEqual([['c-b', 'Façade nord · Envoyée'], ['c-r', 'Muret · Refusée'], ['c-g', 'Peinture du hall · Acceptée']])
    expect(urgentes.slice(0, 3)).toEqual([['c-a', "Entrepôt · aujourd'hui"], ['c-a', 'École primaire · 2 jours'], ['c-n', 'Séjour · 10 jours']])
  })

  it('le sous-titre compte les annonces encore ouvertes', async () => {
    await ouvrir()
    expect(screen.getByText('4 opportunités disponibles')).toBeInTheDocument()
  })

  it('les plus récentes d’abord, l’expirée en dernier', async () => {
    await ouvrir()
    expect(titresDesCartes()).toEqual(['École primaire', 'Séjour', 'Entrepôt', 'Façade nord', 'Vieille annonce'])
  })

  it('une annonce publique ouvre le site d’où elle vient et n’a jamais « Candidater »', async () => {
    await ouvrir()
    const lien = within(carte('École primaire')).getByRole('link', { name: 'Candidater sur le site source' })
    expect([lien.getAttribute('href'), lien.getAttribute('target'), within(carte('École primaire')).queryByRole('button')]).toEqual(['https://exemple.test/avis', '_blank', null])
  })

  it.each([
    ['un contrat déjà signé', { source: 'base-gov-pt' }, 'Contrat déjà signé', 'Voir'],
    ['une annonce expirée', { deadline: '2030-05-01' }, 'Expiré', 'Candidater sur le site source'],
  ])('%s se consulte et ne compte pas parmi les disponibles', async (_cas, plus, etiquette, bouton) => {
    repondre('GET /api/marches?pays', { marches: [publique('p1', 'École primaire', plus)] })
    await ouvrir()
    const vue = carte('École primaire')
    expect(within(vue).getByText(etiquette)).toBeInTheDocument()
    expect(within(vue).getByText(bouton)).toBeInTheDocument()
    expect(screen.getByText('0 opportunité disponible')).toBeInTheDocument()
  })

  it('une annonce publique sans adresse le dit, sans bouton mort', async () => {
    repondre('GET /api/marches?pays', { marches: [publique('p1', 'École primaire', { url_source: 'javascript:alert(1)' })] })
    await ouvrir()
    expect(within(carte('École primaire')).getByText("Adresse de l'annonce non donnée par la source")).toBeInTheDocument()
    expect(within(carte('École primaire')).queryByRole('link')).toBeNull()
  })

  it.each([
    ['expirée', { deadline: '2030-05-01' }], ['complète', { candidatures_count: 3, max_candidatures: 3 }],
  ])('annonce %s : « Candidater » est grisé', async (_cas, plus) => {
    repondre('GET /api/marches?pays', { marches: [annonce('a1', 'Séjour', plus)] })
    await ouvrir()
    expect(within(carte('Séjour')).getByRole('button', { name: 'Candidater' })).toBeDisabled()
  })

  it('déjà candidat : « Messages » à la place de « Candidater »', async () => {
    await ouvrir()
    expect([...carte('Façade nord').querySelectorAll('.bo-a > *')].map((e) => propre(e.textContent))).toEqual(['Messages', 'Offre envoyée'])
  })

  it('une sous-traitance où l’on a déjà répondu garde sa conversation', async () => {
    repondre('GET /api/marches?my_bids', { candidatures: [candidature('c1', 'pending', 'Entrepôt', { marche_id: 'a2' })] })
    await ouvrir()
    expect(within(carte('Entrepôt')).getAllByRole('button').map((bouton) => bouton.textContent)).toEqual(['Messages'])
  })

  it('un marché public terminé : son lien se dit fermé', async () => {
    repondre('GET /api/marches?pays', { marches: [publique('p2', 'Avis clos', { deadline: '2030-05-08' })] })
    await ouvrir()
    expect(within(carte('Avis clos')).getByRole('link')).toHaveAttribute('aria-disabled', 'true')
  })

  it('les exigences et l’urgence se lisent sur la carte', async () => {
    await ouvrir()
    expect([...carte('Séjour').querySelectorAll('.rc-req')].map((e) => propre(e.textContent))).toEqual(['Assurance décennale exigée', 'Exigé : RGE'])
    expect(within(carte('Entrepôt')).getByText("Se termine aujourd'hui")).toBeInTheDocument()
    expect(within(carte('École primaire')).getByText('Urgent · 2 jours')).toBeInTheDocument()
  })

  it('un seul jour restant se voit en rouge ; un délai plus long, en orange', async () => {
    repondre('GET /api/marches?pays', { marches: [annonce('a1', 'Demain', { deadline: '2030-05-11' }), annonce('a2', 'Après-demain', { deadline: '2030-05-12' })] })
    await ouvrir()
    expect([carte('Demain'), carte('Après-demain')].map((e) => e.querySelector('.st')?.classList.contains('bad'))).toEqual([true, false])
  })

  it('une annonce complète le dit, sauf à qui a déjà répondu', async () => {
    const complete = { candidatures_count: 3, max_candidatures: 3 }
    repondre('GET /api/marches?pays', { marches: [annonce('a1', 'Séjour', complete), annonce('m-c1', 'Façade nord', complete)] })
    await ouvrir()
    expect([carte('Séjour'), carte('Façade nord')].map((e) => within(e).queryByText('Complet') !== null)).toEqual([true, false])
  })

  it('un contrat déjà signé n’a plus de délai', async () => {
    repondre('GET /api/marches?pays', { marches: [publique('p1', 'Contrat', { source: 'base_gov' })] })
    await ouvrir()
    expect(propre(carte('Contrat').querySelectorAll('.bo-f span')[1].textContent)).toBe('Délai—')
  })

  it('un client qui ne donne que le bas de sa fourchette : le montant ne passe pas pour un maximum', async () => {
    repondre('GET /api/marches?pays', { marches: [annonce('a1', 'Séjour', { budget_min: 4000, budget_max: null })] })
    await ouvrir()
    expect(propre(carte('Séjour').querySelector('.bo-f span')?.textContent)).toBe('Budget min.4 000 €')
  })

  it('la dernière recherche se dit avec son heure', async () => {
    const { container } = await ouvrir()
    expect(propre(container.querySelector('.bo-auto')?.textContent)).toBe("Recherche automatique à l'ouverture de l'écran, au plus une fois par 24 h · dernière : aujourd'hui à 06:00Liste filtrée selon vos spécialités (2).")
  })

  it('une recherche ajoute ses marchés aux publics, dit d’où ils viennent et combien', async () => {
    repondre('POST /api/marches/scan', {
      marches: [{ title: 'Gymnase', buyer: 'Commune B', sourceUrl: 'https://exemple.test/2', deadline: '2030-06-01', aiSummary: 'Grand chantier' }, { title: 'École  primaire', buyer: 'commune a' }],
      meta: { totalScanned: 40, totalFiltered: 2, sources: { boamp: 1, ted: 1 }, scannedAt: '2030-05-10T09:30:00' },
    })
    await ouvrir()
    await appuyer("Rechercher des appels d'offres")
    expect(titresDesCartes().slice(0, 2)).toEqual(['École primaire', 'Gymnase'])
    expect(screen.getByText('Trouvés sur les portails officiels des marchés publics · BOAMP 1 · TED 1 · 40 analysés · 2 pertinents.')).toBeInTheDocument()
    expect(etat.succes).toHaveBeenCalledWith("2 appels d'offres publics trouvés sur les 30 derniers jours")
  })

  it('une recherche refusée se dit dans la langue de l’écran', async () => {
    etat.locale = 'pt'
    repondre('POST /api/marches/scan', { error: 'Too many requests. Please wait before retrying.' }, 429)
    await ouvrir()
    await appuyer('Pesquisar concursos')
    expect(screen.getByRole('alert')).toHaveTextContent('Demasiados pedidos. Tente novamente dentro de alguns minutos.')
    expect(etat.succes).not.toHaveBeenCalled()
  })

  it('sans annonce : une phrase dans chaque liste', async () => {
    repondre('GET /api/marches?pays', { marches: [] })
    await ouvrir()
    expect(screen.getByText("Aucun appel d'offres public dans vos spécialités.")).toBeInTheDocument()
    expect(screen.getByText('Aucune annonce dans vos spécialités.')).toBeInTheDocument()
  })

  it('une ligne abîmée s’affiche quand même', async () => {
    repondre('GET /api/marches?pays', { marches: [null, { id: 'x' }] })
    await ouvrir()
    expect(titresDesCartes()).toEqual(['—'])
  })
})

describe('la fiche d’une annonce', () => {
  it.each([[4000, 'Budget : 4 000 € – 5 000 €'], [5000, undefined]])('fourchette à partir de %s € : dite seulement si elle en est une', async (budget_min, attendu) => {
    repondre('GET /api/marches?pays', { marches: [annonce('a1', 'Séjour', { budget_min, budget_max: 5000 })] })
    await ouvrir()
    fireEvent.click(screen.getByRole('heading', { level: 3, name: 'Séjour' }))
    const phrase = [...screen.getByRole('dialog').querySelectorAll('p.cap')].map((e) => propre(e.textContent)).find((texte) => texte?.startsWith('Budget'))
    expect(phrase).toBe(attendu)
  })

  const photos = ['https://exemple.test/1.jpg', 'https://exemple.test/2.jpg']
  const complete = () => annonce('a1', 'Séjour', { description: `${'Long texte. '.repeat(30)}Fin.`, budget_min: 400, preferred_work_mode: 'journee', urgency: 'urgent', candidatures_count: 2, max_candidatures: 4, photos })
  const ouvrirLaFiche = async () => {
    repondre('GET /api/marches?pays', { marches: [complete()] })
    await ouvrir()
    fireEvent.click(carte('Séjour'))
    return screen.getByRole('dialog', { name: 'Séjour' })
  }

  it('montre ce que la carte abrège : texte entier, fourchette du budget, mode de travail, places', async () => {
    const vue = await ouvrirLaFiche()
    expect(carte('Séjour').querySelector('.bo-d')?.textContent).toMatch(/…$/)
    expect(vue.querySelector('.bo-d')?.textContent).toMatch(/Fin\.$/)
    expect([...vue.querySelectorAll('p.cap')].map((e) => propre(e.textContent))).toEqual(['Budget : 400 € – 1 000 € · Mode de travail : à la journée (tarif journalier)', 'Candidatures reçues : 2/4'])
    expect(vue.querySelector<HTMLElement>('.meter i')?.style.width).toBe('50%')
    expect(within(vue).getByText('Demande urgente')).toBeInTheDocument()
  })

  it('ses photos s’ouvrent en grand, se suivent, et le focus revient à la vignette', async () => {
    const vue = await ouvrirLaFiche()
    await appuyer('Photo 2', vue)
    expect(within(vue).getByRole('status')).toHaveTextContent('Photo 2/2')
    await appuyer('Suivante', vue)
    expect(within(vue).getByRole('status')).toHaveTextContent('Photo 1/2')
    await appuyer("Retour à l'annonce", vue)
    expect(within(vue).getByRole('button', { name: 'Photo 1' })).toHaveFocus()
  })

  it('« Candidater » y ouvre la fenêtre de l’offre', async () => {
    await appuyer('Candidater', await ouvrirLaFiche())
    expect(screen.getByRole('dialog', { name: 'Candidater · Séjour' })).toBeInTheDocument()
  })
})

describe('candidater', () => {
  const remplir = () => {
    ecrire(/^Prix/, '1250.5')
    ecrire('Délai estimé', ' 3 semaines ')
    ecrire('Garantie (optionnel)', ' ')
    ecrire('Matériaux inclus', 'non')
  }
  const ouvrirLOffre = async () => {
    await ouvrir()
    await appuyer('Candidater', carte('Séjour'))
  }

  it('envoie l’offre une fois, relit les candidatures et le dit', async () => {
    await ouvrirLOffre()
    remplir()
    const lues = appels.length
    await envoyerLaFenetre()
    expect(envoyes()).toEqual([{ methode: 'POST', adresse: '/api/marches/a1/candidature', corps: {
      artisan_id: FICHE, price: 1250.5, timeline: '3 semaines', description: 'Présentation de la société', materials_included: false, guarantee: null,
    } }])
    expect(appels.slice(lues + 1).map(({ adresse }) => adresse)).toEqual([`/api/marches?my_bids=true&artisan_id=${FICHE}&per_page=500`])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(etat.succes).toHaveBeenCalledWith('Offre envoyée à Cliente A. La conversation est disponible dans Candidatures.')
  })

  it('deux envois coup sur coup : une seule offre', async () => {
    await ouvrirLOffre()
    remplir()
    const formulaire = screen.getByRole('dialog').closest('form')!
    await act(async () => {
      fireEvent.submit(formulaire)
      fireEvent.submit(formulaire)
    })
    expect(envoyes()).toHaveLength(1)
  })

  it.each([
    ['sans prix', /^Prix/, '', 'Indiquez le prix.'], ['prix trop haut', /^Prix/, '2000000', 'Le prix doit être entre 1 € et 1 000 000 €.'],
    ['sans délai', 'Délai estimé', ' ', 'Indiquez le délai estimé.'], ['sans description', /^Description/, ' ', "Décrivez l'offre."],
    ['description trop courte', /^Description/, 'Oui', "Décrivez l'offre en quelques mots de plus."],
  ])('%s : dit quoi corriger et n’envoie rien', async (_cas, nom, valeur, message) => {
    await ouvrirLOffre()
    remplir()
    ecrire(nom, valeur)
    await envoyerLaFenetre()
    expect(propre(screen.getByRole('alert').textContent)).toBe(message)
    expect([champ(nom).getAttribute('aria-invalid'), envoyes()]).toEqual(['true', []])
  })

  it('un prix mal tapé n’est pas lu comme vide', async () => {
    await ouvrirLOffre()
    remplir()
    malTape(champ(/^Prix/))
    await envoyerLaFenetre()
    expect(envoyes()).toEqual([])
  })

  it('refusée par le serveur : la raison dans la langue de l’écran, la saisie gardée même après fermeture', async () => {
    etat.locale = 'pt'
    repondre('POST /api/marches/a1/candidature', { error: 'Assurance décennale requise' }, 403)
    await ouvrir()
    await appuyer('Candidatar-me', carte('Séjour'))
    ecrire(/^Preço/, '900')
    ecrire('Prazo estimado', '1 mês')
    await envoyerLaFenetre()
    expect(screen.getByRole('alert')).toHaveTextContent('Este anúncio exige um seguro decenal: adicione-o ao seu perfil.')
    await appuyer('Fechar')
    await appuyer('Candidatar-me', carte('Séjour'))
    expect([champ(/^Preço/).value, champ('Prazo estimado').value]).toEqual(['900', '1 mês'])
  })
})

describe('les candidatures', () => {
  it('le tableau dit le statut de chacune', async () => {
    await ouvrir()
    await onglet('Candidatures')
    expect(lignesDuTableau()).toEqual([
      ['Façade nord2 semaines', 'Cliente B', 'Client', '500 €', '02/05/2030', 'Envoyée', 'Messages'], ['Muret2 semaines', 'Cliente B', 'Client', '500 €', '02/05/2030', 'Refusée', 'Messages'],
      ['Peinture du hall2 semaines', 'Cliente B', 'Client', '500 €', '02/05/2030', 'Acceptée', 'Messages'],
    ])
  })

  it.each([
    ['fr', 'Candidatures', ['2 semaines · matériaux inclus', 'matériaux inclus', '—']],
    ['pt', 'Candidaturas', ['2 semaines · com materiais', 'com materiais', '—']],
  ])('les matériaux compris dans le prix se lisent après le délai, s’il est connu (%s)', async (locale, nom, attendus) => {
    etat.locale = locale
    repondre('GET /api/marches?my_bids', { candidatures: [
      candidature('c1', 'pending', 'Façade nord', { materials_included: true }), candidature('c2', 'pending', 'Muret', { materials_included: true, timeline: null }),
      candidature('c3', 'pending', 'Peinture du hall', { timeline: null }),
    ] })
    await ouvrir()
    await onglet(nom)
    expect([...screen.getByRole('table').querySelectorAll('tbody small')].map(({ textContent }) => propre(textContent))).toEqual(attendus)
  })

  it('sans candidature : une phrase', async () => {
    repondre('GET /api/marches?my_bids', { candidatures: [] })
    await ouvrir()
    await onglet('Candidatures')
    expect(screen.getByText("Vous n'avez pas encore envoyé d'offres")).toBeInTheDocument()
  })

  const ouvrirLaConversation = async () => {
    await ouvrir()
    await appuyer('Messages', carte('Façade nord'))
    return screen.getByRole('log')
  }

  it('la conversation montre qui parle et quand', async () => {
    const zone = await ouvrirLaConversation()
    expect([...zone.querySelectorAll('.msg')].map((e) => [e.className, propre(e.textContent)])).toEqual([['msg', 'BonjourHier, 09:40'], ['msg eu', "MerciAujourd'hui, 08:15"]])
    expect(screen.getByRole('dialog', { name: 'Messages · Cliente B' })).toBeInTheDocument()
  })

  it('un message part une fois, le champ se vide et la fenêtre reste', async () => {
    await ouvrirLaConversation()
    ecrire('Message', ' À demain ')
    const formulaire = screen.getByRole('dialog').closest('form')!
    await act(async () => {
      fireEvent.submit(formulaire)
      fireEvent.submit(formulaire)
    })
    expect(envoyes()).toEqual([{ methode: 'POST', adresse: '/api/marches/m-c1/messages', corps: { candidature_id: 'c1', sender_type: 'artisan', sender_name: 'Société Exemple', content: 'À demain' } }])
    expect([champ('Message').value, document.activeElement]).toEqual(['', champ('Message')])
  })

  it('un message commencé se retrouve en rouvrant la fenêtre, pas dans une autre conversation', async () => {
    await ouvrirLaConversation()
    ecrire('Message', 'À demain')
    await appuyer('Fermer')
    await onglet('Candidatures')
    const boutons = () => screen.getAllByRole('button', { name: 'Messages' })
    await act(async () => { fireEvent.click(boutons()[1]) })
    expect(champ('Message').value).toBe('')
    await appuyer('Fermer')
    await act(async () => { fireEvent.click(boutons()[0]) })
    expect(champ('Message').value).toBe('À demain')
    await envoyerLaFenetre()
    await appuyer('Fermer')
    await act(async () => { fireEvent.click(boutons()[0]) })
    expect(champ('Message').value).toBe('')
  })

  it('un message vide ne part pas, et ce n’est pas un échec', async () => {
    await ouvrirLaConversation()
    ecrire('Message', '   ')
    await envoyerLaFenetre()
    expect([envoyes(), screen.queryByRole('alert')]).toEqual([[], null])
  })

  it.each([['refusé', 500, {}], ['perdu en route', 200, new Error('réseau')]])('un message %s garde son texte et le dit une fois', async (_cas, statut, corps) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    repondre('POST /api/marches/m-c1/messages', corps, statut)
    await ouvrirLaConversation()
    ecrire('Message', 'À demain')
    await envoyerLaFenetre()
    expect(screen.getByRole('alert')).toHaveTextContent("Le message n'est pas parti. Votre texte est gardé.")
    expect([champ('Message').value, etat.erreur.mock.calls]).toEqual(['À demain', []])
  })

  it('une conversation non lue ne passe pas pour vide, et se relit', async () => {
    repondre('GET /api/marches/m-c1/messages', {}, 429)
    const zone = await ouvrirLaConversation()
    expect(zone).toHaveTextContent('Conversation non chargée.')
    reponses.shift()
    await appuyer('Réessayer')
    expect(zone).toHaveTextContent('Bonjour')
  })
})

describe('les contrats gagnés', () => {
  it('montrent montant, date, note et commentaire reçus', async () => {
    await ouvrir()
    await onglet('Gagnés')
    const vue = carte('Peinture du hall')
    expect([...vue.querySelectorAll('.bo-f b')].map((e) => propre(e.textContent))).toEqual(['500 €', '05/05/2030'])
    expect(await within(vue).findByRole('img', { name: '4 sur 5 étoiles' })).toBeInTheDocument()
    expect(propre(vue.querySelector('.bo-q')?.textContent)).toBe('« Bon travail »')
  })

  it('n’en demande l’évaluation qu’à cet onglet, et seulement si elle existe', async () => {
    repondre('GET /api/marches?my_bids', { candidatures: [candidature('c3', 'accepted', 'Peinture du hall', { publisher_evaluated: true }), candidature('c4', 'accepted', 'Clôture')] })
    await ouvrir()
    const lues = () => appels.filter(({ adresse }) => adresse.includes('/evaluation')).map(({ adresse }) => adresse)
    const avant = lues()
    await onglet('Gagnés')
    expect([avant, lues()]).toEqual([[], [`/api/marches/m-c3/evaluation?artisan_id=${FICHE}&type=from_publisher`]])
    expect(within(carte('Clôture')).getByText('Évaluation en attente')).toBeInTheDocument()
  })

  it('deux missions évaluées, une lecture refusée : une demande chacune', async () => {
    repondre('GET /api/marches/m-c3/evaluation', {}, 429)
    repondre('GET /api/marches/m-c4/evaluation', { evaluations: [{ evaluator_type: 'publisher', note_globale: 5 }] })
    repondre('GET /api/marches?my_bids', { candidatures: ['c3', 'c4'].map((id) => candidature(id, 'accepted', `Mission ${id}`, { publisher_evaluated: true })) })
    await ouvrir()
    await onglet('Gagnés')
    await screen.findByRole('img', { name: '5 sur 5 étoiles' })
    expect(appels.filter(({ adresse }) => adresse.includes('/evaluation'))).toHaveLength(2)
  })

  it('une évaluation reçue mais non lue ne passe pas pour attendue', async () => {
    repondre('GET /api/marches/m-c3/evaluation', {}, 429)
    await ouvrir()
    await onglet('Gagnés')
    expect(within(carte('Peinture du hall')).getByText('Évaluation non chargée')).toBeInTheDocument()
  })

  it('l’avis de la société part une fois, puis le bouton disparaît sans rien relire', async () => {
    await ouvrir()
    await onglet('Gagnés')
    await appuyer('Évaluer cette mission')
    await envoyerLaFenetre()
    expect(screen.getByRole('alert')).toHaveTextContent('Choisissez une note.')
    ecrire(/^Note/, '5')
    ecrire('Commentaire (optionnel)', ' Client sérieux ')
    const avant = appels.length
    await envoyerLaFenetre()
    expect(appels.slice(avant)).toEqual([{ methode: 'POST', adresse: '/api/marches/m-c3/evaluation', corps: { candidature_id: 'c3', evaluator_type: 'artisan', note_globale: 5, commentaire: 'Client sérieux' } }])
    expect(within(carte('Peinture du hall')).getByText('Vous avez donné votre avis')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Évaluer cette mission' })).toBeNull()
  })

  it('un avis commencé se retrouve en rouvrant la fenêtre', async () => {
    await ouvrir()
    await onglet('Gagnés')
    await appuyer('Évaluer cette mission')
    ecrire(/^Note/, '4')
    ecrire('Commentaire (optionnel)', 'Client sérieux')
    await appuyer('Fermer')
    await appuyer('Évaluer cette mission')
    expect([champ(/^Note/).value, champ('Commentaire (optionnel)').value]).toEqual(['4', 'Client sérieux'])
  })

  it('un avis refusé dit pourquoi et reste à l’écran', async () => {
    repondre('POST /api/marches/m-c3/evaluation', { error: 'Vous avez déjà soumis une évaluation pour cette candidature' }, 409)
    await ouvrir()
    await onglet('Gagnés')
    await appuyer('Évaluer cette mission')
    ecrire(/^Note/, '3')
    await envoyerLaFenetre()
    expect(screen.getByRole('alert')).toHaveTextContent('Vous avez déjà évalué cette mission.')
  })

  it('pas d’avis à donner tant que l’annonce n’est pas attribuée', async () => {
    repondre('GET /api/marches?my_bids', { candidatures: [candidature('c3', 'accepted', 'Peinture du hall')] })
    await ouvrir()
    await onglet('Gagnés')
    expect(screen.queryByRole('button', { name: 'Évaluer cette mission' })).toBeNull()
  })
})

describe('les paramètres', () => {
  const ouvrirLesParametres = async (plus: Partial<Props> = {}) => {
    await ouvrir(plus)
    await onglet('Paramètres')
  }

  it('s’enregistrent tels que choisis', async () => {
    await ouvrirLesParametres()
    fireEvent.click(screen.getByRole('switch', { name: 'Recevoir de nouvelles opportunités' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Isolation' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Toitures' }))
    fireEvent.click(screen.getByRole('radio', { name: /^À l'heure/ }))
    ecrire('Tarif journalier (€)', '')
    ecrire('Tarif horaire (€)', '42')
    await appuyer('Enregistrer les préférences')
    expect(envoyes()).toEqual([{ methode: 'POST', adresse: PREFERENCES, corps: {
      marches_opt_in: false, marches_categories: ['pintura', 'isolamento'], marches_work_mode: 'horaire', marches_tarif_journalier: null, marches_tarif_horaire: 42, marches_description: 'Présentation de la société',
    } }])
    expect(etat.succes).toHaveBeenCalledWith('Préférences enregistrées')
  })

  it('cocher une spécialité ne relit pas les annonces', async () => {
    await ouvrirLesParametres()
    const avant = appels.length
    fireEvent.click(screen.getByRole('checkbox', { name: 'Isolation' }))
    expect(appels).toHaveLength(avant)
  })

  it.each([
    ['sans spécialité', () => { for (const nom of ['Peinture', 'Toitures']) fireEvent.click(screen.getByRole('checkbox', { name: nom })) }, 'Choisissez au moins une spécialité'],
    ['plus de vingt spécialités', () => { for (const choix of screen.getByRole('group', { name: 'Mes spécialités' }).querySelectorAll<HTMLElement>('input:not(:checked)')) fireEvent.click(choix) }, 'Choisissez 20 spécialités au plus'],
    ['tarif trop haut', () => ecrire('Tarif horaire (€)', '1001'), 'Vérifiez le tarif : entre 0 et 1 000 €'],
    ['tarif mal tapé', () => malTape(champ('Tarif journalier (€)')), 'Vérifiez le tarif : entre 0 et 10 000 €'],
  ])('%s : dit quoi corriger et n’enregistre rien', async (_cas, geste, message) => {
    await ouvrirLesParametres()
    geste()
    await appuyer('Enregistrer les préférences')
    expect([etat.erreur.mock.calls.flat().map(propre), envoyes()]).toEqual([[message], []])
  })

  it('ce qui se tape pendant l’enregistrement reste à l’écran', async () => {
    let arriver = (_reponse: unknown): void => {}
    repondre(`POST ${PREFERENCES}`, new Promise((resolve) => { arriver = resolve }))
    await ouvrirLesParametres()
    ecrire('Tarif horaire (€)', '42')
    await appuyer('Enregistrer les préférences')
    ecrire('Tarif horaire (€)', '45')
    await act(async () => { arriver({ success: true }) })
    await waitFor(() => expect(etat.succes).toHaveBeenCalled())
    expect([envoyes()[0].corps?.marches_tarif_horaire, champ('Tarif horaire (€)').value]).toEqual([42, '45'])
  })

  it('un enregistrement en échec garde les choix', async () => {
    repondre(`POST ${PREFERENCES}`, {}, 500)
    await ouvrirLesParametres()
    ecrire('Tarif horaire (€)', '42')
    await appuyer('Enregistrer les préférences')
    await onglet('Gagnés')
    await onglet('Paramètres')
    expect(champ('Tarif horaire (€)').value).toBe('42')
  })

  it('préférences non lues : rien à enregistrer par-dessus', async () => {
    repondre(`GET ${PREFERENCES}`, {}, 500)
    await ouvrirLesParametres()
    expect(screen.getByText('Non chargé')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Enregistrer les préférences' })).toBeNull()
  })

  it('préférences non lues : la bourse ne passe pas pour désactivée', async () => {
    repondre(`GET ${PREFERENCES}`, {}, 500)
    await ouvrir()
    expect(screen.queryByText(/^Activez la Bourse/)).toBeNull()
  })

  it('bourse désactivée : le premier onglet y mène', async () => {
    repondre(`GET ${PREFERENCES}`, { ...preferences, marches_opt_in: false })
    await ouvrir()
    await appuyer('Paramètres')
    expect(screen.getByRole('switch', { name: 'Recevoir de nouvelles opportunités' })).not.toBeChecked()
  })

  it('zone de recherche : gardée dans le navigateur, envoyée à la recherche', async () => {
    await ouvrirLesParametres()
    ecrire('Région', 'bretagne')
    fireEvent.click(screen.getByRole('checkbox', { name: /^29/ }))
    await appuyer('Enregistrer mes préférences')
    expect(localStorage.getItem(`fixit_marches_geo_${FICHE}`)).toBe(JSON.stringify({ region: 'bretagne', departments: ['29'] }))
    await onglet("Appels d'offres")
    await appuyer("Rechercher des appels d'offres")
    expect(envoyes()[0].corps).toMatchObject({ region: 'bretagne', departments: ['29'] })
  })

  it.each([
    ['fr', 'Paramètres', 'Enregistrer mes préférences', "Ce navigateur n'a pas pu enregistrer (stockage plein ou bloqué) : la zone de recherche n'est pas gardée."],
    ['pt', 'Definições', 'Guardar as minhas preferências', 'Este navegador não conseguiu guardar (armazenamento cheio ou bloqueado): a zona de pesquisa não ficou guardada.'],
  ])('zone de recherche refusée par le navigateur : c’est dit, et le bouton ne dit pas « enregistré » (%s)', async (locale, nomDeLOnglet, bouton, phrase) => {
    etat.locale = locale
    await ouvrir()
    await onglet(nomDeLOnglet)
    remplirLeStockage()
    await appuyer(bouton)
    expect(etat.erreur.mock.calls).toEqual([[phrase]])
    expect(screen.getByRole('button', { name: bouton })).toBeInTheDocument()
  })

  it('zone de recherche : « Réinitialiser » retire les départements', async () => {
    await ouvrirLesParametres()
    fireEvent.click(screen.getByRole('checkbox', { name: /^13/ }))
    await appuyer('Réinitialiser')
    expect(screen.getByRole('checkbox', { name: /^13/ })).not.toBeChecked()
  })

  it('une société portugaise n’a pas de régions françaises', async () => {
    await ouvrirLesParametres({ artisan: fiche({ country: 'PT', language: 'pt' }) })
    expect(screen.queryByLabelText('Région')).toBeNull()
  })
})

describe('droits, échecs et listes coupées', () => {
  it('lecture seule : l’écran se lit sans rien qui écrive', async () => {
    await ouvrir({ droits: ferme({ modules: ['marches'] }) })
    const boutons = () => screen.queryAllByRole('button').map((b) => b.textContent)
    const annonces = boutons()
    await appuyer('Messages', carte('Façade nord'))
    const conversation = boutons().slice(annonces.length)
    const saisie = screen.queryByLabelText('Message')
    await appuyer('Fermer')
    await onglet('Gagnés')
    const gagnes = boutons()
    await onglet('Paramètres')
    expect([annonces, conversation, saisie, gagnes, boutons()]).toEqual([['Messages'], [''], null, [], []])
    expect(screen.getByRole('switch')).toBeDisabled()
  })

  it('un salarié voit un tiret et pourquoi, jamais zéro, et ne candidate pas', async () => {
    repondre('GET /api/marches?my_bids', { error: 'Accès refusé' }, 403)
    repondre(`GET ${PREFERENCES}`, {}, 404)
    const { container } = await ouvrir()
    expect(indicateurs(container)[1]).toBe("Candidatures — Pas d'accès")
    expect(screen.queryByRole('button', { name: 'Candidater' })).toBeNull()
    await onglet('Candidatures')
    const candidatures = screen.getAllByText("Pas d'accès").length
    await onglet('Paramètres')
    expect([candidatures, screen.getAllByText("Pas d'accès").length]).toEqual([2, 2])
  })

  it('annonces non lues : pas de zéro ni de « aucune annonce »', async () => {
    repondre('GET /api/marches?pays', {}, 500)
    const { container } = await ouvrir()
    expect(indicateurs(container).map((texte) => texte.includes('Non chargé'))).toEqual([true, false, true, true])
    expect([...container.querySelectorAll('.vazio')].map((e) => e.textContent)).toEqual(['Non chargé', 'Non chargé'])
    expect([container.querySelectorAll('.kcount').length, etat.erreur.mock.calls]).toEqual([0, []])
  })

  it('liste coupée par le serveur : les totaux se taisent, la liste se montre et le dit', async () => {
    repondre('GET /api/marches?pays', { marches: Array.from({ length: 500 }, (_, i) => annonce(`n${i}`, `Annonce ${i}`, { category: 'climatizacao' })).concat(annonce('a1', 'Séjour')).slice(-500) })
    const { container } = await ouvrir()
    expect(indicateurs(container)[2]).toBe('Budget max. — Liste incomplète')
    expect(titresDesCartes()).toEqual(['Séjour'])
    expect(screen.getByText('Liste incomplète : seules les annonces les plus récentes sont affichées.')).toBeInTheDocument()
  })
})

describe('les deux langues', () => {
  const MOTS_FRANCAIS = /\b(Candidater|Publié|Délai|Marchés|Annonces|Nouvelle(?!-)|Aucun|Envoyée|Paramètres|Rechercher|Spécialités|Enregistrer)\b/
  const MOTS_PORTUGAIS = /\b(Candidatar|Publicado|Prazo|Concursos|Anúncios|Nova|Nenhum|Enviada|Definições|Pesquisar|Especialidades|Guardar)\b/
  it.each([
    ['pt', ['Concursos', 'Candidaturas', 'Ganhos', 'Definições'], MOTS_FRANCAIS], ['fr', ["Appels d'offres", 'Candidatures', 'Gagnés', 'Paramètres'], MOTS_PORTUGAIS],
  ])('en %s, aucun mot de l’autre langue', async (locale, onglets, interdits) => {
    etat.locale = locale
    const { container } = await ouvrir({ rubrique: 'Rubrica' })
    const dit: string[] = []
    for (const nom of onglets) {
      await onglet(nom)
      dit.push(...paroles(container))
    }
    expect(dit.length).toBeGreaterThan(80)
    expect(dit.filter((texte) => interdits.test(texte))).toEqual([])
  })

  it('en portugais : mêmes chiffres', async () => {
    etat.locale = 'pt'
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual([
      'Novas 1 publicadas há 2 dias ou menos', 'Candidaturas 3 1 em aberto', 'Orçamento máx. 9 000 € entre as oportunidades disponíveis', 'Prazo urgente 2 terminam em 3 dias ou menos',
    ])
    expect(screen.getByText('4 oportunidades disponíveis')).toBeInTheDocument()
  })
})
