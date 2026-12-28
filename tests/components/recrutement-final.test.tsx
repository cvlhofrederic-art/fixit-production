/**
 * Écran Recruter des sous-traitants du design final (components/dashboard/final/recrutar), monté avec ses vrais hooks :
 * seul le réseau est simulé. Ce que l'écran demande, montre et envoie, dans les deux langues, selon les droits et quand
 * une lecture échoue. Les calculs ont leurs propres tests (recrutement-final-calculs).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr', succes: vi.fn(), erreur: vi.fn(), attention: vi.fn(), telephones: [] as Record<string, unknown>[] }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, error: etat.erreur, warning: etat.attention } }))
vi.mock('@/lib/supabase', () => {
  const lire = (lignes: Record<string, unknown>[]) => ({
    eq: (colonne: string, valeur: unknown) => lire(lignes.filter((ligne) => ligne[colonne] === valeur)),
    in: (colonne: string, valeurs: unknown[]) => lire(lignes.filter((ligne) => valeurs.includes(ligne[colonne]))),
    single: async () => ({ data: null }),
    then: (suite: (reponse: unknown) => unknown) => Promise.resolve({ data: lignes, error: null }).then(suite),
  })
  return { supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton', user: { id: 'compte-1' } } } }) }, from: () => ({ select: () => lire(etat.telephones) }) } }
})

import RecrutarFinal from '@/components/dashboard/final/recrutar/RecrutarFinal'
import { bulles, ferme, indicateurs, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof RecrutarFinal>[0]
type Ligne = Record<string, unknown>

const ANNONCES = 'GET /api/marches/sous-traitance?btp_company_id=fiche-1'
const candidatures = (id: string) => `${ANNONCES}&offer_id=${id}`
const REPONSE = 'PATCH /api/marches/o1/candidature/c1'
const PUBLIER = 'POST /api/marches/sous-traitance'
const fiche = (language = 'fr') => ({ id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', language }) as unknown as Props['artisan']

const offre = (id: string, title: string, plus: Ligne = {}): Ligne => ({
  id, title, category: 'pintura', mission_type: 'renfort_equipe', location_city: 'Ville A', location_postal: '12345', budget_min: 1000, budget_max: 2000, start_date: '2030-06-01', duration_text: '2 semaines',
  deadline: '2030-05-16', urgency: 'normal', status: 'open', candidatures_count: 0, ...plus,
})
const candidat = (id: string, nom: string, plus: Ligne = {}, profile: Ligne = {}): Ligne => ({
  id, artisan_id: `f-${id}`, artisan_company_name: nom, price: 1500, timeline: '1 semaine', description: `Offre de ${nom}`, materials_included: true, status: 'pending', profile: { city: 'Ville B', ...profile }, ...plus,
})

let appels: { route: string; corps?: Ligne }[]
/** « MÉTHODE adresse » exacte ; la dernière posée l'emporte. */
let reponses: Map<string, { corps: unknown; statut: number }>
const repondre = (route: string, corps: unknown, statut = 200) => { reponses.set(route, { corps, statut }) }
/** Réponse que l'essai fait arriver quand il veut. */
function attendue(route: string, statut = 200): (corps: unknown) => Promise<void> {
  let arriver = (_corps: unknown): void => {}
  repondre(route, new Promise((resolve) => { arriver = resolve }), statut)
  return (corps) => act(async () => { arriver(corps) })
}

