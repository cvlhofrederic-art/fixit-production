/**
 * Agents IA du design final d'une société BTP (components/dashboard/final/agentes), montés avec leur vraie logique : seuls la
 * session et les deux routes (l'agent, l'écriture d'un chantier) sont simulées. Ce que l'écran découpe dans une réponse a ses
 * propres essais (agentes-finaux-reponse) ; ici, ce que la personne voit et fait dans les deux langues. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const m = vi.hoisted(() => ({ locale: 'fr', compte: 'compte-1', succes: vi.fn(), erreur: vi.fn(), clients: [] as unknown[] }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'jeton-de-test', user: { id: m.compte } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
}))
vi.mock('sonner', () => ({ toast: { success: m.succes, error: m.erreur, warning: vi.fn() } }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => m.locale }))
vi.mock('@/hooks/dashboard/useClients', () => ({ useClients: () => ({ clients: m.clients }) }))

import AgentesFinal from '@/components/dashboard/final/agentes/AgentesFinal'
import type { AgentBtp } from '@/lib/btp/agents/agents'
import { ferme, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof AgentesFinal>[0]
type Corps = Record<string, unknown>

const questions: Corps[] = []
const chantiers: Corps[] = []
/** Réponse de l'agent, puis celle de l'écriture d'un chantier. */
let repondre: () => Promise<Response> | Response
let enregistrer: () => Promise<Response> | Response

const dire = (response: string, action?: Corps) => () => Response.json({ response, ...(action && { action: { type: 'create_chantier', chantier: action } }) })
const refuser = (status: number, corps: Corps = {}) => () => Response.json(corps, { status })
/** Une promesse que l'essai tient. */
function retenue() {
  let finir!: (reponse: Response) => void
  const promesse = new Promise<Response>((resoudre) => { finir = resoudre })
  return { promesse, finir }
}

/** Les conversations vivent hors de l'écran : chaque essai a sa société. */
let societes = 0
let artisan: Props['artisan']

beforeEach(() => {
  Object.assign(m, { locale: 'fr', compte: 'compte-1', clients: [] })
  m.succes.mockClear()
  m.erreur.mockClear()
  societes += 1
  artisan = { id: `fiche-${societes}`, user_id: `titulaire-${societes}` } as unknown as Props['artisan']
  questions.length = 0
  chantiers.length = 0
  repondre = dire('Bien reçu.')
  enregistrer = () => Response.json({ row: { id: 'ch-9' } }, { status: 201 })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (adresse, options) => {
    const corps = options?.body ? JSON.parse(String(options.body)) as Corps : {}
    if (String(adresse).startsWith('/api/btp/agent')) {
      questions.push(corps)
      return repondre()
    }
    if (options?.method !== 'POST') return Response.json({ chantiers: [] })
    chantiers.push(corps)
    return enregistrer()
  })
})
afterEach(() => { vi.restoreAllMocks() })

const MODULES = [{ id: 'chantiers', label: 'Chantiers' }, { id: 'factures', label: 'Factures' }, { id: 'motifs', label: 'Prestations' }, { id: 'gantt', label: 'Planification Gantt' }]
const entree = (id: string, libelle: string, section = id) => ({ id, section, libelle })
const MENU = [{ entrees: [entree('agent_max', 'Max Expert')] }, { entrees: [entree('chantiers', 'Chantiers'), entree('motifs', 'Prestations', 'prestations'), entree('gantt', 'Planning Gantt')] }]
const element = (agent: AgentBtp, plus: Partial<Props> = {}) => (
  <AgentesFinal artisan={artisan} droits={toutOuvrir} aller={vi.fn()} menu={MENU} modules={MODULES} agent={agent} pays="FR" {...plus} />)
async function ouvrir(agent: AgentBtp = 'fixy', plus: Partial<Props> = {}) {
  const vue = render(element(agent, plus))
  await act(async () => {})
  return vue
}

const champ = () => document.querySelector<HTMLInputElement>('#ag-txt')!
const fil = () => document.querySelector<HTMLElement>('#agt-th')!
const bulles = () => [...fil().querySelectorAll('.agt-b')].map((bulle) => propre(bulle.textContent))
const listees = () => [...document.querySelectorAll('.agt-ci')].map((ligne) => [...ligne.children].map((e) => propre(e.textContent)))
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const taper = (texte: string) => fireEvent.change(champ(), { target: { value: texte } })
async function demander(texte: string) {
  taper(texte)
  await act(async () => { fireEvent.submit(champ().form!) })
}

