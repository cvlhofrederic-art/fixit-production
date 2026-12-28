/**
 * Écran Sous-traitance et appels d'offres du design final d'une société BTP (components/dashboard/final/subempreitadas), monté
 * avec ses vrais calculs : seules les lectures, les écritures et la réponse de l'assistant sont simulées. Les règles ont leurs
 * propres tests (btp-sous-traitance, btp-analyse-dce, btp-resultat-dce) ; ici, ce que l'écran montre et fait dans les deux langues.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

type Ligne = Record<string, unknown>
const etat = vi.hoisted(() => ({
  locale: 'pt', tables: {} as Record<string, Record<string, unknown>[]>, enLecture: [] as string[], enEchec: [] as string[], coupees: [] as string[],
  refresh: vi.fn(), add: vi.fn(), update: vi.fn(), succes: vi.fn(), alerte: vi.fn(), erreur: vi.fn(), demande: vi.fn(),
  fichiers: [] as { nom: string; blob: Blob }[],
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, warning: etat.alerte, error: etat.erreur } }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }) } } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  mapFromSupabase: (_table: string, ligne: unknown) => ligne,
  useBTPData: ({ table }: { table: string }) => ({
    items: etat.tables[table] ?? [], loading: etat.enLecture.includes(table), error: etat.enEchec.includes(table) ? 'Erreur de chargement' : null, coupee: etat.coupees.includes(table),
    refresh: etat.refresh, add: (ligne: unknown) => etat.add(table, ligne), update: (id: string, champs: unknown) => etat.update(table, id, champs),
  }),
}))

import SubempreitadasFinal from '@/components/dashboard/final/subempreitadas/SubempreitadasFinal'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof SubempreitadasFinal>[0]

const contrat = (n: number, plus: Ligne = {}): Ligne => ({
  id: `c${n}`, entreprise: `Empresa ${n}`, siret: '', responsable: '', email: '', telephone: '', adresse: '', chantier: '', chantier_id: '', lot: 'Pintura', montantMarche: 1000 * n, tauxTVA: 23,
  taux_tva: 23, statut: 'en_attente', dateAgrement: '', dc4Genere: false, created_at: `2030-01-0${n}T09:00:00Z`, ...plus,
})
const analyse = (n: number, plus: Ligne = {}): Ligne => ({
  id: `a${n}`, titre: `Concurso ${n}`, country: 'PT', projectType: 'Rénovation', status: 'done', createdAt: `2030-01-0${n}T09:00:00Z`, result: { analyseMarche: { nature: `obra ${n}` } }, ...plus,
})
const OBRAS = [{ id: 'o1', titre: 'Fachada · Rua A', statut: 'En cours', budget: 10000, created_at: '2029-01-01T09:00:00Z' }, { id: 'o2', titre: 'Garagem · Rua B', statut: 'En cours', budget: 0, created_at: '2029-01-02T09:00:00Z' }]
const fiche = (language: 'pt' | 'fr') => ({ id: 'fiche-1', user_id: 'compte-1', company_name: 'Sociedade Exemplo', language }) as unknown as Props['artisan']

const ouvrir = (plus: Partial<Props> = {}) => render(<SubempreitadasFinal {...{ artisan: fiche('pt'), droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), ...plus }} />)
const appuyer = (nom: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name: nom })) })
const onglet = (nom: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('tab', { name: nom })) })
const champ = (nom: string | RegExp) => screen.getByLabelText<HTMLInputElement & HTMLSelectElement>(nom)
const ecrire = (nom: string | RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })
/** « 12e » dans un champ de nombre : le navigateur le montre, mais rend une valeur vide. */
const malTape = (zone: HTMLInputElement) => { Object.defineProperty(zone, 'validity', { value: { badInput: true } }) }
const resultat = () => propre(document.querySelector('.ia-res')?.textContent)
const historique = () => [...document.querySelectorAll('.ia-h')].map((e) => [e.querySelector('b'), e.querySelector('small'), e.querySelector('.st')].map((x) => propre(x?.textContent)))
const ouvrirLAnalyse = (titre: string) => act(async () => { fireEvent.click(screen.getByText(titre, { selector: '.ia-h b' })) })
/** Une promesse dont l'essai choisit le moment de la réponse. */
const enAttente = (appel: typeof etat.add) => {
  let repondre: (reponse: unknown) => void = () => {}
  appel.mockImplementation(() => new Promise((fini) => { repondre = fini }))
  return (reponse: unknown) => act(async () => { repondre(reponse) })
}
const reponseDe = (corps: unknown, ok = true) => ({ ok, json: async () => corps })

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(etat, { locale: 'pt', tables: { chantiers: OBRAS }, enLecture: [], enEchec: [], coupees: [], fichiers: [] })
  etat.add.mockImplementation(async (_table: string, ligne: Ligne) => ({ id: 'neuve', createdAt: new Date().toISOString(), ...ligne }))
  etat.update.mockResolvedValue(true)
  vi.stubGlobal('fetch', etat.demande)
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2030-01-10T12:00:00Z') })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  URL.createObjectURL = vi.fn((blob: Blob) => { etat.fichiers.push({ nom: '', blob }); return 'blob:essai' })
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { etat.fichiers[etat.fichiers.length - 1].nom = this.download })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('sous-traitants : ce que montre la liste', () => {
  const contrats = [
    contrat(1, { statut: 'agréé', dateAgrement: '2030-01-05', dc4Genere: true, chantier_id: 'o1', chantier: 'Fachada · Rua A', siret: '500000000', responsable: 'Pessoa A' }),
    contrat(2, { taux_tva: 0, tauxTVA: 20, chantier_id: 'o2' }), contrat(3, { statut: 'refusé', chantier: 'Obra antiga · Rua C', lot: '' }),
  ]

  it('chaque contrat : numéro du chantier, montants, part du budget, statut daté, fiche', () => {
    etat.tables.dc4 = contrats
    ouvrir()
    expect(lignesDuTableau()).toEqual([
      ['Empresa 3NIF por indicar', 'Obra antiga—', '3 000 €3 690 € c/ IVA (23 %)', '—', 'Recusado', '—', 'Ficha'],
      ['Empresa 2NIF por indicar', 'CH-002 · GaragemPintura', '2 000 €2 000 € c/ IVA (0 %)', '—', 'Pendente', '—', 'AprovarFicha'],
      ['Empresa 1500000000 · Pessoa A', 'CH-001 · FachadaPintura', '1 000 €1 230 € c/ IVA (23 %)', '10,0 %', 'Aprovadoem 05/01/2030', '✓', 'Ficha'],
    ])
  })

  it('indicateurs, onglet et cartes ; les refusés ne comptent que dans la carte par statut', () => {
    etat.tables.dc4 = contrats
    const { container } = ouvrir()
    expect(indicateurs(container)).toEqual(['Pendentes 1 a aprovar', 'Aprovados 1 subempreiteiros aprovados', 'Fichas geradas 1 de 3', 'Montante total 3 000 € s/ IVA, sem os recusados'])
    expect(screen.getByRole('tab', { name: 'Subempreiteiros (3)' })).toBeTruthy()
    expect([...container.querySelectorAll('.es-bh li')].map((li) => ['b', 'small', 'strong'].map((nom) => propre(li.querySelector(nom)?.textContent)))).toEqual([['Pintura', '2 empresas', '3 000 €']])
    expect(propre(container.querySelector('.anel')?.parentElement?.textContent)).toMatch(/6 000 €3 subempreitadas.*Aprovados1 000 €.*Pendentes2 000 €.*Recusados3 000 €/)
  })

  it('pastilles : même place dans les trois indicateurs, en attente d\'abord, avec le nom de l\'entreprise', () => {
    etat.tables.dc4 = contrats
    const { container } = ouvrir()
    poserLesMiniGraphiques()
    const [attente, approuves, fiches, montants] = [...container.querySelectorAll('.kpi')].map(bulles)
    expect(attente).toEqual([['c-a', 'Empresa 2 · Pendente'], ['c-n', 'Empresa 1 · Aprovado'], ['c-n', 'Empresa 3 · Recusado']])
    expect(approuves.map(([couleur]) => couleur)).toEqual(['c-n', 'c-g', 'c-n'])
    expect(fiches).toEqual([['c-n', 'Empresa 2 · sem ficha'], ['c-y', 'Empresa 1 · ficha gerada'], ['c-n', 'Empresa 3 · sem ficha']])
    expect(montants.map(([, texte]) => texte)).toEqual(['Empresa 2 · 2 000 €', 'Empresa 1 · 1 000 €'])
  })

  it('aucun contrat : ni indicateurs à zéro, ni cartes', () => {
    const { container } = ouvrir()
    expect(indicateurs(container)).toEqual([])
    expect(screen.getByText('Sem subempreiteiros')).toBeTruthy()
    expect(container.querySelector('.es-bh, .anel')).toBeNull()
  })
})