const ouvrir = async (plus: Partial<Props> = {}) => {
  const vue = render(<RecrutarFinal {...{ artisan: fiche(), droits: toutOuvrir, rubrique: 'Rubrique', aller: vi.fn(), ...plus }} />)
  await waitFor(() => expect(screen.queryByText(/^(Chargement|A carregar)…$/)).toBeNull())
  return vue
}
const appuyer = (nom: string | RegExp, dans: HTMLElement = document.body) => act(async () => { fireEvent.click(within(dans).getByRole('button', { name: nom })) })
const onglet = (nom: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('tab', { name: nom })) })
const ouvert = () => propre(screen.getByRole('tab', { selected: true }).textContent)
const carte = (titre: string) => screen.getByRole('heading', { level: 3, name: titre }).closest('article')!
const carteDe = (nom: string) => screen.getByText(nom, { selector: 'b' }).closest('article')!
const voir = (titre: string) => appuyer(/Voir les candidatures|Ver candidaturas/, carte(titre))
const boutons = (dans: Element) => within(dans as HTMLElement).queryAllByRole('button').map((b) => propre(b.textContent))
const champ = (nom: string | RegExp) => screen.getByLabelText<HTMLInputElement>(nom)
const ecrire = (nom: string | RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })
const envois = (route: string) => appels.filter((appel) => appel.route === route)
const valider = () => act(async () => { fireEvent.submit(screen.getByRole('dialog').closest('form')!) })
const publier = () => act(async () => { fireEvent.submit(document.querySelector('.rc-form')!) })
const remplir = async () => {
  await appuyer('Publier une offre')
  ecrire(/^Titre de la mission/, 'Peinture du hall')
  ecrire(/^Description détaillée/, 'Peinture du hall et de la cage d’escalier')
  ecrire(/^Spécialité recherchée/, 'pintura')
  ecrire(/^Type de mission/, 'renfort_equipe')
  ecrire(/^Ville du chantier/, 'Nice')
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2030, 4, 10, 10, 0) })
  Object.assign(etat, { locale: 'fr', telephones: [{ id: 'f-c1', phone: '00 11 22', active: true }, { id: 'f-c2', phone: '33 44 55', active: false }] })
  appels = []
  reponses = new Map()
  repondre(ANNONCES, { offers: [
    offre('o1', 'Façade nord', { candidatures_count: 2, urgency: 'urgent', require_rc_pro: true, require_decennale: true }),
    offre('o2', 'Muret', { status: 'awarded', candidatures_count: 1, deadline: '2030-05-01' }),
    offre('o3', 'Hall', { status: 'in_review', deadline: '2030-05-12' }),
    offre('o4', 'Toit', { status: 'cancelled' }),
  ] })
  repondre(candidatures('o1'), { candidatures: [
    candidat('c1', 'Entreprise Une', {}, { rating_avg: 4, rc_pro_valid: true, qualibat_valid: true }), candidat('c2', 'Entreprise Deux', { materials_included: false, price: 900 }, { rating_avg: 5 }),
  ] })
  repondre(candidatures('o2'), { candidatures: [candidat('c3', 'Entreprise Trois', { status: 'accepted' })] })
  repondre(REPONSE, {})
  repondre(PUBLIER, {})
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    const route = `${options?.method ?? 'GET'} ${String(url)}`
    appels.push({ route, corps: options?.body ? JSON.parse(String(options.body)) : undefined })
    const { corps, statut } = reponses.get(route) ?? { corps: {}, statut: 404 }
    if (corps instanceof Error) throw corps
    return Response.json(await corps, { status: statut })
  }))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('mes annonces', () => {
  it('les annonces, puis les candidatures de celles qui en ont', async () => {
    await ouvrir()
    expect(appels.map(({ route }) => route)).toEqual([ANNONCES, candidatures('o1'), candidatures('o2')])
    expect(propre(screen.getByRole('tab', { name: /Mes annonces/ }).textContent)).toBe('Mes annonces4')
  })
  it('une carte dit tout de son annonce', async () => {
    await ouvrir()
    expect(propre(carte('Façade nord').textContent)).toBe(
      "PeintureRenfort d'équipeOuverteFaçade nordVille A · 12345UrgentDébut01/06/2030Durée2 semainesBudget1 000 € à 2 000 €2 candidatures6 jours restants"
      + "RC professionnelle · Assurance décennaleVisible dans la Bourse d'opportunitésVoir les candidatures (2)")
  })
  it('« Visible dans la Bourse » seulement quand c’est vrai, et le délai passé se dit', async () => {
    await ouvrir()
    const dits = ['Façade nord', 'Muret', 'Hall', 'Toit'].map((titre) => [within(carte(titre)).queryByText(/Visible/) !== null, propre(carte(titre).querySelector('.rc-cnt span:last-child')?.textContent)])
    expect(dits).toEqual([[true, '6 jours restants'], [false, 'Délai dépassé'], [false, '2 jours restants'], [false, '6 jours restants']])
    expect(document.body.textContent).not.toMatch(/notifi|prévenu/i)
  })
  it('les indicateurs et leurs infobulles', async () => {
    poserLesMiniGraphiques()
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual([
      'Annonces ouvertes 2 /4 1 visible dans la Bourse', 'Candidatures 3 2 à étudier', 'Note des candidats 4,5 /5 meilleur : Entreprise Deux', 'Prochaine clôture 12/05 dans 2 jours',
    ].map((texte) => expect.stringMatching(texte.replaceAll(' ', String.raw`\s*`).replaceAll('/', String.raw`\/`))))
    const kpis = [...container.querySelectorAll('.kpi')]
    expect(bulles(kpis[0])).toEqual([['c-g', 'Façade nord · Ouverte'], ['c-a', 'Hall · En analyse'], ['c-b', 'Muret · Attribuée'], ['c-n', 'Toit · Annulée']])
    expect(bulles(kpis[1]).map(([, texte]) => texte)).toEqual(['Façade nord · 2', 'Muret · 1'])
    expect(bulles(kpis[3]).slice(1, 4)).toEqual([[undefined, 'Sam 11/05 · rien de prévu'], ['c-a', 'Dim 12/05 · Hall'], [undefined, 'Lun 13/05 · rien de prévu']])
  })
  it('aucune annonce : la liste le dit, sans indicateur, et l’en-tête publie', async () => {
    repondre(ANNONCES, { offers: [] })
    const { container } = await ouvrir()
    expect([screen.getByText("Vous n'avez encore publié aucune offre").tagName, container.querySelectorAll('.kpi').length]).toEqual(['B', 0])
    await appuyer('Publier une offre')
    expect(ouvert()).toBe('Publier une offre')
  })
  it('annonces non lues : dit, jamais « aucune offre »', async () => {
    repondre(ANNONCES, {}, 500)
    await ouvrir()
    expect([screen.getByText('Non chargé').className, screen.queryByText(/aucune offre/), propre(screen.getByRole('tab', { name: /Mes annonces/ }).textContent)]).toEqual(['vazio', null, 'Mes annonces'])
  })
  it('un compteur en retard : les candidatures lues comptent partout', async () => {
    repondre(ANNONCES, { offers: [offre('o1', 'Façade nord')] })
    const { container } = await ouvrir()
    await voir('Façade nord')
    await onglet(/Mes annonces/)
    expect(propre(indicateurs(container)[1])).toMatch(/2 ?2 à étudier$/)
  })
  it('une candidature arrivée depuis la première lecture se lit avec la liste relue', async () => {
    await ouvrir()
    repondre(ANNONCES, { offers: [offre('o1', 'Façade nord', { candidatures_count: 3 })] })
    repondre(candidatures('o1'), { candidatures: [candidat('c1', 'Entreprise Une'), candidat('c2', 'Entreprise Deux'), candidat('c4', 'Entreprise Quatre')] })
    await remplir()
    await publier()
    expect([envois(candidatures('o1')).length, propre(carte('Façade nord').querySelector('.rc-cnt span')?.textContent)]).toEqual([2, '3 candidatures'])
  })
  it('une candidature non lue : ni zéro à étudier, ni note', async () => {
    repondre(candidatures('o2'), {}, 500)
    const { container } = await ouvrir()
    expect(indicateurs(container).slice(1, 3)).toEqual([expect.stringMatching(/3 Non chargé$/), expect.stringMatching(/— Non chargé$/)])
  })
  it('plus de vingt annonces à lire : vingt lectures, et la liste incomplète se dit', async () => {
    repondre(ANNONCES, { offers: Array.from({ length: 25 }, (_, i) => offre(`n${i}`, `Annonce ${i}`, { candidatures_count: 1 })) })
    for (let i = 0; i < 25; i++) repondre(candidatures(`n${i}`), { candidatures: [] })
    const { container } = await ouvrir()
    expect([appels.length, indicateurs(container)[2]]).toEqual([21, expect.stringMatching(/— Liste incomplète$/)])
  })
})