describe('accueil', () => {
  it.each([
    ['fr', 'fixy', 'Fixy', 4, 'Quels chantiers sont en cours ?'], ['pt', 'fixy', 'Fixy', 4, 'Que obras estão em curso?'],
    ['fr', 'max', 'Max Expert', 3, ''], ['pt', 'max', 'Max Expert', 3, ''], ['fr', 'lea', 'Léa', 3, 'Quels chantiers dépassent le budget ?'],
    ['pt', 'lea', 'Léa', 3, ''], ['fr', 'alfredo', 'Alfredo', 3, 'Relancer un devis envoyé'], ['pt', 'alfredo', 'Alfredo', 3, ''],
    ['fr', 'tempo', 'Tempo', 3, 'Planning de la semaine'], ['pt', 'tempo', 'Tempo', 3, ''],
  ] as const)('%s, %s : son nom, son portrait et ses questions, envoyées au clic', async (locale, agent, nom, combien, premiere) => {
    m.locale = locale
    await ouvrir(agent)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(nom)
    const proposees = [...document.querySelectorAll('.agt-q')]
    expect(proposees).toHaveLength(combien)
    if (premiere) expect(proposees[0].textContent).toBe(premiere)
    const question = proposees[1].textContent
    await act(async () => { fireEvent.click(proposees[1]) })
    expect(questions).toEqual([{ agent, message: question, locale }])
    expect(bulles()[0]).toBe(propre(question))
  })

  it('les questions de Max suivent le pays de la société, pas la langue', async () => {
    const { unmount } = await ouvrir('max', { pays: 'FR' })
    const enFrance = document.querySelector('.agt-sug')!.textContent
    unmount()
    await ouvrir('max', { pays: 'PT' })
    expect(document.querySelector('.agt-sug')!.textContent).not.toBe(enFrance)
  })
})

