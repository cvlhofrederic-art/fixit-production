/**
 * Écran Contrats du design final d'une société BTP (components/dashboard/final/contrats), monté avec sa vraie logique :
 * seules la lecture des sous-traitances et la fabrication du PDF sont simulées. Les règles partagées avec l'écran actuel
 * ont leurs propres tests (contrats, useContrats) ; ici, ce que l'écran montre et fait dans les deux langues.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ sousTraitances: [] as unknown[], enLecture: false, enEchec: false, enregistrer: vi.fn(), succes: vi.fn(), erreur: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, error: etat.erreur } }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: ({ table }: { table: string }) => (
    { items: table === 'dc4' ? etat.sousTraitances : [], loading: etat.enLecture, error: etat.enEchec ? 'Erreur de chargement' : null }),
}))
vi.mock('@/lib/pdf/contrat-generator', () => ({ generateContratPdf: vi.fn() }))

import ContratsFinal from '@/components/dashboard/final/contrats/ContratsFinal'
import { LanguageProvider } from '@/lib/i18n/context'
import { generateContratPdf } from '@/lib/pdf/contrat-generator'
import { bulles, ferme, indicateurs, lignesDuTableau, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

type Props = Parameters<typeof ContratsFinal>[0]
type Langue = 'fr' | 'pt'

const CLE = 'fixit_contrats_fiche-1'
const contrat = (id: string, titre: string, plus: Record<string, string> = {}) => ({
  id: `1700000000${id}`, titre, client: 'Cliente A', type: 'Manutenção', dateDebut: '2026-04-01', dateFin: '', montant: '1200', periodicite: 'Anual',
  statut: 'Ativo', description: '', createdAt: `2026-0${id.slice(-1)}-01T09:00:00.000Z`, ...plus,
})
const sousTraitance = (id: string, entreprise: string, statut: string, montantMarche: number, plus: Record<string, unknown> = {}) => ({
  id: `72000000-0000-4000-9000-000000${id}`, entreprise, chantier: 'Telhado · Rua de Cima', lot: 'Pintura exterior', montantMarche, statut,
  dateAgrement: '', created_at: `2026-0${id.slice(-1)}-15T09:00:00Z`, ...plus,
})
const ranger = (...contrats: unknown[]) => localStorage.setItem(CLE, JSON.stringify(contrats))
const ranges = (): Array<Record<string, string>> => JSON.parse(localStorage.getItem(CLE) ?? '[]')

const ouvrir = (langue: Langue = 'pt', plus: Partial<Props> = {}) => render(
  <LanguageProvider initialLocale={langue}>
    <ContratsFinal {...{
      artisan: { id: 'fiche-1', user_id: 'compte-1', company_name: 'Sociedade Exemplo', language: 'pt' } as unknown as Props['artisan'],
      droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), ...plus,
    }} />
  </LanguageProvider>,
)
/** Colonnes d'une ligne, trouvée par sa référence : [référence et titre, type, parties, montant, dates, statut, action]. */
const ligne = (fin: string) => lignesDuTableau().find(([reference]) => reference?.startsWith(`CTR-${fin}`))!
const bouton = (nom: string) => screen.getByRole('button', { name: nom })
const cliquer = (nom: string) => act(async () => { fireEvent.click(bouton(nom)) })