describe('candidatures', () => {
  it("l'onglet attend une annonce, puis porte son nom", async () => {
    await ouvrir()
    const attente = screen.getByRole('tab', { name: 'Candidatures' })
    expect([attente, attente.title]).toEqual([expect.objectContaining({ disabled: true }), 'Choisissez une annonce'])
    await voir('Façade nord')
    expect([ouvert(), screen.getByRole('heading', { level: 2 }).textContent]).toEqual(['Candidatures · Façade nord', 'Façade nord'])
    expect(screen.getByText('Peinture · Ville A · 1 000 € à 2 000 € · 2 candidatures', { normalizer: (texte) => propre(texte)! })).toBeInTheDocument()
  })
  it('un candidat : ses assurances validées seulement, et « Contacter » seulement avec le téléphone d’une fiche publique', async () => {
    await ouvrir()
    await voir('Façade nord')
    expect(propre(carteDe('Entreprise Une').textContent)).toBe('EUEntreprise UneVille B4,0RC professionnelleQualibatPrix1 500 € · matériaux inclusDélai1 semaineOffre de Entreprise UneAccepterRefuserContacter')
    expect(within(carteDe('Entreprise Une')).getByRole('link', { name: 'Contacter' })).toHaveAttribute('href', 'tel:001122')
    expect(within(carteDe('Entreprise Deux')).queryByRole('link')).toBeNull()
    expect(carteDe('Entreprise Deux').textContent).toContain('matériaux non inclus')
  })
  it('accepter se confirme : rien ne part avant, et la fenêtre dit que c’est définitif', async () => {
    await ouvrir()
    await voir('Façade nord')
    await appuyer('Accepter', carteDe('Entreprise Une'))
    expect(screen.getByRole('dialog')).toHaveTextContent("La mission est attribuée à Entreprise Une et l'annonce quitte la Bourse d'opportunités. Ce choix est définitif.")
    await appuyer('Annuler', screen.getByRole('dialog'))
    expect([screen.queryByRole('dialog'), envois(REPONSE)]).toEqual([null, []])
  })
  it('accepter : un seul envoi, et le statut ne change qu’après la réponse', async () => {
    await ouvrir()
    await voir('Façade nord')
    const arriver = attendue(REPONSE)
    await appuyer('Accepter', carteDe('Entreprise Une'))
    // Deux appuis avant que le bouton ait eu le temps de se griser.
    await act(async () => { for (let i = 0; i < 2; i++) screen.getByRole('dialog').closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    await valider()
    expect([envois(REPONSE).map(({ corps }) => corps), screen.queryByText('Acceptée'), etat.succes.mock.calls]).toEqual([[{ status: 'accepted' }], null, []])
    await arriver({})
    expect([screen.queryByRole('dialog'), etat.succes.mock.calls]).toEqual([null, [["Candidature d'Entreprise Une acceptée"]]])
    expect(within(carteDe('Entreprise Une')).getByText('Acceptée')).toBeInTheDocument()
    // La mission est attribuée : plus personne d'autre à accepter, mais un refus reste à dire.
    expect([boutons(carteDe('Entreprise Une')), boutons(carteDe('Entreprise Deux'))]).toEqual([[], ['Refuser']])
    expect(envois(ANNONCES)).toHaveLength(2)
  })
  it('acceptée, mais annonces non relues : la carte dit « Attribuée », plus « Visible dans la Bourse »', async () => {
    await ouvrir()
    await voir('Façade nord')
    repondre(ANNONCES, {}, 500)
    await appuyer('Accepter', carteDe('Entreprise Une'))
    await valider()
    await onglet(/Mes annonces/)
    expect([within(carte('Façade nord')).getByText('Attribuée').className, within(carte('Façade nord')).queryByText(/Visible/)]).toEqual(['st ok', null])
    expect(within(carte('Hall')).getByText('En analyse')).toBeInTheDocument()
  })
  it('une liste d’annonces lue avant l’acceptation et arrivée après ne rouvre pas l’annonce', async () => {
    const annonce = (status: string) => ({ offers: [offre('o1', 'Façade nord', { status, candidatures_count: 2 })] })
    await ouvrir()
    await voir('Façade nord')
    const arriver = attendue(ANNONCES)
    repondre(REPONSE.replace('c1', 'c2'), {})
    await appuyer('Refuser', carteDe('Entreprise Deux'))
    repondre(ANNONCES, annonce('awarded'))
    await appuyer('Accepter', carteDe('Entreprise Une'))
    await valider()
    await arriver(annonce('open'))
    await onglet(/Mes annonces/)
    expect(within(carte('Façade nord')).getByText('Attribuée')).toBeInTheDocument()
  })
  it('refusée, annonces non relues non plus : l’annonce reste ouverte et l’autre candidat s’accepte encore', async () => {
    await ouvrir()
    await voir('Façade nord')
    repondre(ANNONCES, {}, 500)
    await appuyer('Refuser', carteDe('Entreprise Une'))
    expect(boutons(carteDe('Entreprise Deux'))).toEqual(['Accepter', 'Refuser'])
    await onglet(/Mes annonces/)
    expect(within(carte('Façade nord')).getByText('Ouverte')).toBeInTheDocument()
  })
  it('un autre candidat accepté entre-temps ferme la fenêtre, sans rien envoyer', async () => {
    await ouvrir()
    const arriver = attendue(candidatures('o1'))
    await voir('Façade nord')
    await appuyer('Accepter', carteDe('Entreprise Une'))
    await arriver({ candidatures: [candidat('c1', 'Entreprise Une'), candidat('c2', 'Entreprise Deux', { status: 'accepted' })] })
    expect([screen.queryByRole('dialog'), boutons(carteDe('Entreprise Une')), envois(REPONSE)]).toEqual([null, ['Refuser'], []])
  })
  it('hors de la Bourse, la fenêtre ne dit pas que l’annonce la quitte ; le nom prend son élision', async () => {
    repondre(ANNONCES, { offers: [offre('o1', 'Façade nord', { status: 'in_review', candidatures_count: 1 })] })
    repondre(candidatures('o1'), { candidatures: [candidat('c1', 'Électricité Une')] })
    await ouvrir()
    await voir('Façade nord')
    await appuyer('Accepter', carteDe('Électricité Une'))
    expect(screen.getByRole('dialog')).toHaveTextContent('La mission est attribuée à Électricité Une. Ce choix est définitif.')
    await valider()
    expect(etat.succes.mock.calls).toEqual([["Candidature d'Électricité Une acceptée"]])
  })
  it('un refus du serveur garde la fenêtre et la candidature en attente', async () => {
    repondre(REPONSE, { error: 'Candidature introuvable' }, 404)
    await ouvrir()
    await voir('Façade nord')
    await appuyer('Accepter', carteDe('Entreprise Une'))
    await valider()
    expect(screen.getByRole('dialog')).toHaveTextContent("Cette candidature n'existe plus.")
    expect([screen.queryByText('Acceptée'), etat.succes.mock.calls, envois(ANNONCES).length]).toEqual([null, [], 1])
  })
  it('refuser : un seul envoi, sans fenêtre ; un échec se dit et ne change rien', async () => {
    repondre(REPONSE, new Error('coupure'))
    await ouvrir()
    await voir('Façade nord')
    await appuyer('Refuser', carteDe('Entreprise Une'))
    expect([etat.erreur.mock.calls, screen.queryByText('Refusée')]).toEqual([[['Une erreur est survenue. Réessayez.']], null])
    const arriver = attendue(REPONSE)
    await appuyer('Refuser', carteDe('Entreprise Une'))
    await appuyer('Refuser', carteDe('Entreprise Une'))
    await arriver({})
    expect(envois(REPONSE).map(({ corps }) => corps)).toEqual([{ status: 'rejected' }, { status: 'rejected' }])
    expect(within(carteDe('Entreprise Une')).getByText('Refusée')).toBeInTheDocument()
  })
  it('un refus en route ne laisse ni accepter ni refuser de nouveau, même en quittant l’onglet', async () => {
    await ouvrir()
    await voir('Façade nord')
    const arriver = attendue(REPONSE)
    await appuyer('Refuser', carteDe('Entreprise Une'))
    await onglet(/Mes annonces/)
    await voir('Façade nord')
    for (const bouton of within(carteDe('Entreprise Une')).getAllByRole('button')) expect(bouton).toBeDisabled()
    await appuyer('Refuser', carteDe('Entreprise Une'))
    await appuyer('Accepter', carteDe('Entreprise Une'))
    expect([screen.queryByRole('dialog'), envois(REPONSE).length]).toEqual([null, 1])
    await arriver({})
    expect(boutons(carteDe('Entreprise Une'))).toEqual([])
  })
  it('un refus non enregistré rend le focus au bouton, que le navigateur lui a retiré en le grisant', async () => {
    // L'essai dit quand vient l'image suivante : laissée au hasard, elle passait parfois avant l'affichage de la réponse.
    const images: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (suite: FrameRequestCallback) => images.push(suite))
    const image = () => act(async () => { images.splice(0).forEach((suite) => { suite(0) }) })
    await ouvrir()
    await voir('Façade nord')
    await image()
    const arriver = attendue(REPONSE, 500)
    const refuser = within(carteDe('Entreprise Une')).getByRole('button', { name: 'Refuser' })
    refuser.focus()
    await appuyer('Refuser', carteDe('Entreprise Une'))
    // jsdom laisse le focus sur un bouton grisé : un élément qui le prend puis disparaît le rend à la page.
    const passage = document.body.appendChild(document.createElement('input'))
    passage.focus()
    passage.remove()
    expect(document.body).toHaveFocus()
    await arriver({})
    await image()
    expect(refuser).toHaveFocus()
  })
  it('candidatures relues sans succès à l’ouverture : celles déjà lues restent', async () => {
    await ouvrir()
    repondre(candidatures('o1'), {}, 500)
    await voir('Façade nord')
    expect(envois(candidatures('o1'))).toHaveLength(2)
    expect(boutons(carteDe('Entreprise Une'))).toEqual(['Accepter', 'Refuser'])
  })
  it('deux refus à la suite partent tous les deux, sans attendre', async () => {
    await ouvrir()
    await voir('Façade nord')
    const arriver = attendue(REPONSE)
    const suivant = REPONSE.replace('c1', 'c2')
    repondre(suivant, {})
    await appuyer('Refuser', carteDe('Entreprise Une'))
    await appuyer('Refuser', carteDe('Entreprise Deux'))
    await arriver({})
    expect([envois(REPONSE).length, envois(suivant).length, screen.getAllByText('Refusée').length]).toEqual([1, 1, 2])
  })
  it('une annonce annulée ne s’attribue plus, une annonce sans candidature le dit', async () => {
    repondre(ANNONCES, { offers: [offre('o1', 'Façade nord', { status: 'cancelled', candidatures_count: 2 }), offre('o3', 'Hall')] })
    repondre(candidatures('o3'), { candidatures: [] })
    await ouvrir()
    await voir('Façade nord')
    expect(boutons(carteDe('Entreprise Une'))).toEqual(['Refuser'])
    await onglet(/Mes annonces/)
    await voir('Hall')
    expect(screen.getByText('Pas encore de candidatures pour cette offre')).toBeInTheDocument()
  })
  it('candidatures non lues ou fermées à ce compte : dit, jamais « pas encore »', async () => {
    repondre(candidatures('o1'), {}, 500)
    repondre(candidatures('o2'), {}, 403)
    await ouvrir()
    await voir('Façade nord')
    const panne = screen.getByText('Non chargé').className
    await onglet(/Mes annonces/)
    await voir('Muret')
    expect([panne, screen.getByText("Pas d'accès").className, screen.queryByText(/Pas encore/)]).toEqual(['vazio', 'vazio', null])
  })
  it('une réponse lente ne remet pas en attente un candidat accepté depuis', async () => {
    await ouvrir()
    const arriver = attendue(candidatures('o1'))
    await voir('Façade nord')
    await appuyer('Accepter', carteDe('Entreprise Une'))
    await valider()
    await arriver({ candidatures: [candidat('c1', 'Entreprise Une')] })
    expect(within(carteDe('Entreprise Une')).getByText('Acceptée')).toBeInTheDocument()
  })
})

describe('publier', () => {
  it('chaque manque se dit avant l’envoi, sur son champ', async () => {
    await ouvrir()
    await appuyer('Publier une offre')
    await publier()
    expect([etat.attention.mock.calls, champ(/^Titre de la mission/)]).toEqual([[['Indiquez le titre de la mission']], document.activeElement])
    expect([champ(/^Titre de la mission/).getAttribute('aria-invalid'), envois(PUBLIER)]).toEqual(['true', []])
  })
  it('publie avec le pays de la société, une seule fois, puis revient à la liste relue', async () => {
    await ouvrir({ artisan: fiche('pt') })
    await remplir()
    ecrire('Montant maximum (€)', '500')
    const arriver = attendue(PUBLIER)
    await publier()
    expect(screen.getByRole('button', { name: 'Publication…' })).toHaveAttribute('aria-busy', 'true')
    await publier()
    await onglet(/Mes annonces/)
    await onglet('Publier une offre')
    await publier()
    expect(envois(PUBLIER).map(({ corps }) => corps)).toEqual([expect.objectContaining({
      title: 'Peinture du hall', category: 'pintura', mission_type: 'renfort_equipe', location_city: 'Nice', deadline: '2030-05-20', budget_max: 500, urgency: 'normal', pays: 'PT',
      require_rc_pro: false, require_decennale: false, require_qualibat: false,
    })])
    await arriver({})
    expect([etat.succes.mock.calls, ouvert(), envois(ANNONCES).length]).toEqual([[['Annonce publiée']], 'Mes annonces4', 2])
    await onglet('Publier une offre')
    expect(champ(/^Titre de la mission/)).toHaveValue('')
  })
  it('une panne ou un refus garde la saisie ; annuler puis revenir aussi', async () => {
    repondre(PUBLIER, { error: 'Données invalides' }, 400)
    await ouvrir()
    await remplir()
    await publier()
    expect([etat.erreur.mock.calls, ouvert(), etat.succes.mock.calls]).toEqual([[['Vérifiez votre saisie.']], 'Publier une offre', []])
    await appuyer('Annuler')
    const quitte = ouvert()
    await onglet('Publier une offre')
    expect([quitte, champ(/^Titre de la mission/).value]).toEqual(['Mes annonces4', 'Peinture du hall'])
  })
  it('ce qui est tapé pendant l’envoi reste', async () => {
    await ouvrir()
    await remplir()
    const arriver = attendue(PUBLIER)
    await publier()
    ecrire(/^Titre de la mission/, 'Une autre annonce')
    await arriver({})
    await onglet('Publier une offre')
    expect(champ(/^Titre de la mission/)).toHaveValue('Une autre annonce')
  })
  it('publiée mais liste non relue : les deux se disent, les annonces lues restent', async () => {
    await ouvrir()
    await remplir()
    repondre(ANNONCES, {}, 500)
    await publier()
    expect([etat.succes.mock.calls.length, etat.attention.mock.calls]).toEqual([1, [["La liste n'a pas été relue : rouvrez l'écran pour voir la nouvelle annonce."]]])
    expect(carte('Façade nord')).toBeInTheDocument()
  })
  it('exiger une certification prévient de ce que cela bloque ; Qualibat seulement en France', async () => {
    const { unmount } = await ouvrir()
    await appuyer('Publier une offre')
    const avant = screen.queryByRole('alert')
    fireEvent.click(champ('Qualibat'))
    expect([avant, screen.getByRole('alert').textContent]).toEqual([null, 'Vitfix ne vérifie encore aucune attestation : une annonce qui en exige une ne peut recevoir aucune candidature.'])
    unmount()
    await ouvrir({ artisan: fiche('pt') })
    await appuyer('Publier une offre')
    expect([screen.queryByLabelText('Qualibat'), champ('RC professionnelle').checked]).toEqual([null, false])
  })
})

describe('droits et langues', () => {
  it('lecture seule : tout se lit, rien ne se publie ni ne se répond', async () => {
    await ouvrir({ droits: ferme({ modules: ['sous_traitance_offres'] }) })
    expect(screen.queryByRole('button', { name: 'Publier une offre' })).toBeNull()
    await voir('Façade nord')
    expect([boutons(carteDe('Entreprise Une')), within(carteDe('Entreprise Une')).queryAllByRole('link').length]).toEqual([[], 1])
    await onglet('Publier une offre')
    expect([screen.getByText('Consultation en lecture seule').tagName, document.querySelector('form')]).toEqual(['B', null])
  })
  const FRANCAIS = /\b(Annonces?|Publi(?:er|ez)|Candidatures?|Délai|Refuser|Accepter|Ville du|Indiquez|Choisi\w+|Ouverte|Jours?)\b/
  const PORTUGAIS = /\b(Anúncios?|Publicar|Candidaturas?|Prazo|Recusar|Aceitar|Cidade|Indique|Escolh\w+|Aberta|Dias?)\b/
  it.each([['pt', FRANCAIS, [/Os meus/, 'Publicar uma oferta']], ['fr', PORTUGAIS, [/Mes annonces/, 'Publier une offre']]] as const)('en %s, aucun mot de l’autre langue, même en se trompant', async (locale, interdits, onglets) => {
    etat.locale = locale
    const { container } = await ouvrir({ rubrique: 'Rubrica' })
    const dit = paroles(container)
    await voir('Façade nord')
    dit.push(...paroles(container))
    await appuyer(/^(Aceitar|Accepter)$/, carteDe('Entreprise Une'))
    dit.push(...paroles(document.body))
    await valider()
    for (const nom of onglets) {
      await onglet(nom)
      dit.push(...paroles(container))
    }
    await publier()
    dit.push(...[...etat.succes.mock.calls, ...etat.attention.mock.calls].flat())
    expect(dit.length).toBeGreaterThan(150)
    expect(dit.filter((texte) => interdits.test(texte))).toEqual([])
  })
})