describe('question et réponse', () => {
  it('points d’attente, puis réponse mise en forme ; l’échange précédent part avec la question suivante', async () => {
    const attendue = retenue()
    repondre = () => attendue.promesse
    await ouvrir()
    await demander('  Bonjour  ')
    expect(questions).toEqual([{ agent: 'fixy', message: 'Bonjour', locale: 'fr' }])
    expect(champ().value).toBe('')
    expect(bulles()).toEqual(['Bonjour', 'Fixy écrit…'])
    await act(async () => { attendue.finir(dire('## Bilan\n\n**Deux** points :\n\n- un\n- deux\n\n| Lot | Montant |\n|---|---|\n| A | 10 € |')()) })
    const reponse = fil().querySelectorAll('.agt-b')[1]
    expect(within(reponse as HTMLElement).getByRole('heading', { level: 2 }).textContent).toBe('Bilan')
    expect([...reponse.querySelectorAll('ul.agt-ul li')].map((li) => li.textContent)).toEqual(['un', 'deux'])
    expect(reponse.querySelector('table.agt-tb td.num')?.textContent).toBe('10 €')
    expect(reponse.querySelector('strong, b')?.textContent).toBe('Deux')
    repondre = dire('Suite.')
    await demander('Et ensuite ?')
    expect(questions[1].conversation_history).toEqual([
      { role: 'user', content: 'Bonjour' }, { role: 'assistant', content: expect.stringContaining('## Bilan') },
    ])
  })

  it('une balise écrite par l’IA reste du texte, et une adresse n’est pas cliquable', async () => {
    repondre = dire('<img src=x onerror=alert(1)> [ici](https://exemple.test)')
    await ouvrir()
    await demander('Bonjour')
    const reponse = fil().querySelectorAll('.agt-b')[1]
    expect(reponse.querySelector('img, a')).toBeNull()
    expect(reponse.textContent).toContain('<img')
  })

  it('une question à la fois ; ce qui est tapé pendant l’attente reste dans le champ', async () => {
    const attendue = retenue()
    repondre = () => attendue.promesse
    await ouvrir()
    await demander('Une')
    expect(bouton('Envoyer').getAttribute('aria-disabled')).toBe('true')
    await demander('Deux')
    expect(questions).toHaveLength(1)
    expect(champ().value).toBe('Deux')
    await act(async () => { attendue.finir(dire('Réponse.')()) })
    expect(champ().value).toBe('Deux')
    expect(bouton('Envoyer').getAttribute('aria-disabled')).toBe('false')
  })

  it('rien de tapé : rien ne part, le champ prend le focus', async () => {
    await ouvrir()
    await demander('   ')
    expect(questions).toHaveLength(0)
    expect(document.activeElement).toBe(champ())
  })

  it.each([['fr', /4\s001 caractères, 4\s000 au plus/], ['pt', /4\s?001 caracteres, o máximo é 4\s?000/]])('%s : au-delà de la limite, dit avant l’envoi ; à la limite, la question part', async (locale, phrase) => {
    m.locale = locale
    await ouvrir()
    await demander('a'.repeat(4001))
    expect(questions).toHaveLength(0)
    expect(screen.getByRole('alert').textContent).toMatch(phrase)
    await demander('a'.repeat(4000))
    expect(questions).toHaveLength(1)
  })

  it.each([
    ['fr', 429, 'attendez une minute'], ['pt', 429, 'aguarde um minuto'], ['fr', 403, "n'a pas accès aux agents IA"], ['pt', 401, 'não tem acesso aos agentes IA'],
    ['fr', 503, "une erreur s'est produite"], ['pt', 500, 'ocorreu um erro'],
  ])('%s, refus %i : « %s », hors de l’historique', async (locale, statut, phrase) => {
    m.locale = locale
    repondre = refuser(statut, { error: 'détail interne' })
    await ouvrir()
    await demander('Une')
    expect(fil().querySelector('.agt-al')?.textContent).toContain(phrase)
    expect(fil().textContent).not.toContain('détail interne')
    repondre = dire('Me revoilà.')
    await demander('Deux')
    expect(questions[1].conversation_history).toEqual([{ role: 'user', content: 'Une' }])
  })

  it('écran quitté pendant l’attente : la réponse est là au retour, le brouillon aussi, et jamais dans le navigateur', async () => {
    const attendue = retenue()
    repondre = () => attendue.promesse
    const { unmount } = await ouvrir('tempo')
    await demander('Qui travaille demain ?')
    taper('Et après-dem')
    unmount()
    await act(async () => { attendue.finir(dire('Une équipe.')()) })
    await ouvrir('tempo')
    expect(bulles()).toEqual(['Qui travaille demain ?', 'Une équipe.'])
    expect(champ().value).toBe('Et après-dem')
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('travaille')
  })
})

describe('largeur de la fenêtre', () => {
  afterEach(() => { window.innerWidth = 1024 })

  it('avis « rien n’est enregistré » : sous la liste au large, en tête de la conversation sinon, même quand on tourne la tablette', async () => {
    await ouvrir()
    await demander('Une')
    const ou = () => [...document.querySelectorAll('.agt-vz')].map((avis) => (avis.closest('.agt-side') ? 'liste' : 'conversation'))
    expect(ou()).toEqual(['liste'])
    window.innerWidth = 768
    fireEvent(window, new Event('resize'))
    expect(ou()).toEqual(['conversation'])
  })
})

describe('liste des conversations', () => {
  it('nouvelle conversation, retour à l’ancienne, et la réponse tardive dans la sienne', async () => {
    const attendue = retenue()
    repondre = () => attendue.promesse
    await ouvrir()
    expect(listees()).toEqual([['Nouvelle conversation', 'maintenant']])
    await demander('Première question')
    fireEvent.click(document.querySelector('.agt-new')!)
    expect(document.querySelector('.agt-ola')).not.toBeNull()
    expect(listees()).toEqual([['Nouvelle conversation', 'maintenant'], ['Première question', '1 question · maintenant']])
    fireEvent.click(document.querySelector('.agt-new')!)
    expect(listees()).toHaveLength(2)
    await act(async () => { attendue.finir(dire('En retard.')()) })
    expect(document.querySelector('.agt-ola')).not.toBeNull()
    fireEvent.click(bouton(/Première question/))
    expect(bulles()).toEqual(['Première question', 'En retard.'])
    expect(bouton(/Première question/).getAttribute('aria-current')).toBe('true')
    await demander('Et la suite ?')
    expect(listees()[1]).toEqual(['Première question', '2 questions · maintenant'])
  })

  it('chaque agent a les siennes', async () => {
    const { rerender } = await ouvrir('fixy')
    await demander('Pour Fixy')
    rerender(element('lea'))
    expect(listees()).toEqual([['Nouvelle conversation', 'maintenant']])
  })

  it('un autre compte connecté dans la même page ne lit rien du précédent', async () => {
    const { unmount } = await ouvrir()
    await demander('Privé')
    unmount()
    m.compte = 'compte-2'
    await ouvrir()
    expect(document.body.textContent).not.toContain('Privé')
  })

  it.each([['fr', 'Masquer les conversations', 'Afficher les conversations'], ['pt', 'Ocultar as conversas', 'Mostrar as conversas']])('%s : la liste se masque et revient', async (locale, masquer, afficher) => {
    m.locale = locale
    await ouvrir()
    fireEvent.click(bouton(masquer))
    expect(document.querySelector('.agt-side')).toBeNull()
    fireEvent.click(bouton(afficher))
    expect(document.querySelector('.agt-side')).not.toBeNull()
  })
})