/** Réponse du serveur : les clients de la société qui ont un compte. */
const comptes = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10, 0) })
  comptes.mockResolvedValue({ ok: true, json: async () => ({ clients: [] }) })
  vi.stubGlobal('fetch', comptes)
  etat.enLecture = false
  etat.enEchec = false
  etat.sousTraitances = [
    sousTraitance('000003', 'Pinturas do Norte', 'en_attente', 3000), sousTraitance('000002', 'Andaimes Exemplo', 'agréé', 1500.5, { lot: '', dateAgrement: '2026-02-20' }),
    sousTraitance('000001', 'Serralharia Exemplo', 'refusé', 0, { created_at: null }),
  ]
  // Le premier a été créé en français : l'écran le montre dans sa langue.
  ranger(
    contrat('000005', 'Manutenção dos telhados', { type: 'Maintenance', statut: 'Actif', periodicite: 'Mensuel', dateFin: '2027-02-10' }),
    contrat('000004', 'Seguro da obra', { type: 'Seguro', client: 'Seguradora Exemplo', dateFin: '2026-12-22', montant: '' }),
  )
  vi.mocked(generateContratPdf).mockResolvedValue({ save: etat.enregistrer } as never)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('ce que montre l’écran', () => {
  it('en portugais : les contrats de l’écran et les sous-traitances, le dernier créé en tête', () => {
    const { container } = ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Contratos' })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent('Contratos de subempreitada, manutenção, conservação')
    expect(indicateurs(container)).toEqual([
      'Contratos ativos 2/5 1 expirado', 'Por tipo 2 Manutenção · 1', 'Em revisão 1 3 000 €', 'Próximo fim 10/02 Manutenção dos telhados',
    ])
    expect(lignesDuTableau()).toEqual([
      ['CTR-000005Manutenção dos telhados', 'Manutenção', 'Cliente ASociedade Exemplo', '1 200 €mensal', '01/04/2026até 10/02/2027', 'Ativo', 'PDF'],
      ['CTR-000004Seguro da obra', 'Seguro', 'Seguradora ExemploSociedade Exemplo', '—', '01/04/2026até 22/12/2026', 'Expirado', 'PDF'],
      ['CTR-000003Subempreitada · Pintura exterior', 'Subempreitada', 'Pinturas do NorteSociedade Exemplo', '3 000 €único', '15/03/2026sem data de fim', 'Em revisão', 'Ver'],
      ['CTR-000002Subempreitada · Telhado', 'Subempreitada', 'Andaimes ExemploSociedade Exemplo', '1 500,50 €único', '20/02/2026sem data de fim', 'Ativo', 'Ver'],
      ['CTR-000001Subempreitada · Pintura exterior', 'Subempreitada', 'Serralharia ExemploSociedade Exemplo', '—', '—sem data de fim', 'Recusado', 'Ver'],
    ])
  })

  it('en français : mêmes chiffres, mots français, même pour un contrat créé en portugais', () => {
    const { container } = ouvrir('fr')
    expect(screen.getByRole('heading', { level: 1, name: 'Contrats' })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent('Contrats de sous-traitance, maintenance, entretien')
    expect(indicateurs(container)).toEqual([
      'Contrats actifs 2/5 1 expiré', 'Par type 2 Maintenance · 1', 'En révision 1 3 000 €', 'Prochaine échéance 10/02 Manutenção dos telhados',
    ])
    expect(within(screen.getByRole('table')).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Réf.', 'Type', 'Parties', 'Montant', 'Date', 'Statut', 'Actions'])
    expect(ligne('000004').slice(1)).toEqual(['Assurance', 'Seguradora ExemploSociedade Exemplo', '—', "01/04/2026jusqu'au 22/12/2026", 'Expiré', 'PDF'])
    expect(ligne('000002').slice(3)).toEqual(['1 500,50 €unique', '20/02/2026sans date de fin', 'Actif', 'Voir'])
    expect(ligne('000001')[5]).toBe('Refusé')
  })

  it('les mini graphiques : une pastille par contrat, une part par type, une barre par sous-traitance, une case par mois', () => {
    poserLesMiniGraphiques()
    const { container } = ouvrir()
    const [actifs, parType, revision, fin] = container.querySelectorAll('.kpi')
    expect(bulles(actifs)).toEqual([
      ['c-g', 'Cliente A · Ativo'], ['c-g', 'Andaimes Exemplo · Ativo'], ['c-a', 'Pinturas do Norte · Em revisão'],
      ['c-r', 'Seguradora Exemplo · Expirado'], ['c-n', 'Serralharia Exemplo · Recusado'],
    ])
    expect(bulles(parType)).toEqual([['c-vx', 'Manutenção · 1 contrato'], ['c-ax', 'Subempreitada · 1 contrato']])
    // Une seule en révision ne fait pas un graphique, ni une seule active à sa place.
    expect(revision.querySelector('.kx')).toBeNull()
    const mois = bulles(fin)
    expect(mois).toHaveLength(12)
    expect(mois.slice(0, 3)).toEqual([[undefined, 'Dezembro 2026 · nenhum'], [undefined, 'Janeiro 2027 · nenhum'], ['c-b', 'Fevereiro 2027 · Manutenção dos telhados']])
  })

  it('plusieurs sous-traitances en révision : une barre pour chacune, à la hauteur de son montant', () => {
    poserLesMiniGraphiques()
    etat.sousTraitances = [sousTraitance('000003', 'Pinturas do Norte', 'en_attente', 3000), sousTraitance('000002', 'Andaimes Exemplo', 'en_attente', 1500.5)]
    const { container } = ouvrir()
    const revision = container.querySelectorAll('.kpi')[2]
    expect(indicateurs(container)[2]).toBe('Em revisão 2 4 500,50 €')
    expect(bulles(revision).map(([, texte]) => texte)).toEqual(['Pinturas do Norte · 3 000 €', 'Andaimes Exemplo · 1 500,50 €'])
    expect(revision.querySelector('.kpi-ic')).toHaveClass('k-warn')
  })

  it('le dernier jour compte encore ; une fin au-delà des douze mois montrés porte son année', () => {
    etat.sousTraitances = []
    ranger(contrat('000002', 'Hoje', { dateFin: '2026-12-23' }))
    const aujourdhui = ouvrir()
    expect(indicateurs(aujourdhui.container)).toEqual(['Contratos ativos 1/1', 'Por tipo 1 Manutenção · 1', 'Em revisão 0 0 €', 'Próximo fim 23/12 Hoje'])
    expect(aujourdhui.container.querySelectorAll('.kpi')[2].querySelector('.kpi-ic')).toHaveClass('k-ok')
    aujourdhui.unmount()
    ranger(contrat('000002', 'Longe', { dateFin: '2028-01-31' }))
    const longe = ouvrir()
    expect(indicateurs(longe.container)[3]).toBe('Próximo fim 31/01/2028 Longe')
    longe.unmount()
    ranger(contrat('000002', 'Sem fim'))
    expect(indicateurs(ouvrir().container)[3]).toBe('Próximo fim —')
  })

  it('un contrat à moitié rempli, ou dont le type et le statut sont inconnus, se lit sans rien inventer', () => {
    etat.sousTraitances = []
    ranger(
      contrat('000003', '', { client: '', type: 'Subempreitada', dateDebut: '', statut: 'Suspenso' }),
      contrat('000002', '', { type: 'Entretien', statut: 'Résilié', periodicite: 'Semestral' }), contrat('000001', '', { statut: 'Em renovação', montant: 'a definir' }),
    )
    const { container } = ouvrir()
    expect(ligne('000003')).toEqual(['CTR-000003Contrato de subempreitada', 'Subempreitada', '—Sociedade Exemplo', '1 200 €anual', '—sem data de fim', 'Suspenso', 'PDF'])
    expect(ligne('000002')).toEqual(['CTR-000002Contrato', 'Entretien', 'Cliente ASociedade Exemplo', '1 200 €Semestral', '01/04/2026sem data de fim', 'Résilié', 'PDF'])
    expect(ligne('000001').slice(3)).toEqual(['—', '01/04/2026sem data de fim', 'Em renovação', 'PDF'])
    expect([...container.querySelectorAll('.tcard .st')].map((statut) => statut.className.split(' ').find((c) => c !== 'st'))).toEqual(['warn', 'mute', 'warn'])
    poserLesMiniGraphiques()
    expect(bulles(container.querySelector('.kpi')!)).toEqual([['c-a', 'Cliente A · Em renovação'], ['c-a', 'Contrato de subempreitada · Suspenso'], ['c-n', 'Cliente A · Résilié']])
  })

  it('aucun contrat : ni indicateur ni faux zéro, une phrase dans le tableau', () => {
    localStorage.clear()
    etat.sousTraitances = []
    const { container } = ouvrir()
    expect(container.querySelector('.kpi')).toBeNull()
    expect(screen.getByText('Sem contratos')).toBeInTheDocument()
    expect(bouton('Todos 0')).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('filtre et liens', () => {
  it('« Sous-traitance » garde les contrats de ce type et les sous-traitances des chantiers', async () => {
    ranger(contrat('000005', 'Demolição', { type: 'Sous-traitance' }), contrat('000004', 'Limpeza'))
    ouvrir()
    expect(lignesDuTableau()).toHaveLength(5)
    await cliquer('Subempreitada 4')
    expect(lignesDuTableau().map(([reference]) => reference?.slice(0, 10))).toEqual(['CTR-000005', 'CTR-000003', 'CTR-000002', 'CTR-000001'])
  })

  it('une sous-traitance s’ouvre dans son module', () => {
    const aller = vi.fn()
    ouvrir('fr', { aller })
    const lien = screen.getByRole('link', { name: 'Voir CTR-000003' })
    expect(lien).toHaveAttribute('href', expect.stringContaining('p=sous_traitance'))
    fireEvent.click(lien)
    expect(aller).toHaveBeenCalledWith('sous_traitance')
  })
})

describe('PDF', () => {
  it('pendant sa création le bouton le dit, un second appui ne lance rien', async () => {
    let finir: (pdf: unknown) => void = () => {}
    vi.mocked(generateContratPdf).mockImplementation(() => new Promise((fini) => { finir = fini as typeof finir }))
    ouvrir()
    await cliquer('Transferir o PDF CTR-000005')
    expect(bouton('Transferir o PDF CTR-000005')).toHaveTextContent('PDF…')
    expect(bouton('Transferir o PDF CTR-000005')).toHaveAttribute('aria-busy', 'true')
    await cliquer('Transferir o PDF CTR-000004')
    expect(generateContratPdf).toHaveBeenCalledTimes(1)
    await act(async () => finir({ save: etat.enregistrer }))
    expect(etat.enregistrer).toHaveBeenCalledWith('contrat-000005.pdf')
    expect(bouton('Transferir o PDF CTR-000005')).toHaveTextContent(/^PDF$/)
    expect(etat.erreur).not.toHaveBeenCalled()
  })

  it('en échec, un message le dit et le bouton redevient libre', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(generateContratPdf).mockRejectedValue(new Error('police absente'))
    ouvrir('fr')
    await cliquer('Télécharger le PDF CTR-000005')
    expect(etat.erreur).toHaveBeenCalledTimes(1)
    expect(etat.erreur.mock.lastCall?.[0]).toMatch(/PDF/)
    expect(bouton('Télécharger le PDF CTR-000005')).toHaveAttribute('aria-busy', 'false')
  })
})

describe('nouveau contrat', () => {
  const ouvrirLaFenetre = (langue: Langue = 'pt') => {
    ouvrir(langue)
    fireEvent.click(bouton(langue === 'pt' ? 'Novo contrato' : 'Nouveau contrat'))
    return within(screen.getByRole('dialog'))
  }
  const saisir = (nom: RegExp, value: string) => fireEvent.change(within(screen.getByRole('dialog')).getByLabelText(nom), { target: { value } })

  it('rien n’est proposé pour les dates ni le montant', () => {
    const fenetre = ouvrirLaFenetre('fr')
    expect(fenetre.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Maintenance', 'Prestation', 'Sous-traitance', 'Location', 'Assurance', 'Autre', 'Mensuel', 'Trimestriel', 'Annuel', 'Unique',
    ])
    expect([/^Montant/, /^Date de début/, /^Date de fin/].map((nom) => fenetre.getByLabelText<HTMLInputElement>(nom).value)).toEqual(['', '', ''])
    expect(fenetre.getByLabelText(/^Périodicité/)).toHaveValue('Annuel')
  })

  it.each([
    ['pt', 'Criar o contrato', 'Indique o cliente ou prestador.'],
    ['fr', 'Créer le contrat', 'Indiquez le client ou le prestataire.'],
  ] as const)('en %s, sans client : « %s » reste cliquable, dit ce qui manque et ne crée rien', async (langue, creer, phrase) => {
    const fenetre = ouvrirLaFenetre(langue)
    const avant = ranges()
    for (const client of ['', '   ']) {
      saisir(/^Client/, client)
      expect(bouton(creer)).toBeEnabled()
      await cliquer(creer)
      expect(fenetre.getByRole('alert').textContent).toBe(phrase)
      expect(fenetre.getByLabelText(/^Client/)).toHaveAttribute('aria-invalid', 'true')
      expect(fenetre.getByLabelText(/^Client/)).toHaveFocus()
    }
    expect(ranges()).toEqual(avant)
    saisir(/^Client/, 'Cliente B')
    expect(fenetre.queryByRole('alert')).toBeNull()
  })

  it('le champ de l’autre partie propose les clients de la base, une fois chacun, et reste libre', async () => {
    localStorage.setItem('fixit_manual_clients_fiche-1', JSON.stringify([{ id: 'f1', name: 'Zulmira Exemplo' }, { id: 'f2', name: ' Ângela Exemplo' }, { id: 'f3' }]))
    comptes.mockResolvedValue({ ok: true, json: async () => ({ clients: [{ id: 'c1', name: 'Zulmira Exemplo' }, { id: 'c2', name: 'Bruno Exemplo' }] }) })
    ouvrir()
    expect(comptes).not.toHaveBeenCalled()
    await cliquer('Novo contrato')
    const champ = screen.getByLabelText(/^Cliente/)
    const propositions = [...document.getElementById(champ.getAttribute('list') ?? '')!.children]
    expect(propositions.map((option) => option.getAttribute('value'))).toEqual(['Ângela Exemplo', 'Bruno Exemplo', 'Zulmira Exemplo'])
    saisir(/^Cliente/, 'Outro Exemplo')
    expect(bouton('Criar o contrato')).toBeEnabled()
  })

  it('sans accès à la base clients, elle n’est pas lue', async () => {
    ouvrir('pt', { droits: ferme({ ecrans: ['clients'] }) })
    await cliquer('Novo contrato')
    expect(screen.getByLabelText(/^Cliente/)).not.toHaveAttribute('list')
    expect(comptes).not.toHaveBeenCalled()
  })

  it('créé, il passe en tête de la liste entière, un message donne sa référence', async () => {
    ouvrir()
    await cliquer('Subempreitada 3')
    await cliquer('Novo contrato')
    saisir(/^Cliente/, 'Cliente B')
    saisir(/^Tipo/, 'Prestação')
    saisir(/^Montante/, '350.5')
    saisir(/^Data início/, '2027-01-10')
    saisir(/^Data fim/, '2027-01-10')
    await cliquer('Criar o contrato')
    expect(screen.queryByRole('dialog')).toBeNull()
    const [cree] = ranges()
    expect(cree).toMatchObject({ client: 'Cliente B', type: 'Prestação', montant: '350.5', periodicite: 'Anual', statut: 'Ativo', dateDebut: '2027-01-10', dateFin: '2027-01-10' })
    const reference = `CTR-${cree.id.slice(-6)}`
    expect(etat.succes).toHaveBeenCalledWith(`Contrato ${reference} criado`)
    expect(bouton('Todos 6')).toHaveAttribute('aria-pressed', 'true')
    expect(lignesDuTableau()[0]).toEqual([
      `${reference}Contrato de prestação de serviços`, 'Prestação', 'Cliente BSociedade Exemplo', '350,50 €anual', '10/01/2027até 10/01/2027', 'Ativo', 'PDF',
    ])
  })

  it('une fin avant le début est refusée ; la corriger efface le message', async () => {
    ouvrirLaFenetre('fr')
    saisir(/^Client/, 'Cliente B')
    saisir(/^Date de début/, '2027-02-01')
    saisir(/^Date de fin/, '2027-01-31')
    await cliquer('Créer le contrat')
    expect(screen.getByRole('dialog')).toHaveTextContent('La date de fin est antérieure à la date de début.')
    expect(screen.getByLabelText(/^Date de fin/)).toHaveAttribute('aria-invalid', 'true')
    expect(ranges()).toHaveLength(2)
    saisir(/^Date de fin/, '2027-02-01')
    expect(screen.getByRole('dialog')).not.toHaveTextContent('antérieure')
    await cliquer('Créer le contrat')
    expect(ranges()).toHaveLength(3)
    expect(etat.succes.mock.lastCall?.[0]).toMatch(/^Contrat CTR-\w{6} créé$/)
  })

  it('stockage du navigateur plein : la fenêtre reste ouverte avec la saisie, sans message de succès', async () => {
    ouvrirLaFenetre()
    saisir(/^Cliente/, 'Cliente B')
    remplirLeStockage()
    await cliquer('Criar o contrato')
    expect(screen.getByRole('dialog')).toHaveTextContent('Ocorreu um erro. Tente novamente.')
    expect(screen.getByLabelText(/^Cliente/)).toHaveValue('Cliente B')
    expect(etat.succes).not.toHaveBeenCalled()
    expect(lignesDuTableau()).toHaveLength(5)
  })

  it('fermée sans créer, elle garde la saisie pour la fois suivante', () => {
    ouvrirLaFenetre()
    saisir(/^Cliente/, 'Cliente B')
    fireEvent.click(bouton('Cancelar'))
    fireEvent.click(bouton('Novo contrato'))
    expect(screen.getByLabelText(/^Cliente/)).toHaveValue('Cliente B')
  })
})

describe('selon les droits du compte et pendant la lecture', () => {
  it('lecture seule : l’étiquette, pas de création, les PDF restent', () => {
    ouvrir('pt', { droits: ferme({ modules: ['contrats'] }) })
    expect(screen.getByText('Só leitura')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Novo contrato' })).toBeNull()
    expect(bouton('Transferir o PDF CTR-000005')).toBeInTheDocument()
  })

  it('sous-traitances fermées à ce compte : seuls les contrats de l’écran, l’indicateur dit pourquoi', () => {
    etat.enLecture = true // le serveur ne sera jamais attendu
    const { container } = ouvrir('pt', { droits: ferme({ modules: ['sous_traitance'] }) })
    expect(indicateurs(container)).toEqual([
      'Contratos ativos 1/2 1 expirado', 'Por tipo 1 Manutenção · 1', 'Em revisão — Sem acesso', 'Próximo fim 10/02 Manutenção dos telhados',
    ])
    expect(lignesDuTableau()).toHaveLength(2)
    expect(container).not.toHaveTextContent('Subempreitadas não carregadas')
  })

  it('sous-traitances non lues : les comptes qu’elles fausseraient se taisent, la liste dit qu’elle n’est pas entière', () => {
    etat.enEchec = true
    etat.sousTraitances = []
    const { container } = ouvrir('fr')
    expect(indicateurs(container)).toEqual([
      'Contrats actifs — Non chargé', 'Par type — Non chargé', 'En révision — Non chargé', 'Prochaine échéance 10/02 Manutenção dos telhados',
    ])
    expect(container.querySelector('.tcard')).toHaveTextContent('Sous-traitances non chargées')
    expect([...container.querySelectorAll('.chip')].map((filtre) => propre(filtre.textContent))).toEqual(['Tous', 'Sous-traitance'])
  })

  it('sans aucun contrat non plus, le tableau ne dit pas qu’il est vide', () => {
    localStorage.clear()
    etat.enEchec = true
    etat.sousTraitances = []
    const { container } = ouvrir()
    expect(container.querySelector('.kpi')).toBeNull()
    expect(container.querySelector('.tcard')).toHaveTextContent(/^.*Não carregado$/)
    expect(screen.queryByText('Sem contratos')).toBeNull()
  })

  it('l’écran attend les sous-traitances, puis montre ce qu’il a au bout de huit secondes', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) })
    etat.enLecture = true
    etat.sousTraitances = []
    const { container } = ouvrir()
    expect(screen.getByRole('status')).toHaveTextContent('A carregar…')
    expect(container.querySelector('.kpi')).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(8100) })
    expect(indicateurs(container)[0]).toBe('Contratos ativos — Não carregado')
    expect(lignesDuTableau()).toHaveLength(2)
  })
})
