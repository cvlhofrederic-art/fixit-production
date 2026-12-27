/**
 * Écran Portail du client du design final d'une société BTP (components/dashboard/final/portal-cliente), monté avec sa vraie
 * logique : seuls le serveur et la lecture des chantiers sont simulés. Le portail n'existe pas encore : rien ne doit faire
 * croire le contraire, et la copie des clients vers la Base clients ne perd ni n'écrase aucune fiche. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  obras: [] as unknown[], enLecture: false, enEchec: false, coupees: false, comptes: [] as unknown[], relire: vi.fn(), serveur: vi.fn(), erreur: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: etat.erreur } }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: () => ({ items: etat.obras, loading: etat.enLecture, error: etat.enEchec ? 'Erreur de chargement' : null, coupee: etat.coupees, refresh: etat.relire }),
}))

import PortalClienteFinal from '@/components/dashboard/final/portal-cliente/PortalClienteFinal'
import { LanguageProvider } from '@/lib/i18n/context'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'
import { bulles, ferme, indicateurs, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

type Props = Parameters<typeof PortalClienteFinal>[0]
type Langue = 'fr' | 'pt'
type Fiche = Record<string, unknown>

const CLE = 'fixit_manual_clients_fiche-1'
const obra = (rang: number, client: unknown, champs: Fiche = {}): Fiche => ({
  id: `o${rang}`, client, titre: `Pintura ${rang}`, statut: 'En cours', adresse: `Rua do Ensaio ${rang}`, codePostal: '1000-001', ville: 'Lisboa',
  dateDebut: '2030-01-02', dateFin: '2030-02-03', budget: '1000', created_at: `2026-0${rang}-01T09:00:00Z`, ...champs,
})
const CHANTIERS = [
  obra(1, 'Zélia Exemplo', { titre: 'Pintura · Porto' }), obra(2, 'Alfa Teste, Lda', { statut: 'Terminé', budget: '500.5', dateFin: '' }),
  obra(3, 'zélia exemplo ', { statut: 'En attente', budget: '' }), obra(4, 'Só Anulada', { statut: 'Annulé' }), obra(5, 'Condomínio Beta', { budget: '', dateDebut: '', dateFin: '' }),
  obra(6, ''),
]
const FICHES: Fiche[] = [
  { id: 'f1', name: 'Alfa Teste, Lda', type: 'societe', phone: '910 000 001', mainAddressLabel: 'Siège social', street: 'Rua da Sede 9', postalCode: '4000-001', city: 'Porto', country: 'Portugal', autre: 'gardé' },
  { id: 'f2', name: 'Condomínio Beta', type: 'syndic', email: 'beta@exemplo.example' },
]

const ranger = (...fiches: unknown[]) => localStorage.setItem(CLE, JSON.stringify(fiches))
const rangees = (): Fiche[] => JSON.parse(localStorage.getItem(CLE) ?? '[]')
const nomsRanges = () => rangees().map(({ name }) => name)
const attendre = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })

function element(langue: Langue, plus: Partial<Props>) {
  const props = {
    artisan: { id: 'fiche-1', user_id: 'compte-1', language: 'pt' } as unknown as Props['artisan'], droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), ouvrirChantier: vi.fn(), ...plus,
  }
  return { props, vue: <LanguageProvider initialLocale={langue}><PortalClienteFinal {...props} /></LanguageProvider> }
}
async function ouvrir(langue: Langue = 'pt', plus: Partial<Props> = {}) {
  const { props, vue } = element(langue, plus)
  const rendu = render(vue)
  await attendre()
  return { ...rendu, props }
}
const nom = (texte: string) => screen.getByRole('button', { name: texte })
const deplier = (texte: string) => act(async () => { fireEvent.click(nom(texte)) })
const lignes = (container: HTMLElement) => [...container.querySelectorAll('.pt-h')].map((e) => [...e.querySelectorAll('b, small, .bdg')].map((c) => propre(c.textContent)).join(' | '))
const detail = (container: HTMLElement) => [...container.querySelectorAll('.pt-d dl > div, .pt-d .cl-h')]
  .map((e) => [...e.querySelectorAll('dt, dd, b, small, .st')].map((c) => propre(c.textContent)).join(' | '))

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ now: new Date(2030, 0, 16, 10, 0) })
  Object.assign(etat, { obras: CHANTIERS, enLecture: false, enEchec: false, coupees: false, comptes: [] })
  etat.serveur.mockImplementation(async () => ({ ok: true, json: async () => ({ clients: etat.comptes }) }))
  vi.stubGlobal('fetch', etat.serveur)
  ranger(...FICHES)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('un portail qui n’est pas encore ouvert', () => {
  it.each([
    ['fr', 'Portail du client', 'Bientôt', "Le portail n'est pas encore ouvert : vos clients ne voient rien pour l'instant."],
    ['pt', 'Portal do cliente', 'Brevemente', 'O portal ainda não está aberto: os seus clientes não veem nada por agora.'],
  ] as const)('%s : dit dès l’en-tête, sans interrupteur, invitation, lien à copier ni aperçu', async (langue, titre, etiquette, phrase) => {
    localStorage.setItem('fixit_portal_states_fiche-1', JSON.stringify({ 'Alfa Teste, Lda': true }))
    const { container } = await ouvrir(langue)
    expect(screen.getByRole('heading', { level: 1, name: titre })).toBeInTheDocument()
    expect(screen.getByText(etiquette)).toHaveClass('tag')
    expect(screen.getByText(phrase)).toHaveClass('sub')
    await deplier('Alfa Teste, Lda')
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    // Les seuls boutons : le nom de chaque client et ses chantiers.
    expect(screen.getAllByRole('button').filter((e) => !e.matches('.pt-h b, .cl-h'))).toHaveLength(0)
    // L'ancienne marque « portail actif » ne compte pas : personne n'a d'accès. Elle reste où elle est.
    expect(indicateurs(container)[0]).toContain(' 0/3 ')
    expect(localStorage.getItem('fixit_portal_states_fiche-1')).toBe('{"Alfa Teste, Lda":true}')
  })

  it.each([
    ['fr', ['CE QUE VERRA LE CLIENT', 'COMMENT ÇA MARCHERA'], ['Vous activerez', 'Vous lui enverrez', 'Le client consultera']],
    ['pt', ['O QUE O CLIENTE VERÁ', 'COMO VAI FUNCIONAR'], ['Vai ativar', 'Vai enviar-lhe', 'O cliente vai consultar']],
  ] as const)('%s : ce qu’il apportera est écrit au futur', async (langue, titres, etapes) => {
    const { container } = await ouvrir(langue)
    const cartes = [...container.querySelectorAll('.pt-txt > article')]
    expect(cartes.map((carte) => carte.querySelector('h2')?.textContent)).toEqual(titres)
    expect(cartes[0].querySelectorAll('ul > li')).toHaveLength(4)
    expect([...cartes[1].querySelectorAll('ol > li p')].map((p, i) => p.textContent?.startsWith(etapes[i]))).toEqual([true, true, true])
  })

  it('aucun mot français en portugais', async () => {
    const { container } = await ouvrir('pt')
    await deplier('Zélia Exemplo')
    expect(paroles(container).filter((texte) => /\b(client|chantiers?|portail|aucune?|en cours|téléphone|adresse)\b/i.test(texte))).toEqual([])
  })
})

describe('les indicateurs', () => {
  it.each([
    ['fr', ['Portails actifs 0/3 clients avec un accès', 'Avec un chantier en cours 2 3 chantiers en cours', 'Documents visibles 0 dans les portails actifs', 'Dernière consultation — aucune consultation']],
    ['pt', ['Portais ativos 0/3 clientes com acesso', 'Com obra em curso 2 3 obras em curso', 'Documentos visíveis 0 nos portais ativos', 'Última consulta — nenhuma consulta']],
  ] as const)('%s : les clients des chantiers non annulés, tous les chantiers en cours même sans client, et aucune activité inventée', async (langue, attendus) => {
    const { container } = await ouvrir(langue)
    expect(indicateurs(container)).toEqual(attendus)
  })

  it('leurs infobulles nomment les clients, et les sept derniers jours', async () => {
    const { container } = await ouvrir('fr')
    poserLesMiniGraphiques()
    const cartes = container.querySelectorAll('.kpi')
    expect(bulles(cartes[0])).toEqual([['c-n', 'Condomínio Beta · sans accès'], ['c-n', 'Zélia Exemplo · sans accès'], ['c-n', 'Alfa Teste, Lda · sans accès']])
    expect(bulles(cartes[1])).toEqual([['c-y', 'Condomínio Beta · CH-005'], ['c-y', 'Zélia Exemplo · CH-001']])
    const jours = bulles(cartes[3]).map(([, texte]) => texte)
    expect(jours).toHaveLength(7)
    expect([jours[0], jours[6]]).toEqual(['Jeu 10/01 · aucune', 'Mer 16/01 · aucune'])
  })

  it.each([['fr', '0 chantier en cours'], ['pt', '0 obras em curso']] as const)('%s : aucun chantier, des zéros vrais et une liste qui le dit', async (langue, legende) => {
    etat.obras = []
    const { container } = await ouvrir(langue)
    expect(indicateurs(container)[1]).toContain(legende)
    expect(container.querySelector('.kpi-de')).toBeNull()
    expect(screen.getByText(langue === 'pt' ? 'Ainda não há clientes com obras' : 'Pas encore de clients avec des chantiers')).toBeInTheDocument()
    expect(screen.getByText(langue === 'pt' ? 'Os seus clientes (0)' : 'Vos clients (0)')).toBeInTheDocument()
    expect(rangees()).toEqual(FICHES)
  })
})

describe('les clients', () => {
  it.each([
    ['fr', ['Alfa Teste, Lda | 1 chantier · 500,50 € | Entreprise', 'Condomínio Beta | 1 chantier | Administration', 'Zélia Exemplo | 2 chantiers · 1 000 € | Particulier'], 'Vos clients (3)'],
    ['pt', ['Alfa Teste, Lda | 1 obra · 500,50 € | Empresa', 'Condomínio Beta | 1 obra | Administração', 'Zélia Exemplo | 2 obras · 1 000 € | Particular'], 'Os seus clientes (3)'],
  ] as const)('%s : par ordre alphabétique, avec le type de leur fiche ; un nom écrit de deux façons est un seul client', async (langue, attendues, titre) => {
    const { container } = await ouvrir(langue)
    expect(lignes(container)).toEqual(attendues)
    expect(screen.getByRole('heading', { name: titre })).toBeInTheDocument()
  })

  it.each([
    ['fr', ['Téléphone | 910 000 001', 'E-mail | —', 'Siège social | Rua da Sede 9, 4000-001 Porto', 'CH-002 · Pintura 2 | Rua do Ensaio 2, Lisboa · début 02/01/2030 · 500,50 € | Terminé']],
    ['pt', ['Telefone | 910 000 001', 'Email | —', 'Sede social | Rua da Sede 9, 4000-001 Porto', 'CH-002 · Pintura 2 | Rua do Ensaio 2, Lisboa · início 02/01/2030 · 500,50 € | Concluída']],
  ] as const)('%s : la ligne dépliée montre les contacts de la fiche et les chantiers', async (langue, attendu) => {
    const { container } = await ouvrir(langue)
    await deplier('Alfa Teste, Lda')
    expect(detail(container)).toEqual(attendu)
    // L'adresse entière, code postal compris, se lit au survol.
    expect(container.querySelector('.cl-h small')).toHaveAttribute('title', 'Rua do Ensaio 2, 1000-001 Lisboa')
  })

  it('les chantiers annulés n’y sont pas ; sans date ni montant, rien n’est inventé', async () => {
    const { container } = await ouvrir('pt')
    await deplier('Zélia Exemplo')
    expect(detail(container).slice(3)).toEqual([
      'CH-001 · Pintura | Rua do Ensaio 1, Lisboa · 02/01/2030 a 03/02/2030 · 1 000 € | Em curso',
      'CH-003 · Pintura 3 | Rua do Ensaio 3, Lisboa · 02/01/2030 a 03/02/2030 | Pendente',
    ])
    await deplier('Condomínio Beta')
    expect(detail(container)).toEqual([
      'Telefone | —', 'Email | beta@exemplo.example', 'Morada principal | —', 'CH-005 · Pintura 5 | Rua do Ensaio 5, Lisboa | Em curso',
    ])
  })

  it('un clic sur la ligne, Entrée ou Espace sur le nom la déplient et la replient, une à la fois', async () => {
    const { container } = await ouvrir('fr')
    const [premiere] = container.querySelectorAll('.pt-h')
    fireEvent.click(premiere)
    expect(nom('Alfa Teste, Lda')).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(nom('Zélia Exemplo'), { key: 'Enter' })
    expect(container.querySelectorAll('.pt-d')).toHaveLength(1)
    expect(nom('Alfa Teste, Lda')).toHaveAttribute('aria-expanded', 'false')
    fireEvent.keyDown(nom('Zélia Exemplo'), { key: ' ' })
    expect(container.querySelectorAll('.pt-d')).toHaveLength(0)
  })

  it('un chantier s’ouvre au clic et au clavier, une seule fois pour un double clic', async () => {
    const { container, props } = await ouvrir('fr')
    await deplier('Alfa Teste, Lda')
    const chantier = within(container.querySelector('.pt-d') as HTMLElement).getByRole('button')
    fireEvent.click(chantier, { detail: 1 })
    fireEvent.click(chantier, { detail: 2 })
    expect(props.ouvrirChantier).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(chantier, { key: 'Enter' })
    expect(props.ouvrirChantier).toHaveBeenCalledTimes(2)
    expect(props.ouvrirChantier).toHaveBeenLastCalledWith('o2')
    // La ligne du client, elle, reste dépliée.
    expect(container.querySelectorAll('.pt-d')).toHaveLength(1)
  })

  it('sans accès à l’écran Chantiers, un chantier n’est pas un bouton', async () => {
    const { container } = await ouvrir('fr', { ouvrirChantier: undefined })
    await deplier('Alfa Teste, Lda')
    expect(within(container.querySelector('.pt-d') as HTMLElement).queryAllByRole('button')).toHaveLength(0)
  })

  it('un client parti de la liste ne revient pas déplié', async () => {
    const { container, rerender, props } = await ouvrir('fr')
    await deplier('Alfa Teste, Lda')
    const montrer = async (obras: unknown[]) => {
      etat.obras = obras
      rerender(element('fr', props).vue)
      await attendre()
    }
    await montrer([CHANTIERS[0]])
    await montrer(CHANTIERS)
    expect(lignes(container)).toHaveLength(3)
    expect(container.querySelectorAll('.pt-d')).toHaveLength(0)
  })

  it('ce que la fiche saisie ne dit pas, le compte Vitfix du même nom le complète', async () => {
    etat.comptes = [{ id: 'c1', name: 'condomínio beta', source: 'auth', phone: '910 000 005', email: 'autre@exemplo.example', address: 'Rua da Conta 1' }]
    const { container } = await ouvrir('fr')
    await deplier('Condomínio Beta')
    expect(detail(container).slice(0, 3)).toEqual(['Téléphone | 910 000 005', 'E-mail | beta@exemplo.example', 'Adresse principale | Rua da Conta 1'])
  })

  it('sans fiche, le type se devine sur le nom', async () => {
    ranger()
    etat.obras = [obra(1, 'Bati SARL'), obra(2, 'Copropriété du Test'), obra(3, 'Ana Teste')]
    const { container } = await ouvrir('fr', { droits: ferme({ ecrans: ['clients'], modules: ['clients'] }) })
    expect(lignes(container).map((ligne) => ligne.split(' | ')[2])).toEqual(['Particulier', 'Entreprise', 'Administration'])
  })

  it('une fiche sans type mais avec un numéro fiscal est une entreprise, comme dans la Base clients', async () => {
    ranger({ id: 'f1', name: 'Zélia Exemplo', siret: '500000000' })
    const { container } = await ouvrir('pt')
    expect(lignes(container)[2]).toBe('Zélia Exemplo | 2 obras · 1 000 € | Empresa')
  })

  it('des lignes abîmées n’arrêtent pas l’écran', async () => {
    ranger(null, 'texte', 12, { id: 'x' }, { name: 910, phone: null }, { name: 'Alfa Teste, Lda', phone: 910000001, email: { a: 1 }, mainAddress: null })
    etat.obras = [obra(1, 'Alfa Teste, Lda', { titre: null, adresse: null, ville: undefined, codePostal: null, budget: 'abc', dateDebut: 'x', statut: 'Inconnu' }), obra(2, 910), obra(3, null), obra(4, {})]
    const { container } = await ouvrir('fr')
    expect(lignes(container)).toEqual(['910 | 1 chantier · 1 000 € | Particulier', 'Alfa Teste, Lda | 1 chantier | Particulier'])
    await deplier('Alfa Teste, Lda')
    expect(detail(container)).toEqual(['Téléphone | 910000001', 'E-mail | —', 'Adresse principale | —', 'CH-001 · Chantier | fin 03/02/2030 | En attente'])
    // Rien de ce qui était rangé n'est retiré, et aucun des deux clients n'y est ajouté une seconde fois.
    expect(rangees()).toHaveLength(6)
  })
})

describe('ce qui n’est pas lu, pas permis ou coupé', () => {
  it.each([['fr', "Pas d'accès"], ['pt', 'Sem acesso']] as const)('%s : sans la liste des chantiers, « %s », jamais « 0 client »', async (langue, phrase) => {
    const { container } = await ouvrir(langue, { droits: ferme({ modules: ['chantiers'] }) })
    expect(indicateurs(container).slice(0, 2).map((texte) => texte.endsWith(`— ${phrase}`))).toEqual([true, true])
    expect(container.querySelector('.tcard')).toHaveTextContent(new RegExp(`^${langue === 'pt' ? 'Os seus clientes' : 'Vos clients'}${phrase}$`))
    expect(lignes(container)).toEqual([])
    expect(container.querySelector('.kpi-de')).toBeNull()
    expect(rangees()).toEqual(FICHES)
  })

  it.each([['fr', 'Non chargé', 'Réessayer'], ['pt', 'Não carregado', 'Tentar novamente']] as const)('%s : liste non lue, « %s » et un bouton qui relit', async (langue, phrase, relancer) => {
    Object.assign(etat, { obras: [], enEchec: true })
    const { container } = await ouvrir(langue)
    expect(indicateurs(container)[0]).toContain(`— ${phrase}`)
    expect(container.querySelector('.tcard h2')).toHaveTextContent(/[^)]$/)
    fireEvent.click(screen.getByRole('button', { name: relancer }))
    expect(etat.relire).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['fr', 'Liste incomplète', 'Au moins 2 chantiers'], ['pt', 'Lista incompleta', 'Pelo menos 2 obras'],
  ] as const)('%s : liste coupée, les clients connus sans compteur ni total', async (langue, phrase, auMoins) => {
    etat.coupees = true
    const { container } = await ouvrir(langue)
    expect(indicateurs(container).slice(0, 2).map((texte) => texte.endsWith(`— ${phrase}`))).toEqual([true, true])
    expect(lignes(container)[2]).toMatch(new RegExp(`^Zélia Exemplo \\| ${auMoins} \\| `))
    expect(container.querySelector('.tcard h2')?.textContent).not.toMatch(/\d/)
    expect(container.querySelector('.tcard > .vazio')).toHaveTextContent(phrase)
  })

  it('pendant la lecture, ni chiffre ni liste', async () => {
    etat.enLecture = true
    const { container } = await ouvrir('fr')
    expect(screen.getByRole('status')).toHaveTextContent('Chargement…')
    expect(container.querySelectorAll('.kpi, .pt-l')).toHaveLength(0)
  })

  it('sans la Base clients, les contacts disent « Pas d’accès » et aucun compte n’est demandé au serveur', async () => {
    const { container } = await ouvrir('fr', { droits: ferme({ ecrans: ['clients'], modules: ['clients'] }) })
    await deplier('Alfa Teste, Lda')
    expect(detail(container).slice(0, 3)).toEqual(["Téléphone | Pas d'accès", "E-mail | Pas d'accès", "Adresse principale | Pas d'accès"])
    expect(etat.serveur).not.toHaveBeenCalled()
    expect(rangees()).toEqual(FICHES)
  })

  it('comptes Vitfix non lus : un contact absent est « Non chargé », pas un tiret', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    etat.serveur.mockResolvedValue({ ok: false, status: 500 })
    const { container } = await ouvrir('fr')
    await deplier('Alfa Teste, Lda')
    expect(detail(container).slice(0, 2)).toEqual(['Téléphone | 910 000 001', 'E-mail | Non chargé'])
  })
})

describe('la copie des clients dans la Base clients', () => {
  it('ajoute à la suite ceux qui n’y sont pas, annulés compris, sans toucher aux autres', async () => {
    await ouvrir('pt')
    expect(rangees().slice(0, 2)).toEqual(FICHES)
    expect(rangees().slice(2)).toEqual([
      expect.objectContaining({ name: 'Zélia Exemplo', type: 'particulier', mainAddress: 'Rua do Ensaio 1', mainAddressLabel: 'Domicílio', notes: 'Cliente proveniente das obras (Pintura · Porto, Pintura 3)', source: 'manual' }),
      expect.objectContaining({ name: 'Só Anulada' }),
    ])
    expect(etat.erreur).not.toHaveBeenCalled()
  })

  it('un nom qui ne change que par ses majuscules ou ses espaces n’est pas copié deux fois', async () => {
    ranger(...FICHES, { id: 'f3', name: ' ZÉLIA EXEMPLO' }, { id: 'f4', name: 'só anulada' })
    await ouvrir('pt')
    expect(rangees()).toHaveLength(4)
  })

  it('un compte qui ne modifie pas la Base clients n’y écrit rien', async () => {
    await ouvrir('pt', { droits: ferme({ modules: ['clients'] }) })
    expect(rangees()).toEqual(FICHES)
  })

  it.each([
    ['fr', '[{"name":"Alfa"', 'Liste des clients illisible : les clients des chantiers n’y ont pas été ajoutés.'],
    ['pt', '{"name":"Alfa"}', 'Lista de clientes ilegível: os clientes das obras não foram acrescentados.'],
  ] as const)('%s : liste illisible, laissée telle quelle et dit une fois', async (langue, brut, message) => {
    localStorage.setItem(CLE, brut)
    const { container } = await ouvrir(langue)
    expect(localStorage.getItem(CLE)).toBe(brut)
    expect(etat.erreur).toHaveBeenCalledWith(message, { id: 'portail-client' })
    await deplier('Alfa Teste, Lda')
    expect(detail(container)[0]).toMatch(langue === 'pt' ? /Não carregado$/ : /Non chargé$/)
  })

  it.each([['fr', /^Ce navigateur n'a pas pu enregistrer/], ['pt', /^Este navegador não conseguiu guardar/]] as const)('%s : stockage plein, dit, et la liste d’avant reste', async (langue, message) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    remplirLeStockage()
    await ouvrir(langue)
    expect(etat.erreur).toHaveBeenCalledWith(expect.stringMatching(message), { id: 'portail-client' })
    vi.restoreAllMocks()
    expect(rangees()).toEqual(FICHES)
  })

  it('le compte restauré remplace la liste : la copie se refait sur la liste reçue', async () => {
    const { container } = await ouvrir('fr')
    ranger({ id: 'r1', name: 'Zélia Exemplo', phone: '910 000 009' }, { id: 'r2', name: 'Venue du compte' })
    act(() => { globalThis.dispatchEvent(new Event(EVENEMENT_STOCKAGE_RESTAURE)) })
    expect(nomsRanges()).toEqual(['Zélia Exemplo', 'Venue du compte', 'Alfa Teste, Lda', 'Só Anulada', 'Condomínio Beta'])
    await deplier('Zélia Exemplo')
    expect(detail(container)[0]).toBe('Téléphone | 910 000 009')
  })

  it('une fiche supprimée dans un autre onglet n’est pas remise aussitôt', async () => {
    await ouvrir('fr')
    ranger(FICHES[1])
    act(() => { globalThis.dispatchEvent(new Event('storage')) })
    expect(nomsRanges()).toEqual(['Condomínio Beta'])
  })
})