describe('chantier proposé par Fixy', () => {
  const PROPOSE = { titre: 'Toiture', client: 'Client A', budget: 1200, dateDebut: '2030-05-02' }
  const proposer = async (propose: Corps = PROPOSE, plus: Partial<Props> = {}) => {
    repondre = dire('Voici le chantier.', propose)
    const vue = await ouvrir('fixy', plus)
    await demander('Crée un chantier')
    return vue
  }

  it('la carte passe à une colonne avant que ses champs n’en sortent', async () => {
    window.innerWidth = 1080
    await proposer()
    const champs = () => document.querySelector<HTMLElement>('.agt-cg')?.style.gridTemplateColumns
    expect(champs()).toContain('auto-fit')
    window.innerWidth = 390
    fireEvent(window, new Event('resize'))
    expect(champs()).toBe('')
    window.innerWidth = 1024
  })
  const saisir = (libelle: string, valeur: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } })
  const confirmer = async () => { await act(async () => { fireEvent.click(bouton('Confirmer')) }) }
  const lireLaCarte = () => [...document.querySelectorAll<HTMLInputElement>('.agt-cf :is(input, textarea)')].map(({ name, value }) => [name, value])

  it('neuf champs, remplis de ce que Fixy a compris ; ce qu’il n’a pas compris reste vide', async () => {
    await proposer()
    expect(lireLaCarte()).toEqual([
      ['titre', 'Toiture'], ['client', 'Client A'], ['adresse', ''], ['ville', ''], ['codePostal', ''], ['dateDebut', '2030-05-02'], ['dateFin', ''], ['budget', '1200'], ['description', ''],
    ])
    expect(chantiers).toHaveLength(0)
  })

  it('confirmé après correction : un seul envoi malgré deux clics, puis le chemin vers ce chantier', async () => {
    const ouvrirChantier = vi.fn()
    const attendue = retenue()
    enregistrer = () => attendue.promesse
    await proposer(PROPOSE, { ouvrirChantier })
    saisir('Localité', 'Lyon')
    saisir('Budget', '')
    await confirmer()
    await confirmer()
    expect(chantiers).toHaveLength(1)
    const { data } = chantiers[0] as { data: Corps }
    expect(data).toMatchObject({ titre: 'Toiture', client: 'Client A', ville: 'Lyon', date_debut: '2030-05-02' })
    expect(data.budget ?? null).toBeNull()
    expect(screen.getByLabelText<HTMLInputElement>('Localité').readOnly).toBe(true)
    await act(async () => { attendue.finir(Response.json({ row: { id: 'ch-9' } }, { status: 201 })) })
    const creee = document.querySelector<HTMLElement>('.agt-card.ok')
    expect(creee?.textContent).toContain('«\u00a0Toiture')
    expect(creee?.style.overflowWrap).toBe('anywhere')
    expect(m.succes).toHaveBeenCalledWith('Chantier créé par Fixy')
    fireEvent.click(screen.getByRole('link', { name: 'Voir dans Chantiers' }))
    expect(ouvrirChantier).toHaveBeenCalledWith('ch-9')
    // Fixy sait que le chantier existe : il ne le propose pas de nouveau.
    await demander('Merci')
    expect(JSON.stringify(questions[1].conversation_history)).toContain('Toiture')
  })

  it('écran quitté pendant l’envoi : l’issue est annoncée, et la carte la montre au retour', async () => {
    const attendue = retenue()
    enregistrer = () => attendue.promesse
    const { unmount } = await proposer()
    await confirmer()
    unmount()
    await act(async () => { attendue.finir(Response.json({ row: { id: 'ch-9' } }, { status: 201 })) })
    await waitFor(() => expect(m.succes).toHaveBeenCalledTimes(1))
    await ouvrir()
    expect(document.querySelector('.agt-card.ok')).not.toBeNull()
  })

  it.each([
    ['fr', 'Chantier *', '  ', 'titre', 'Indiquez le nom du chantier.'], ['fr', 'Fin', '2030-05-01', 'dateFin', 'La date de fin est avant la date de début.'],
    ['fr', 'Budget', '-3', 'budget', 'Montant illisible'], ['fr', 'Fin', '0030-05-03', 'dateFin', 'Cette date est incomplète'], ['pt', 'Obra *', '', 'titre', 'Indique o nome da obra.'], ['pt', 'Fim', '2030-05-01', 'dateFin', 'A data de fim é anterior'],
  ])('%s, « %s » à corriger : dit en rouge, focus dessus, rien ne part', async (locale, libelle, valeur, nom, phrase) => {
    m.locale = locale
    await proposer()
    saisir(libelle, valeur)
    await act(async () => { fireEvent.click(bouton(locale === 'pt' ? 'Confirmar' : 'Confirmer')) })
    expect(chantiers).toHaveLength(0)
    expect(screen.getByRole('alert').textContent).toContain(phrase)
    expect((document.activeElement as HTMLInputElement).name).toBe(nom)
    expect(document.activeElement?.getAttribute('aria-invalid')).toBe('true')
    saisir(libelle, 'corrigé')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('refus du serveur : sa raison dans la carte, qui garde les champs et se confirme de nouveau', async () => {
    enregistrer = refuser(400, { error: 'Valeur refusée.' })
    await proposer()
    saisir('Localité', 'Lyon')
    await confirmer()
    expect(screen.getByRole('alert').textContent).toBe('Valeur refusée.')
    expect(screen.getByLabelText<HTMLInputElement>('Localité').value).toBe('Lyon')
    enregistrer = () => Response.json({ row: { id: 'ch-9' } }, { status: 201 })
    await confirmer()
    expect(chantiers).toHaveLength(2)
    expect(document.querySelector('.agt-card.ok')).not.toBeNull()
  })

  it.each([['coupure', () => Promise.reject(new Error('réseau'))], ['panne du serveur', refuser(502)], ['acceptée, sans le chantier dans la réponse', () => Response.json({}, { status: 201 })]])('%s : il est peut-être créé, on le dit avant un second essai', async (_cas, issue) => {
    enregistrer = issue
    await proposer()
    await confirmer()
    const phrase = screen.getByRole('alert').textContent
    expect(phrase).toContain("regardez d'abord dans l'écran Chantiers")
    // La raison générale dit « Réessayez » : suivie telle quelle, elle créerait le chantier deux fois.
    expect(phrase).not.toContain('Réessayez')
  })

  it.each([['fr', 'Ignorer', "Création ignorée. Rien n'a été créé."], ['pt', 'Ignorar', 'Criação ignorada. Nada foi criado.']])('%s : ignorée, rien n’est créé', async (locale, geste, phrase) => {
    m.locale = locale
    await proposer()
    fireEvent.click(bouton(geste))
    expect(document.querySelector('.agt-card')?.textContent).toBe(phrase)
    expect(chantiers).toHaveLength(0)
  })

  it('une proposition sans nom, ou d’un autre type : aucune carte', async () => {
    await proposer({ client: 'Client A' })
    expect(document.querySelector('.agt-card')).toBeNull()
  })

  it('clients proposés au compte qui ouvre l’écran Clients, à personne d’autre', async () => {
    m.clients = [{ name: 'Client B' }]
    const { unmount } = await proposer()
    expect([...document.querySelectorAll('datalist option')].map((o) => o.getAttribute('value'))).toEqual(['Client B'])
    unmount()
    artisan = { ...artisan, id: 'fiche-sans-clients' }
    await proposer(PROPOSE, { droits: ferme({ ecrans: ['clients'] }) })
    expect(document.querySelectorAll('datalist option')).toHaveLength(0)
  })
})