describe('sous-traitants : lecture', () => {
  it('en cours : rien n\'est dit vide', () => {
    etat.enLecture = ['dc4']
    const { container } = ouvrir()
    expect(container.textContent).not.toContain('Sem subempreiteiros')
    expect(indicateurs(container)).toEqual([])
  })

  it('en échec : un tiret, jamais zéro, et pas de nombre dans l\'onglet', () => {
    etat.enEchec = ['dc4']
    const { container } = ouvrir()
    expect(indicateurs(container)).toHaveLength(4)
    expect(indicateurs(container).every((texte) => texte.includes('—') && !/\d/.test(texte))).toBe(true)
    expect(screen.getByRole('tab', { name: 'Subempreiteiros' })).toBeTruthy()
    expect(container.textContent).not.toContain('Sem subempreiteiros')
  })

  it('incomplète : les lignes se voient, les totaux non', () => {
    etat.tables.dc4 = [contrat(1)]
    etat.coupees = ['dc4']
    const { container } = ouvrir()
    expect(lignesDuTableau()).toHaveLength(1)
    expect(indicateurs(container).every((texte) => texte.includes('—'))).toBe(true)
    expect(container.querySelector('.es-bh, .anel')).toBeNull()
    expect(screen.getByRole('tab', { name: 'Subempreiteiros' })).toBeTruthy()
  })

  it('lignes abîmées : l\'écran tient', () => {
    etat.tables = { dc4: [null, { id: 'x', statut: 'autre', lot: 5 }] as unknown as Ligne[], dce_analyses: [null, { id: 'y' }] as unknown as Ligne[], chantiers: [] }
    ouvrir()
    expect(lignesDuTableau()).toEqual([['—NIF por indicar', '—5', '0 €0 € c/ IVA (0 %)', '—', '—', '—', 'Ficha']])
  })
})

describe('droits', () => {
  it('sans droit complet : la liste se dit fermée, jamais vide, et rien ne s\'ajoute', async () => {
    const { container } = ouvrir({ droits: ferme({ modules: ['sous_traitance'] }) })
    expect(indicateurs(container)).toHaveLength(4)
    expect(indicateurs(container).every((texte) => texte.includes('Sem acesso') && !/\d/.test(texte))).toBe(true)
    expect(container.textContent).not.toContain('Sem subempreiteiros')
    expect(screen.queryByRole('button', { name: 'Novo subempreiteiro' })).toBeNull()
    await onglet('Lista de verificação')
    expect(screen.getAllByRole<HTMLInputElement>('checkbox').every(({ disabled }) => disabled)).toBe(true)
  })

  it('droit sur les seuls appels d\'offres : l\'onglet où l\'on peut écrire ne se dit pas en lecture', async () => {
    ouvrir({ droits: ferme({ modules: ['sous_traitance'] }) })
    expect(screen.getByText('Só leitura')).toBeTruthy()
    await onglet(/Análise do processo/)
    expect(screen.getByRole('button', { name: 'Iniciar análise com IA' })).toBeTruthy()
    expect(screen.queryByText('Só leitura')).toBeNull()
  })

  it('sans droit sur les appels d\'offres : l\'analyse est fermée, le reste s\'ouvre', async () => {
    etat.tables.dc4 = [contrat(1)]
    const { container } = ouvrir({ droits: ferme({ modules: ['dpgf'] }) })
    expect(lignesDuTableau()).toHaveLength(1)
    await onglet(/Análise do processo/)
    expect(screen.getByText('Sem acesso')).toBeTruthy()
    expect(container.querySelector('form, .ia-h')).toBeNull()
  })
})