describe('sous une réponse', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('un bouton par écran cité qui est au menu du compte, sous le nom du menu ; un agent n’en est pas un', async () => {
    repondre = dire('Je suis **Max Expert**. Ouvrez **Prestations**, puis **Factures**, puis **Planification Gantt**.')
    const aller = vi.fn()
    await ouvrir('lea', { aller })
    await demander('Où ?')
    const liens = [...fil().querySelectorAll('a.agt-go')]
    expect(liens.map(({ textContent }) => textContent)).toEqual(['Prestations', 'Planning Gantt'])
    fireEvent.click(liens[0])
    expect(aller).toHaveBeenCalledWith('prestations')
  })

  it.each([['fr', 'Note · validez ces chiffres avec votre expert-comptable.'], ['pt', 'Nota · valide estes números com o seu contabilista certificado.']])('%s : la note de Léa sous sa réponse, pas sous une panne', async (locale, note) => {
    m.locale = locale
    await ouvrir('lea')
    await demander('Une')
    expect(propre(fil().querySelector('.agt-ver')?.textContent)).toBe(note)
    repondre = refuser(503)
    await demander('Deux')
    expect(fil().querySelectorAll('.agt-ver')).toHaveLength(1)
  })

  it('« À vérifier » de Max finit la réponse, sous les écrans cités ; un autre agent n’a pas ce bandeau', async () => {
    repondre = dire('Voir **Chantiers**.\n\n**À vérifier :** le texte officiel.')
    await ouvrir('max')
    await demander('Une')
    const suite = [...fil().querySelectorAll('.agt-b')[1].children].map(({ className }) => className)
    expect(suite).toEqual(['', 'agt-go', 'agt-ver', 'agt-cb'])
    cleanup()
    await ouvrir('tempo')
    await demander('Une')
    expect(fil().querySelector('.agt-ver')).toBeNull()
  })

  it('« À vérifier » suivi d’une liste : des puces, pas des tirets', async () => {
    repondre = dire('Réponse.\n\n**À vérifier**\n- un article\n- un décret')
    await ouvrir('max')
    await demander('Une')
    expect([...fil().querySelectorAll('.agt-ver li')].map(({ textContent }) => textContent)).toEqual(['un article', 'un décret'])
  })

  it('des étapes coupées par leurs détails gardent leur numéro', async () => {
    repondre = dire('1. Relire\n- le contrat\n2. Attendre\n3. Signer\n\n4. Relire')
    await ouvrir('max')
    await demander('Une')
    expect([...fil().querySelectorAll('ol')].map((liste) => [liste.start, liste.children.length])).toEqual([[1, 1], [2, 2], [4, 1]])
  })

  const copie = (issue: () => Promise<void>) => {
    const writeText = vi.fn(issue)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    return writeText
  }
  it('l’e-mail d’Alfredo se copie sans sa mise en forme ; « Copié » n’est dit que si c’est fait', async () => {
    repondre = dire('Voici :\n\n**Objet :** Visite\n\nBonjour **Madame**,')
    await ouvrir('alfredo')
    await demander('Écris')
    const reussie = copie(async () => {})
    await act(async () => { fireEvent.click(bouton('Copier')) })
    expect(reussie).toHaveBeenCalledWith('Objet : Visite\n\nBonjour Madame,')
    expect(m.succes).toHaveBeenCalledWith('Texte copié')
    m.succes.mockClear()
    copie(async () => { throw new Error('refusé') })
    await act(async () => { fireEvent.click(bouton('Copier')) })
    expect(m.succes).not.toHaveBeenCalled()
    expect(m.erreur).toHaveBeenCalledWith('Impossible de copier')
  })

  it('une réponse ordinaire se copie entière', async () => {
    m.locale = 'pt'
    repondre = dire('Olá,\n\n- um')
    await ouvrir('tempo')
    await demander('Oi')
    const reussie = copie(async () => {})
    await act(async () => { fireEvent.click(bouton('Copiar a resposta')) })
    expect(reussie).toHaveBeenCalledWith(expect.stringMatching(/^Olá,\n\n[-•] um$/))
    expect(m.succes).toHaveBeenCalledWith('Texto copiado')
  })
})