describe('nouveau sous-traitant', () => {
  it('enregistre ce qui est saisi, ferme le formulaire et rend le focus au bouton', async () => {
    ouvrir()
    await appuyer('Novo subempreiteiro')
    expect([...champ(/^Obra/).options].map((o) => o.textContent)).toEqual(['Nenhuma', 'CH-001 · Fachada', 'CH-002 · Garagem'])
    ecrire(/^Empresa/, ' Empresa nova ')
    ecrire('NIF / NIPC', '500000000')
    ecrire('Lote', 'Pintura')
    ecrire(/^Obra/, 'o1')
    ecrire(/^Montante/, '1500.5')
    ecrire('IVA', '6')
    await appuyer('Guardar')
    expect(etat.add).toHaveBeenCalledExactlyOnceWith('dc4', expect.objectContaining({
      entreprise: 'Empresa nova', siret: '500000000', lot: 'Pintura', chantier_id: 'o1', chantier: 'Fachada · Rua A', montantMarche: 1500.5, tauxTVA: 6, statut: 'en_attente', dc4Genere: false,
    }))
    expect(etat.succes).toHaveBeenCalledWith('Subempreiteiro Empresa nova adicionado')
    expect(document.querySelector('form')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Novo subempreiteiro' })))
  })

  it('refusé par le serveur : le formulaire reste ouvert avec sa saisie, qui peut repartir', async () => {
    etat.add.mockResolvedValueOnce(null)
    ouvrir()
    await appuyer('Novo subempreiteiro')
    ecrire(/^Empresa/, 'Empresa nova')
    await appuyer('Guardar')
    expect(champ(/^Empresa/).value).toBe('Empresa nova')
    expect(etat.succes).not.toHaveBeenCalled()
    await appuyer('Guardar')
    expect(etat.succes).toHaveBeenCalledExactlyOnceWith('Subempreiteiro Empresa nova adicionado')
  })

  it('un double clic n\'ajoute qu\'une fois', async () => {
    const repondre = enAttente(etat.add)
    ouvrir()
    await appuyer('Novo subempreiteiro')
    ecrire(/^Empresa/, 'Empresa nova')
    await appuyer('Guardar')
    await appuyer('Guardar')
    expect(etat.add).toHaveBeenCalledTimes(1)
    await repondre({ id: 'neuf' })
    expect(document.querySelector('form')).toBeNull()
  })

  it('refermé puis rouvert pendant l\'envoi : pas de second envoi, et la réponse le referme vide', async () => {
    const repondre = enAttente(etat.add)
    ouvrir()
    await appuyer('Novo subempreiteiro')
    ecrire(/^Empresa/, 'Empresa nova')
    await appuyer('Guardar')
    await appuyer('Fechar')
    await appuyer('Novo subempreiteiro')
    await appuyer('Guardar')
    expect(etat.add).toHaveBeenCalledTimes(1)
    await repondre({ id: 'neuf' })
    expect(document.querySelector('form')).toBeNull()
    await appuyer('Novo subempreiteiro')
    expect(champ(/^Empresa/).value).toBe('')
  })

  it('un autre sous-traitant commencé pendant l\'envoi n\'est ni effacé ni refermé', async () => {
    const repondre = enAttente(etat.add)
    ouvrir()
    await appuyer('Novo subempreiteiro')
    ecrire(/^Empresa/, 'Empresa nova')
    await appuyer('Guardar')
    ecrire(/^Empresa/, 'Empresa seguinte')
    champ(/^Empresa/).focus()
    await repondre({ id: 'neuf' })
    expect(etat.succes).toHaveBeenCalledWith('Subempreiteiro Empresa nova adicionado')
    expect(champ(/^Empresa/).value).toBe('Empresa seguinte')
    await act(async () => { await new Promise(requestAnimationFrame) })
    expect(document.activeElement).toBe(champ(/^Empresa/))
  })

  it('sans entreprise, montant mal tapé ou négatif : rien ne part, le champ est montré', async () => {
    ouvrir()
    await appuyer('Novo subempreiteiro')
    await appuyer('Guardar')
    expect(document.activeElement).toBe(champ(/^Empresa/))
    ecrire(/^Empresa/, 'Empresa nova')
    ecrire(/^Montante/, '-5')
    await appuyer('Guardar')
    malTape(champ(/^Montante/))
    await appuyer('Guardar')
    expect(document.activeElement).toBe(champ(/^Montante/))
    expect(champ(/^Montante/).getAttribute('aria-invalid')).toBe('true')
    expect(etat.alerte.mock.calls.flat()).toEqual(['Indique a empresa', 'O montante não pode ser negativo', 'Verifique o montante'])
    expect(etat.add).not.toHaveBeenCalled()
  })

  it('fermé puis rouvert, ou en changeant d\'onglet : la saisie est encore là', async () => {
    ouvrir()
    await appuyer('Novo subempreiteiro')
    ecrire(/^Empresa/, 'Empresa nova')
    await appuyer('Fechar')
    expect(document.querySelector('form')).toBeNull()
    await onglet('Memória descritiva')
    await onglet(/Subempreiteiros/)
    await appuyer('Novo subempreiteiro')
    expect(champ(/^Empresa/).value).toBe('Empresa nova')
  })

  it.each([['pt', 'NIF / NIPC', ['23 %', '13 %', '6 %']], ['fr', 'SIRET', ['20 %', '10 %', '5,5 %']]] as const)('société %s : numéro et taux de son pays, quelle que soit la langue', async (pays, numero, taux) => {
    etat.tables.dc4 = [contrat(1)]
    ouvrir({ artisan: fiche(pays) })
    expect(lignesDuTableau()[0][0]).toBe(`Empresa 1${pays === 'fr' ? 'SIRET' : 'NIF'} por indicar`)
    await appuyer('Novo subempreiteiro')
    expect(screen.getByLabelText(numero)).toBeTruthy()
    expect([...champ('IVA').querySelectorAll('option')].map((o) => propre(o.textContent))).toEqual(expect.arrayContaining([...taux]))
    expect(propre(champ('IVA').querySelector('option')?.textContent)).toBe(taux[0])
  })
})

describe('approuver et faire la fiche', () => {
  it('approuve à la date du jour, une seule fois, et passe le focus à la fiche', async () => {
    const repondre = enAttente(etat.update)
    etat.tables.dc4 = [contrat(1)]
    ouvrir()
    screen.getByRole('button', { name: 'Aprovar Empresa 1' }).focus()
    await appuyer('Aprovar Empresa 1')
    await appuyer('Aprovar Empresa 1')
    expect(etat.update).toHaveBeenCalledExactlyOnceWith('dc4', 'c1', { statut: 'agréé', dateAgrement: '2030-01-10' })
    expect(etat.succes).not.toHaveBeenCalled()
    await repondre(true)
    expect(etat.succes).toHaveBeenCalledWith('Empresa 1 aprovado')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ficha Empresa 1' }))
  })

  it.each([['pt', 'Ficha_subempreitada_Empresa_1.txt', 'FICHA DE SUBEMPREITADA'], ['fr', 'DC4_Empresa_1.txt', 'DC4']] as const)('fiche d\'une société %s : le modèle de son pays', async (pays, nom, titre) => {
    etat.tables.dc4 = [contrat(1)]
    ouvrir({ artisan: fiche(pays) })
    await appuyer('Ficha Empresa 1')
    expect(etat.fichiers.map((fichier) => fichier.nom)).toEqual([nom])
    expect(await etat.fichiers[0].blob.text()).toContain(titre)
    expect(etat.update).toHaveBeenCalledExactlyOnceWith('dc4', 'c1', { dc4Genere: true })
    expect(etat.succes).toHaveBeenCalledWith('Ficha de Empresa 1 gerada')
  })

  it.each([['Empresa 1', 'Fiche d\'Empresa 1 générée'], ['Sociedade 1', 'Fiche de Sociedade 1 générée']])('en français, « %s » : l\'élision suit le nom', async (entreprise, annonce) => {
    etat.locale = 'fr'
    etat.tables.dc4 = [contrat(1, { entreprise })]
    ouvrir()
    await appuyer(`Fiche ${entreprise}`)
    expect(etat.succes).toHaveBeenCalledWith(annonce)
  })

  it('un refus du serveur n\'est jamais annoncé comme fait, et peut se relancer', async () => {
    etat.update.mockResolvedValue(false)
    etat.tables.dc4 = [contrat(1)]
    ouvrir()
    await appuyer('Aprovar Empresa 1')
    await appuyer('Ficha Empresa 1')
    await appuyer('Aprovar Empresa 1')
    expect(etat.succes).not.toHaveBeenCalled()
    expect(etat.update).toHaveBeenCalledTimes(3)
  })
})

describe('analyse : ce qui est déjà fait', () => {
  beforeEach(() => {
    etat.tables.dce_analyses = [
      analyse(1, { status: 'error', result: { error: 'Réponse vide du modèle IA. Réessayez.' } }), analyse(2, { country: 'FR', result: { scoring: { noteGlobale: 80, probabiliteGain: '30 %' }, sousTraitance: 'Andaimes' } }),
      analyse(3, { status: 'pending' }), analyse(4, { status: 'pending', createdAt: '2030-01-10T11:58:00Z' }),
    ]
  })

  it('de la plus récente à la plus ancienne ; la dernière terminée est déjà ouverte', async () => {
    ouvrir()
    await onglet(/Análise do processo/)
    expect(historique()).toEqual([
      ['Concurso 4', 'Portugal · 10/01/2030', 'Em curso'], ['Concurso 3', 'Portugal · 03/01/2030', 'Interrompida'],
      ['Concurso 2', 'França · 02/01/2030', 'Concluída'], ['Concurso 1', 'Portugal · 01/01/2030', 'Erro'],
    ])
    expect(resultat()).toBe('Concurso 2França · Renovação · analisado a 02/01/2030Pontuação global80 /100Probabilidade de adjudicação30 %SubempreitadaAndaimes')
    expect([...document.querySelectorAll('.ia-sc')].map((e) => e.className)).toEqual(['ia-sc ok', 'ia-sc bad'])
    expect(screen.getByRole('button', { name: /Concurso 2/ }).getAttribute('aria-pressed')).toBe('true')
  })

  it('sur un téléphone, rien ne s\'ouvre tout seul', async () => {
    vi.stubGlobal('innerWidth', 390)
    ouvrir()
    await onglet(/Análise do processo/)
    expect(resultat()).toBeUndefined()
    expect(screen.getByText(/Preencha o formulário/)).toBeTruthy()
  })

  it('en cours, interrompue, en erreur ou vide : chacune dit ce qu\'il en est', async () => {
    etat.tables.dce_analyses.push(analyse(5, { result: 'pas un objet' }))
    ouvrir()
    await onglet(/Análise do processo/)
    await ouvrirLAnalyse('Concurso 4')
    expect(resultat()).toBe('A IA está a analisar «Concurso 4»…')
    await ouvrirLAnalyse('Concurso 3')
    expect(resultat()).toBe('Concurso 3A análise foi interrompida: a página foi fechada antes da resposta. Inicie uma nova.')
    await ouvrirLAnalyse('Concurso 1')
    expect(resultat()).toBe('Concurso 1A IA não respondeu. Tente novamente.')
    await ouvrirLAnalyse('Concurso 5')
    expect(resultat()).toBe('Concurso 5A resposta da IA está vazia. Inicie uma nova análise.')
  })

  it('une analyse lancée ailleurs est relue jusqu\'à sa réponse, puis se dit interrompue', () => {
    vi.useRealTimers()
    vi.useFakeTimers({ now: new Date('2030-01-10T12:00:00Z') })
    etat.tables.dce_analyses = [analyse(4, { status: 'pending', createdAt: '2030-01-10T11:58:00Z' })]
    ouvrir()
    fireEvent.click(screen.getByRole('tab', { name: /Análise do processo/ }))
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(etat.refresh).toHaveBeenCalledTimes(3)
    expect(historique()[0][2]).toBe('Em curso')
    act(() => { vi.advanceTimersByTime(8 * 60_000) })
    expect(historique()[0][2]).toBe('Interrompida')
    etat.refresh.mockClear()
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(etat.refresh).not.toHaveBeenCalled()
  })

  it('liste non lue ou incomplète : c\'est dit', async () => {
    etat.coupees = ['dce_analyses']
    ouvrir()
    await onglet(/Análise do processo/)
    expect(historique()).toHaveLength(4)
    expect(screen.getByText('Lista incompleta')).toBeTruthy()
  })

  it('liste en échec : non lue, pas « Sem análises »', async () => {
    Object.assign(etat, { enEchec: ['dce_analyses'], tables: { chantiers: [] } })
    const { container } = ouvrir()
    await onglet(/Análise do processo/)
    expect(container.textContent).toContain('Não carregado')
    expect(container.textContent).not.toContain('Sem análises')
  })
})

describe('lancer une analyse', () => {
  const remplir = () => {
    ecrire(/^Título do concurso/, ' Escola ')
    ecrire(/^Tipo de projeto/, 'Rénovation')
    ecrire(/^Orçamento estimado/, '50000')
    ecrire(/^Data limite/, '2030-02-01')
    ecrire(/^Descrição/, 'Pintar tudo')
    ecrire(/^Lotes/, 'Pintura\n\n Pavimento ')
  }
  const preparer = async () => {
    ouvrir()
    await onglet(/Análise do processo/)
    remplir()
  }

  it('part avec les lots sous le nom lu par la route, puis montre et enregistre la réponse', async () => {
    const repondre = enAttente(etat.demande)
    await preparer()
    await appuyer('Iniciar análise com IA')
    expect(etat.add).toHaveBeenCalledExactlyOnceWith('dce_analyses', { titre: 'Escola', country: 'PT', projectType: 'Rénovation', status: 'pending' })
    expect(etat.demande).toHaveBeenCalledTimes(1)
    const [adresse, { headers, body }] = etat.demande.mock.calls[0]
    expect([adresse, headers.Authorization]).toEqual(['/api/dce-analyse', 'Bearer jeton-essai'])
    expect(JSON.parse(body)).toEqual({
      country: 'PT', projectType: 'Rénovation', projectDescription: 'Pintar tudo', budget: 50000, deadline: '2030-02-01', lots: [{ numero: '1', intitule: 'Pintura' }, { numero: '2', intitule: 'Pavimento' }],
    })
    await appuyer('Iniciar análise com IA')
    expect(etat.demande).toHaveBeenCalledTimes(1)
    etat.tables.dce_analyses = [analyse(9, { id: 'neuve', titre: 'Escola', status: 'pending', createdAt: '2030-01-10T12:00:00Z', result: {} })]
    await repondre(reponseDe({ analysis: { analyseMarche: 'Bom concurso' } }))
    expect(etat.update).toHaveBeenCalledWith('dce_analyses', 'neuve', { status: 'done', result: { analyseMarche: 'Bom concurso' } })
    expect(etat.succes).toHaveBeenCalledWith('Análise concluída: Escola')
    expect(resultat()).toContain('Bom concurso')
    expect(champ(/^Título do concurso/).value).toBe('')
  })

  it('pendant la réponse, l\'analyse lancée est ouverte, même sur un téléphone, et la liste n\'est pas relue', async () => {
    vi.stubGlobal('innerWidth', 390)
    const minuteries = vi.spyOn(globalThis, 'setInterval')
    etat.add.mockImplementation(async (_table: string, ligne: Ligne) => {
      const creee = { ...ligne, id: 'neuve', createdAt: '2030-01-10T12:00:00Z' }
      etat.tables.dce_analyses = [creee]
      return creee
    })
    enAttente(etat.demande)
    await preparer()
    await appuyer('Iniciar análise com IA')
    expect(resultat()).toBe('A IA está a analisar «Escola»…')
    expect(minuteries).not.toHaveBeenCalledWith(expect.anything(), 20_000)
  })

  it.each([
    ['refus de la route', () => etat.demande.mockResolvedValue(reponseDe({ error: 'Too many requests' }, false)), 'Demasiados pedidos seguidos. Aguarde um minuto.'],
    ['coupure du réseau', () => etat.demande.mockRejectedValue(new TypeError('Failed to fetch')), 'A ligação foi interrompida antes da resposta. Tente novamente.'],
  ])('%s : la raison est dite et la saisie reste', async (_cas, preparerLaPanne, raison) => {
    preparerLaPanne()
    await preparer()
    await appuyer('Iniciar análise com IA')
    await waitFor(() => expect(etat.erreur).toHaveBeenCalledWith(raison))
    expect(etat.update).toHaveBeenCalledWith('dce_analyses', 'neuve', expect.objectContaining({ status: 'error' }))
    expect(champ(/^Título do concurso/).value).toBe(' Escola ')
    expect(etat.succes).not.toHaveBeenCalled()
  })

  it('non enregistrée : rien n\'est demandé à l\'assistant, et l\'envoi peut être refait', async () => {
    etat.add.mockResolvedValueOnce(null)
    etat.demande.mockResolvedValue(reponseDe({ analysis: {} }))
    await preparer()
    await appuyer('Iniciar análise com IA')
    expect(etat.demande).not.toHaveBeenCalled()
    expect(champ(/^Título do concurso/).value).toBe(' Escola ')
    await appuyer('Iniciar análise com IA')
    await waitFor(() => expect(etat.demande).toHaveBeenCalledTimes(1))
  })

  it.each<[RegExp, string]>([[/^Título do concurso/, 'Indique o título do concurso'], [/^Tipo de projeto/, 'Escolha o tipo de projeto'], [/^Lotes/, 'Indique pelo menos um lote']])('sans %s : rien ne part, le champ est montré', async (nom, message) => {
    await preparer()
    ecrire(nom, '')
    await appuyer('Iniciar análise com IA')
    expect(etat.alerte).toHaveBeenCalledExactlyOnceWith(message)
    expect(document.activeElement).toBe(champ(nom))
    expect(etat.add).not.toHaveBeenCalled()
  })

  it('budget mal tapé : arrêté aussi', async () => {
    await preparer()
    malTape(champ(/^Orçamento estimado/))
    await appuyer('Iniciar análise com IA')
    expect(etat.alerte).toHaveBeenCalledExactlyOnceWith('Verifique o orçamento estimado')
    expect(etat.add).not.toHaveBeenCalled()
  })
})

describe('mémoire et liste de contrôle', () => {
  const avancement = () => propre(document.querySelector('.chk-top')?.textContent)

  it('mémoire : les huit parties et le conseil', async () => {
    ouvrir()
    await onglet('Memória descritiva')
    expect(document.querySelectorAll('.mem section')).toHaveLength(8)
    expect(screen.getByRole('heading', { name: 'Conselho de especialista' })).toBeTruthy()
  })

  it('rien n\'est coché d\'avance ; l\'avancement suit, pays par pays, et tient d\'un onglet à l\'autre', async () => {
    ouvrir()
    await onglet('Lista de verificação')
    expect(avancement()).toBe('Progresso global 0 %0/20')
    expect(screen.getByText(/não são guardadas/)).toBeTruthy()
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    fireEvent.click(screen.getAllByRole('checkbox')[7])
    expect(avancement()).toBe('Progresso global 10 %2/20')
    expect([...document.querySelectorAll('.chk-c .kcount')].map((e) => e.textContent)).toEqual(['1/6', '1/6', '0/4', '0/4'])
    await onglet('França')
    expect(avancement()).toBe('Progresso global 0 %0/27')
    await onglet('Memória descritiva')
    await onglet('Lista de verificação')
    await onglet('Portugal')
    expect(avancement()).toBe('Progresso global 10 %2/20')
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    expect(avancement()).toBe('Progresso global 5 %1/20')
  })

  it('s\'ouvre sur le pays de la société, pas sur celui de la langue', async () => {
    ouvrir({ artisan: fiche('fr') })
    await onglet('Lista de verificação')
    expect(screen.getByRole('tab', { name: 'França' }).getAttribute('aria-selected')).toBe('true')
  })
})

describe('langue', () => {
  const EN_FRANCAIS = /\b(sous-traitants?|chantiers?|montant|statut|fiches?|en attente|approuv|refus|appels? d'offres|entreprise|analyses?|note globale|liste|réponse)\b/i
  const EN_PORTUGAIS = /\b(subempreit\p{L}+|obras?|montante|estado|fichas?|pendentes?|aprovad|recusad|concursos?|empresa|análises?|pontuação|lista|resposta)\b/iu

  it.each([['pt', EN_FRANCAIS], ['fr', EN_PORTUGAIS]] as const)('en %s, chaque onglet est entier dans sa langue', async (langue, autre) => {
    etat.locale = langue
    const nom = langue === 'pt' ? 'Alvenaria' : 'Maçonnerie'
    const titre = 'Projeto 1'
    etat.tables = {
      chantiers: [], dc4: ['en_attente', 'agréé', 'refusé'].map((statut, i) => contrat(i + 1, { statut, entreprise: `Alfa ${i}`, lot: nom, dateAgrement: '2030-01-02', dc4Genere: i === 0 })),
      dce_analyses: [analyse(1, { titre, result: { scoring: { noteGlobale: 50, probabiliteGain: 40 } } }), analyse(2, { titre: 'Projeto 2', status: 'error', result: {} }), analyse(3, { titre: 'Projeto 3', status: 'pending' })],
    }
    const { container } = ouvrir({ artisan: fiche(langue) })
    await act(async () => { fireEvent.click(container.querySelector('.page-head .btn-y')!) })
    const textes: string[] = []
    for (const bouton of screen.getAllByRole('tab')) {
      await act(async () => { fireEvent.click(bouton) })
      textes.push(...paroles(container))
    }
    for (const ligne of container.querySelectorAll('.ia-h')) {
      await act(async () => { fireEvent.click(ligne) })
      textes.push(...paroles(container))
    }
    expect(textes.length).toBeGreaterThan(100)
    expect([...new Set(textes)].filter((texte) => autre.test(texte))).toEqual([])
  })
})
