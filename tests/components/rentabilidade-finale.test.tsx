/**
 * Écran Rentabilité des chantiers du design final (components/dashboard/final/rentabilidade), monté avec ses vrais calculs :
 * seules les lectures sont simulées. Le bénéfice a ses propres essais (benefice-chantier) ; ici, ce que l'écran montre et fait
 * dans les deux langues, selon les droits, les échecs de lecture et l'état des données. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  locale: 'pt',
  tables: {} as Record<string, unknown[]>,
  vide: [] as unknown[],
  enLecture: new Set<string>(),
  enEchec: new Set<string>(),
  coupees: new Set<string>(),
  relues: [] as string[],
  reglages: {} as Record<string, unknown>,
  reglagesEnEchec: false,
  taux: [] as unknown[],
  vue: vi.fn(),
  succes: vi.fn(),
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, warning: vi.fn(), error: vi.fn() } }))
vi.mock('@/components/dashboard/final/commun/useTelephones', () => ({ useTelephones: () => () => '' }))
vi.mock('@/lib/fetch-authentifie', () => ({ fetchAuthentifie: etat.vue }))
vi.mock('@/hooks/dashboard/useRentabiliteChantiers', () => ({ cleCoutsHoraires: (id: string) => `fixit_couts_horaires_${id}`, useRefTaux: () => etat.taux }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  mapFromSupabase: (_table: string, ligne: unknown) => ligne,
  signalerChargementImpossible: vi.fn(),
  useBTPSettings: () => ({ settings: etat.reglages, loading: false, error: etat.reglagesEnEchec ? 'panne' : null, refresh: async () => { etat.relues.push('settings') } }),
  useBTPData: ({ table }: { table: string }) => ({
    items: etat.enEchec.has(table) ? etat.vide : etat.tables[table] ?? etat.vide, loading: etat.enLecture.has(table), error: etat.enEchec.has(table) ? 'panne' : null,
    coupee: etat.coupees.has(table), refresh: async () => { etat.relues.push(table) },
  }),
}))

import RentabilidadeFinal from '@/components/dashboard/final/rentabilidade/RentabilidadeFinal'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof RentabilidadeFinal>[0]

/** Du lundi 7 au vendredi 18 décembre ; on est le mercredi 23. Le 8 est férié au Portugal. */
const obra = (id: string, titre: string, plus: Record<string, unknown> = {}) => ({
  id, titre, client: `Cliente ${id}`, adresse: '', statut: 'En cours', budget: '10000', dateDebut: '2026-12-07', dateFin: '2026-12-31', created_at: `2026-0${id.slice(1)}-01T09:00:00Z`, ...plus,
})
const heures = (chantierId: string, employe: string, heuresTravaillees: unknown, plus: Record<string, unknown> = {}) => ({ id: `${chantierId}${employe}`, chantierId, employe, heuresTravaillees, ...plus })
const despesa = (chantierId: string | null, category: string, amount: unknown, plus: Record<string, unknown> = {}) => ({ id: `${category}${String(amount)}`, chantierId, category, amount, ...plus })
const facture = (docNumber: string, total: number, plus: Record<string, unknown> = {}) => ({
  docType: 'facture', docNumber, status: 'envoye', clientName: 'Ninguém', lines: [{ id: 1, description: 'x', qty: 1, unit: 'u', priceHT: total, tvaRate: 23, totalHT: total }], ...plus,
})

const societe = (plus: Record<string, unknown> = {}) => ({ id: 'fiche-1', user_id: 'compte-1', company_name: 'Sociedade Exemplo', country: 'PT', language: 'pt', ...plus }) as unknown as Props['artisan']
const ouvrir = (plus: Partial<Props> = {}) => render(<RentabilidadeFinal {...{
  artisan: societe(), droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), ouvrirChantier: vi.fn(),
  documents: [] as Props['documents'], lectureDocuments: 'faite' as const, relireDocuments: vi.fn(), ...plus,
}} />)

const carte = (titre: string) => [...document.querySelectorAll<HTMLElement>('.rn-c')].find((c) => c.querySelector('.c2 b')?.textContent === titre)!
const montants = (racine: Element) => Object.fromEntries([...racine.querySelectorAll('.rn-cd > div')].map((d) => [propre(d.querySelector('dt')?.textContent), propre(d.querySelector('dd')?.textContent)]))
const rapport = (titre: string) => propre(carte(titre).querySelector('.rn-rend')?.textContent)
const detail = () => document.querySelector<HTMLElement>('.rn-det')
const voirLeDetail = (titre: string) => fireEvent.click(within(carte(titre)).getAllByRole('link')[0])
const chiffres = () => [...detail()!.querySelectorAll('.rn-k > div > span')].map((e) => [...e.children].map((x) => propre(x.textContent)).join(' | '))
const lignesDe = (liste: Element | null | undefined) => [...(liste?.children ?? [])].map((li) => propre(li.textContent))
const simulation = () => [...detail()!.querySelectorAll('.rn-res > div')].map((d) => [...d.children].map((x) => propre(x.textContent)).join(' '))
const regler = (nom: string, value: string) => fireEvent.change(screen.getByLabelText(nom), { target: { value } })

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12, 0) })
  localStorage.clear()
  Object.defineProperty(window, 'innerWidth', { value: 1366, configurable: true, writable: true })
  etat.locale = 'pt'
  for (const ensemble of [etat.enLecture, etat.enEchec, etat.coupees]) ensemble.clear()
  Object.assign(etat, { reglagesEnEchec: false, relues: [], taux: [], reglages: { country: 'PT', statut_juridique: 'lda', regime_tva: 'reel_normal', objectif_marge_pct: 25 } })
  etat.vue.mockResolvedValue(new Response('{}', { status: 500 }))
  etat.tables = {
    chantiers: [
      obra('o1', 'Pintura · Rua de Cima', { marge_prevue_pct: 40 }),
      obra('o2', 'Telhado', { budget: '1000', marge_prevue_pct: null }),
      obra('o3', 'Muro', { statut: 'Annulé' }),
      obra('o4', 'Garagem', { statut: 'En attente', dateDebut: '2027-01-04', dateFin: '2027-01-15', budget: '5000' }),
      obra('o5', 'Sem valor', { budget: '' }),
    ],
    membres: [{ id: 'm1', prenom: 'Ana', nom: 'Chefe', typeCompte: 'chef_chantier' }],
    pointages: [heures('o1', 'Ana Chefe', 10), heures('o1', 'Outro', '20'), heures('o2', 'Outro', 50)],
    depenses: [despesa('o1', 'materiaux', '1000.50'), despesa('o1', 'carburant', 60), despesa('o1', 'peage', 9.5), despesa('o1', 'coisa nova', 200)],
    situations: [], charges_fixes: [{ montant: 300, frequence: 'mensuel' }, { montant: 1200, frequence: 'annuel' }],
  }
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('ce que montre l’écran', () => {
  it('en portugais : un seul bénéfice, le même dans les indicateurs, le tableau, la carte et le détail', () => {
    const { container } = ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Rentabilidade das obras' })).toBeInTheDocument()
    expect(indicateurs(container)).toEqual([
      'Faturação total 16 000 € 3 obras', 'Lucro Líquido 12 580,20 € 78,6% da faturação',
      'Rentáveis 2/3 obras com nota 7 ou mais, 1 em risco', 'Margem média 54,5% média das obras',
    ])
    // Chantier annulé, et chantier sans prix ni coût : absents.
    expect(lignesDuTableau()).toEqual([
      ['PinturaCH-001 · 65 %', '3 900 €', '2 010 €', '-1 890 €', '40%', '77,9%', '1 000,50 €', '60 €', '9,50 €'],
      ['TelhadoCH-002 · 65 %', '487,50 €', '1 100 €', '+612,50 €', '25%', '-12,7%', '0 €', '0 €', '0 €'],
      ['GaragemCH-004 · 0 %', '0 €', '0 €', '0 €', '25%', '98,3%', '0 €', '0 €', '0 €'],
    ])
    // 10 h à 30 €, 20 h à 22 € ; la catégorie inconnue va aux autres coûts.
    expect(montants(carte('Pintura'))).toEqual({
      'Volume de negócios': '10 000 €', 'Mão de obra': '−740 €', Materiais: '−1 000,50 €', Gasolina: '−60 €', Portagens: '−9,50 €',
      'Outros custos': '−200 €', 'Encargos fixos (2,0 % da faturação)': '−197,13 €', 'Margem líquida': '77,9%',
    })
    expect(['Pintura', 'Telhado'].map(rapport)).toEqual(['Esta obra rendeu-lhe 7 792,87 € (77,9% de 10 000 €)', 'Esta obra custou-lhe 127,43 € (-12,7% de 1 000 €)'])
    expect([...document.querySelectorAll('.rn-c .st')].map((e) => [e.className, e.textContent])).toEqual([['st ok', 'Rentável'], ['st bad', 'Em risco'], ['st ok', 'Rentável']])
    voirLeDetail('Pintura')
    expect(chiffres().filter(Boolean)).toEqual([
      'Lucro líquido | 7 792,87 €', 'Duração da obra | 12 / 17 dias úteis | Dentro do prazo', 'Lucro / dia útil | 649,41 €', 'Projeção mensal (22 dias úteis) | 14 286,93 €',
    ])
    expect(lignesDe(detail()!.querySelector('ul.fr-l'))).toEqual([
      'Mão de obra30 h, 2 pessoas740 €7,4%', 'Materiais1 000,50 €10%', 'Gasolina60 €0,6%', 'Portagens9,50 €0,1%', 'Outros custos200 €2%', 'Encargos fixos197,13 €2%',
    ])
    expect(detail()).toHaveTextContent('Cada dia útil custa 183,93 €, encargos incluídos.')
  })

  it('en français : mêmes chiffres, aucun mot portugais', () => {
    etat.locale = 'fr'
    const { container } = ouvrir({ rubrique: 'Finances' })
    expect(screen.getByRole('heading', { level: 1, name: 'Rentabilité des chantiers' })).toBeInTheDocument()
    expect(indicateurs(container)).toEqual([
      "Chiffre d'affaires total 16 000 € 3 chantiers", 'Bénéfice net 12 580,20 € 78,6 % du CA', 'Rentables 2/3 chantiers notés 7 ou plus, 1 à risque', 'Marge moyenne 54,5% moyenne des chantiers',
    ])
    expect(rapport('Telhado')).toBe('Ce chantier vous a fait perdre 127,43 € (-12,7% de 1 000 €)')
    voirLeDetail('Pintura')
    regler('Jours supplémentaires', '1')
    expect(simulation()[0]).toBe('Nouveau bénéfice 7 608,94 €')
    expect(paroles(container).filter((texte) => /\b(?:obras?|dias?|custos?|lucro|margem|encargos|previsto|fatura|sem|úte?i[ls])\b/i.test(texte))).toEqual([])
  })

  it('les mini graphiques : un chantier par barre, du plus grand au plus petit', () => {
    poserLesMiniGraphiques()
    const { container } = ouvrir()
    const [ca, benefice, rentables, marge] = container.querySelectorAll('.kpi')
    fireEvent.pointerMove(marge.querySelector('.kx')!, { clientX: 5, clientY: 5 })
    expect(propre(marge.querySelector('.kx-tip')?.textContent)).toBe('Objetivo 25 % · desvio +29,5 p.p.')
    expect(bulles(ca).map(([, texte]) => texte)).toEqual(['CH-001 · 10 000 €', 'CH-004 · 5 000 €', 'CH-002 · 1 000 €'])
    expect(bulles(benefice).map(([, texte]) => texte)).toEqual(expect.arrayContaining(['CH-001 · 7 792,87 €', 'CH-004 · 4 914,76 €', 'CH-002 · -127,43 €']))
    expect(bulles(rentables).map(([couleur, texte]) => `${couleur} ${texte}`)).toEqual(['c-g CH-001 · 10/10', 'c-g CH-004 · 9/10', 'c-r CH-002 · 0,7/10'])
  })

  it('graphiques : colonnes lues au clavier, et marges des seuls chantiers en cours', () => {
    const { container } = ouvrir()
    const curseur = screen.getByRole('slider', { name: 'Orçamento previsto vs realizado' })
    // La première flèche montre la colonne du clavier, la suivante avance.
    fireEvent.keyDown(curseur, { key: 'ArrowRight' })
    fireEvent.keyDown(curseur, { key: 'ArrowRight' })
    expect(propre(curseur.getAttribute('aria-valuetext'))).toBe('CH-002, Previsto 487,50 €, Realizado 1 100 €, Desvio +612,50 €')
    // Entrée montre la fiche du chantier, comme un clic sur son numéro.
    fireEvent.keyDown(curseur, { key: 'Enter' })
    const fiche = screen.getByRole('dialog')
    expect(fiche).toHaveTextContent('Cliente o2')
    fireEvent.click(within(fiche).getByRole('button', { name: 'Fechar' }))
    expect(curseur).toHaveFocus()
    expect([...container.querySelectorAll('.bh li')].map((li) => propre(li.textContent))).toEqual(['PinturaCH-001 · previsto 40%77,9%', 'TelhadoCH-002 · previsto 25%-12,7%'])
    expect(container.querySelector('.bh .neg')).toHaveTextContent('-12,7%')
  })

  it('sans aucun chantier en cours, les colonnes prennent toute la largeur', () => {
    etat.tables.chantiers = [obra('o1', 'Pintura', { statut: 'Terminé' })]
    const { container } = ouvrir()
    expect(container.querySelector('.bh')).toBeNull()
    expect(container.querySelector('.rn-top.so .rn-hist')).not.toBeNull()
  })
})

describe('chiffre d’affaires', () => {
  const caDe = (titre: string) => montants(carte(titre))['Volume de negócios']

  it('le plus grand entre le prix, les situations validées ou payées et les factures du chantier', () => {
    etat.tables.situations = [
      { id: 's1', chantier_id: 'o2', statut: 'validée', travaux: [{ quantite: 10, prixUnit: 300, avancement: 50 }] },
      { id: 's2', chantier_id: 'o2', statut: 'brouillon', travaux: [{ quantite: 1, prixUnit: 90000, avancement: 100 }] },
    ]
    ouvrir({ documents: [facture('F-1', 12000, { chantierId: 'o1' })] as unknown as Props['documents'] })
    expect(caDe('Pintura')).toBe('12 000 €')
    expect(caDe('Telhado')).toBe('1 500 €')
  })

  it('une ancienne situation au seul nom du chantier compte pour lui, jamais deux fois si un autre le porte aussi', () => {
    etat.tables.situations = [{ id: 's1', chantier: 'Telhado', statut: 'payée', travaux: [{ quantite: 1, prixUnit: 30000, avancement: 100 }] }]
    const { unmount } = ouvrir()
    expect(caDe('Telhado')).toBe('30 000 €')
    unmount()
    etat.tables.chantiers = [obra('o1', 'Telhado', { budget: '1000' }), obra('o2', 'Telhado', { budget: '1000' })]
    ouvrir()
    expect([...document.querySelectorAll('.rn-c')].map((c) => montants(c)['Volume de negócios'])).toEqual(['1 000 €', '1 000 €'])
  })

  it('une facture au client de deux chantiers n’est comptée nulle part, et l’écran le dit', () => {
    etat.tables.chantiers = [obra('o1', 'Pintura', { client: 'Cliente A' }), obra('o2', 'Telhado', { client: 'Cliente A' })]
    const aller = vi.fn()
    ouvrir({ aller, documents: [facture('F-1', 50000, { clientName: 'Cliente A' }), facture('F-2', 60000, { clientName: 'Cliente A' })] as unknown as Props['documents'] })
    expect([caDe('Pintura'), caDe('Telhado')]).toEqual(['10 000 €', '10 000 €'])
    fireEvent.click(screen.getByRole('link', { name: '2 faturas por associar a uma obra' }))
    expect(aller).toHaveBeenCalledWith('factures')
  })

  it('liste de chantiers coupée : le client a peut-être un autre chantier, sa facture ne se rattache pas, et aucun total ne se dit', () => {
    etat.coupees.add('chantiers')
    const { container } = ouvrir({ documents: [facture('F-1', 50000, { clientName: 'Cliente o1' })] as unknown as Props['documents'] })
    expect(caDe('Pintura')).toBe('10 000 €')
    expect(indicateurs(container).map((texte) => texte.includes('Lista incompleta'))).toEqual([true, true, true, true])
    expect(container.querySelector('.tcard .vazio')).toHaveTextContent('Lista incompleta')
  })

  it('liste de chantiers coupée : le nombre de factures à rattacher serait faux, il ne se dit pas', () => {
    etat.tables.chantiers = [obra('o1', 'Pintura', { client: 'Cliente A' }), obra('o2', 'Telhado', { client: 'Cliente A' })]
    etat.coupees.add('chantiers')
    ouvrir({ documents: [facture('F-1', 50000, { clientName: 'Cliente A' })] as unknown as Props['documents'] })
    expect(screen.queryByRole('link', { name: /por associar a uma obra/ })).toBeNull()
  })
})

describe('ce qui manque n’embellit aucune marge', () => {
  /** Aucun bénéfice, aucune marge, aucune note ne se dit ; `raison` les remplace. */
  const rienDeCalcule = (container: HTMLElement, raison: string) => {
    expect(indicateurs(container).slice(1).map((texte) => texte.endsWith(`— ${raison}`))).toEqual([true, true, true])
    expect(rapport('Pintura')).toBe('Lucro desta obra —')
    expect(montants(carte('Pintura'))['Margem líquida']).toBe('—')
    expect(carte('Pintura').querySelector('.st')).toHaveTextContent(raison)
    voirLeDetail('Pintura')
    expect(detail()).toHaveTextContent('Lucro líquido—')
    expect(screen.queryByRole('slider', { name: 'Dias adicionais' })).toBeNull()
  }

  it.each(['depenses', 'pointages', 'membres', 'charges_fixes', 'situations'])('%s non lues : « Não carregado », et « Tentar novamente » ne relit qu’elles', (table) => {
    etat.enEchec.add(table)
    const { container } = ouvrir()
    rienDeCalcule(container, 'Não carregado')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(etat.relues.filter((relue) => relue !== 'chantiers')).toEqual([table])
  })

  it('factures non lues : ni chiffre d’affaires ni bénéfice', () => {
    const relireDocuments = vi.fn()
    const { container } = ouvrir({ lectureDocuments: 'en échec' as Props['lectureDocuments'], relireDocuments })
    act(() => { vi.advanceTimersByTime(8000) })
    rienDeCalcule(container, 'Não carregado')
    expect(montants(carte('Pintura'))['Volume de negócios']).toBe('—')
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(relireDocuments).toHaveBeenCalled()
  })

  it.each([['compta_btp'], ['pointage'], ['equipes'], ['comptabilite'], ['situations']])('module %s fermé à ce compte : « Sem acesso »', (module) => {
    const { container } = ouvrir({ droits: ferme({ modules: [module] }) })
    rienDeCalcule(container, 'Sem acesso')
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull()
  })

  it.each(['membres', 'situations'])('%s coupés : « Lista incompleta », ni marge ni bénéfice', (table) => {
    etat.coupees.add(table)
    const { container } = ouvrir()
    rienDeCalcule(container, 'Lista incompleta')
  })

  it('dépenses coupées : « pelo menos », et le dépassement seul se dit', () => {
    etat.coupees.add('depenses')
    const { container } = ouvrir()
    rienDeCalcule(container, 'Lista incompleta')
    expect(montants(carte('Pintura')).Materiais).toMatch(/pelo menos.*1 000,50/)
    expect(lignesDuTableau().map((ligne) => ligne[3])).toEqual(['—', '+612,50 €', '—'])
  })

  it('pointages coupés : les heures viennent de la vue, qui les a toutes', () => {
    etat.coupees.add('pointages')
    etat.vue.mockResolvedValue(new Response(JSON.stringify({ rentabilite: [
      { chantier_id: 'o1', detail_ouvriers: [{ employe: 'Ana Chefe', heures: 100 }, { employe: 'Outro', heures: '200' }, null] }, { chantier_id: 'o2', detail_ouvriers: [] }, { chantier_id: 'o4', detail_ouvriers: [] }, null,
    ] })))
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 12, 0) })
    ouvrir()
    return screen.findByRole('table').then(() => {
      // 100 h à 30 €, 200 h à 22 €.
      expect(montants(carte('Pintura'))['Mão de obra']).toBe('−7 400 €')
      expect(montants(carte('Telhado'))['Mão de obra']).toBe('0 €')
    })
  })

  it('pointages coupés et vue illisible : au moins les heures reçues, aucun bénéfice', async () => {
    etat.coupees.add('pointages')
    const alerte = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let ecran!: ReturnType<typeof render>
    await act(async () => { ecran = ouvrir() })
    expect(alerte).toHaveBeenCalled()
    rienDeCalcule(ecran.container, 'Lista incompleta')
    expect(montants(carte('Pintura'))['Mão de obra']).toMatch(/pelo menos.*740/)
  })

  it('serveur muet : l’écran attend, puis s’ouvre en disant ce qui manque', () => {
    etat.enLecture.add('depenses')
    const { container } = ouvrir()
    expect(container.querySelector('.kpi')).toBeNull()
    act(() => { vi.advanceTimersByTime(8000) })
    rienDeCalcule(container, 'Não carregado')
  })
})

describe('lignes abîmées', () => {
  it('ne font ni plantage, ni total faux', () => {
    etat.tables.pointages.push(heures('o1', 'Outro', 'abc'), heures('o1', 'Outro', null), {}, { chantier: '', heuresTravaillees: 999 })
    etat.tables.depenses.push(despesa('o1', 'materiaux', 'abc'), despesa('o1', 'materiaux', Number.NaN), despesa(null, 'materiaux', 5000), despesa('o9', 'materiaux', 5000))
    etat.tables.situations = [{ id: 's', chantier_id: 'o1', statut: 'validée', travaux: [null, { quantite: 'x' }] }, { id: 't', statut: 'payée' }]
    ouvrir({ documents: [null, {}] as unknown as Props['documents'] })
    expect(rapport('Pintura')).toBe('Esta obra rendeu-lhe 7 792,87 € (77,9% de 10 000 €)')
  })

  it('une dépense sans chantier ne va pas à un chantier sans titre', () => {
    etat.tables.chantiers.push(obra('o6', '', { budget: '2000' }))
    etat.tables.depenses.push(despesa(null, 'materiaux', 700))
    const { container } = ouvrir()
    expect([...container.querySelectorAll('.rn-c')].map((c) => montants(c).Materiais)).toEqual(['−1 000,50 €', '0 €', '0 €', '0 €'])
  })

  it('un pointage rattaché à un chantier et portant le nom d’un autre ne compte qu’une fois', () => {
    etat.tables.pointages = [heures('o1', 'Outro', 10, { chantier: 'Telhado' })]
    ouvrir()
    expect([montants(carte('Pintura'))['Mão de obra'], montants(carte('Telhado'))['Mão de obra']]).toEqual(['−220 €', '0 €'])
  })
})

describe('marge prévue', () => {
  it('celle de la fiche, sinon l’objectif réglé, dit au survol du titre', () => {
    ouvrir()
    expect(screen.getByRole('columnheader', { name: /Margem prev\./ })).toHaveAttribute('title', 'Sem margem na ficha da obra: objetivo de margem da Contabilidade IA, 25%')
  })

  it.each([['pas réglé', false], ['pas lu', true]])('objectif %s : tiret, ni budget ni écart', (_cas, enEchec) => {
    if (enEchec) etat.reglagesEnEchec = true
    else etat.reglages = { ...etat.reglages, objectif_marge_pct: 0 }
    ouvrir()
    expect(lignesDuTableau().map((ligne) => [ligne[1], ligne[3], ligne[4]])).toEqual([['3 900 €', '-1 890 €', '40%'], ['—', '—', '—'], ['—', '—', '—']])
  })
})

describe('après impôt', () => {
  const taux = (juridiction: string, type_charge: string, regime: string, valeur: number) => (
    { id: `${juridiction}${type_charge}${regime}`, juridiction, type_charge, regime, taux: valeur, seuil_min: null, seuil_max: null, date_debut_validite: '2026-01-01', date_fin_validite: null, source_reglementaire: 'essai', description: null })
  const apres = () => lignesDe(detail()!.querySelectorAll('ul.fr-l')[1])

  beforeEach(() => {
    etat.taux = [
      taux('PT', 'tsu_patronal', 'lda', 20), taux('PT', 'irc_seuil_pme', 'all', 10), taux('PT', 'cotisations_sociales', 'eni', 20), taux('FR', 'cotisations_sociales', 'ei', 40),
      taux('FR', 'charges_patronales', 'sarl', 40), taux('FR', 'is_seuil_pme', 'all', 10),
    ]
  })

  it('société portugaise : IRC, même si l’écran est en français, et bénéfice − impôt = net', () => {
    etat.locale = 'fr'
    ouvrir()
    voirLeDetail('Pintura')
    // 10 % de 7 792,87 € : le bénéfice de la carte, sans charge des salariés, déjà comprise dans leur coût horaire.
    expect(apres()).toEqual(['IRC estimé779,29 €7,8%', 'Net après impôt7 013,58 €70,1%'])
    expect(rapport('Pintura')).toContain('7 792,87 €')
  })

  it('société française : IS, même si l’écran est en portugais', () => {
    etat.reglages = { ...etat.reglages, country: 'FR', statut_juridique: 'sarl' }
    ouvrir({ artisan: societe({ country: 'FR', language: 'fr' }) })
    voirLeDetail('Pintura')
    expect(apres()).toEqual(['IS estimado779,29 €7,8%', 'Líquido após impostos7 013,58 €70,1%'])
  })

  it.each([
    ['PT', 'eni', 'Líquido antes do IRS'], ['FR', 'ei', 'Líquido antes do imposto sobre o rendimento'],
  ])('indépendant (%s, %s) : ses cotisations, pas d’impôt inventé', (country, statut, net) => {
    etat.reglages = { ...etat.reglages, country, statut_juridique: statut }
    ouvrir({ artisan: societe({ country, language: country.toLowerCase() }) })
    voirLeDetail('Pintura')
    expect(apres()).toHaveLength(2)
    expect(apres()[0]).toMatch(/^Encargos sociais estimados/)
    expect(apres()[1]).toContain(net)
    // Trop long pour la rangée d'un petit téléphone : il se replie, le montant reste dans la carte.
    expect(within(detail()!).getByText(net)).toHaveStyle({ whiteSpace: 'normal' })
  })

  it.each([['lu', []], ['en vigueur pour cette société', [taux('FR', 'is_seuil_pme', 'all', 10), taux('PT', 'tsu_patronal', 'lda', 20), taux('PT', 'derrama_municipal', 'all', 1)]]])('aucun taux %s : le dit, sans charges à zéro', (_cas, lus) => {
    etat.taux = lus
    ouvrir()
    voirLeDetail('Pintura')
    expect(detail()).toHaveTextContent('Após impostos: não carregado')
    expect(detail()!.querySelectorAll('ul.fr-l')).toHaveLength(1)
  })
})

describe('après impôt, sans les réglages', () => {
  it('la forme de la société n’est pas lue : aucun impôt d’une autre', () => {
    etat.reglagesEnEchec = true
    etat.taux = [{ id: 't', juridiction: 'PT', type_charge: 'irc_seuil_pme', regime: 'all', taux: 10, seuil_min: null, seuil_max: null, date_debut_validite: '2026-01-01', date_fin_validite: null }]
    ouvrir()
    voirLeDetail('Pintura')
    expect(detail()).toHaveTextContent('Após impostos: não carregado')
  })
})

describe('détail et simulateur', () => {
  it('jours, ouvriers et surcoût changent le bénéfice, la marge et la note ; Reiniciar rend les chiffres de la fiche', () => {
    ouvrir()
    voirLeDetail('Pintura')
    expect(simulation()).toEqual(['Novo lucro 7 792,87 €', 'Nova margem 77,9%', 'Impacto 0 €'])
    regler('Dias adicionais', '2')
    regler('Operários adicionais', '1')
    regler('Custo extra (€)', '100')
    // 2 × 183,93 + 14 jours × 8 h × 22 € + 100
    expect(simulation()).toEqual(['Novo lucro 4 861,01 €', 'Nova margem 48,6%', 'Impacto -2 931,86 €', 'Nova nota 9/10', 'Lucro / dia útil 347,22 €'])
    expect(screen.getByLabelText('Dias adicionais')).toHaveAttribute('aria-valuetext', '2 dias úteis')
    fireEvent.click(screen.getByRole('button', { name: 'Reiniciar' }))
    expect(simulation()).toEqual(['Novo lucro 7 792,87 €', 'Nova margem 77,9%', 'Impacto 0 €'])
  })

  it('le simulateur n’écrit rien : ni navigateur, ni serveur', () => {
    const ecrire = vi.spyOn(Storage.prototype, 'setItem')
    const envoyer = vi.spyOn(globalThis, 'fetch')
    ouvrir()
    voirLeDetail('Pintura')
    regler('Dias adicionais', '5')
    regler('Operários adicionais', '2')
    regler('Custo extra (€)', '900')
    fireEvent.click(within(detail()!).getByRole('button', { name: 'Fechar' }))
    voirLeDetail('Pintura')
    expect(simulation()).toEqual(['Novo lucro 7 792,87 €', 'Nova margem 77,9%', 'Impacto 0 €'])
    expect([ecrire.mock.calls, envoyer.mock.calls, etat.vue.mock.calls]).toEqual([[], [], []])
    expect(rapport('Pintura')).toBe('Esta obra rendeu-lhe 7 792,87 € (77,9% de 10 000 €)')
  })

  it('jours en plus sur un chantier sans aucun coût : ils ne coûtent rien, mais le retard baisse la note, et cela se dit', () => {
    etat.tables = { chantiers: [obra('o1', 'Pintura')] }
    ouvrir()
    voirLeDetail('Pintura')
    regler('Dias adicionais', '10')
    expect(simulation()).toEqual(['Novo lucro 10 000 €', 'Nova margem 100%', 'Impacto 0 €', 'Nova nota 8/10', 'Lucro / dia útil 454,55 €'])
  })

  it('double clic sur la carte : le second ne tombe pas sur un bouton de la fiche qui vient d’arriver, ni de celle déjà ouverte où l’écran revient', () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 12, 0) })
    ouvrir()
    const croix = () => within(detail()!).getByRole('button', { name: 'Fechar' })
    for (let fois = 0; fois < 2; fois++) {
      fireEvent.click(within(carte('Pintura')).getAllByRole('link')[0], { detail: 1 })
      fireEvent.click(croix(), { detail: 2 })
      expect(detail()).not.toBeNull()
    }
    fireEvent.click(croix(), { detail: 1 })
    expect(detail()).toBeNull()
  })

  it.each(['-500', '', 'abc'])('un surcoût « %s » ne compte pas', (saisi) => {
    ouvrir()
    voirLeDetail('Pintura')
    regler('Custo extra (€)', saisi)
    expect(simulation()).toEqual(['Novo lucro 7 792,87 €', 'Nova margem 77,9%', 'Impacto 0 €'])
  })

  it('les hypothèses d’un chantier ne passent pas à l’autre', () => {
    ouvrir()
    voirLeDetail('Pintura')
    regler('Dias adicionais', '5')
    voirLeDetail('Telhado')
    expect(detail()).toHaveAccessibleName('Detalhe da obra: Telhado')
    expect(screen.getByLabelText('Dias adicionais')).toHaveValue('0')
  })

  it('le clavier va au détail, puis revient au lien qui l’avait ouvert', () => {
    ouvrir()
    const lien = within(carte('Telhado')).getAllByRole('link')[0]
    lien.focus()
    fireEvent.click(lien)
    expect(detail()).toHaveFocus()
    fireEvent.click(within(detail()!).getByRole('button', { name: 'Fechar' }))
    expect(detail()).toBeNull()
    expect(lien).toHaveFocus()
  })

  it('une ligne du tableau ouvre aussi le détail', () => {
    ouvrir()
    fireEvent.click(within(screen.getByRole('table')).getByText('Telhado'))
    expect(detail()).toHaveAccessibleName('Detalhe da obra: Telhado')
  })

  it('chantier en perte : jours de trop, en rouge', () => {
    ouvrir()
    voirLeDetail('Telhado')
    expect(detail()).toHaveTextContent('dia útil 10')
    expect(detail()!.querySelector('.rn-two .st.bad')).toHaveTextContent('2 dias a mais')
    expect(detail()!.querySelector('.rn-k .bad')).toHaveTextContent('-127,43 €')
  })

  it('chantier à venir sans dépense : il le dit, et répartit sur la durée prévue', () => {
    ouvrir()
    voirLeDetail('Garagem')
    expect(detail()).toHaveTextContent('Nenhum custo registado')
    expect(detail()).toHaveTextContent('Custos repartidos pela duração prevista.')
    expect(propre(carte('Garagem').querySelector('.c2 small')?.textContent)).toContain('por começar')
  })

  it('chantier sans dates : aucun chiffre par jour, curseurs arrêtés, surcoût possible', () => {
    etat.tables.chantiers = [obra('o1', 'Pintura', { dateDebut: '', dateFin: '' })]
    ouvrir()
    voirLeDetail('Pintura')
    expect(detail()).toHaveTextContent('Sem datas')
    expect(chiffres().filter(Boolean).slice(1)).toEqual(['Duração da obra | —', 'Lucro / dia útil | —', 'Projeção mensal (22 dias úteis) | —'])
    expect(screen.getByLabelText('Dias adicionais')).toBeDisabled()
    regler('Custo extra (€)', '100')
    expect(simulation()[2]).toBe('Impacto -100 €')
  })

  it('chantier qui travaille le samedi : 26 jours par mois, « dias de trabalho »', () => {
    etat.tables.chantiers = [obra('o1', 'Pintura', { joursTravail: { semaine: [1, 2, 3, 4, 5, 6] } })]
    ouvrir()
    voirLeDetail('Pintura')
    expect(chiffres().at(-1)).toMatch(/^Projeção mensal \(26 dias de trabalho\)/)
  })

  it('« Desvio orçamento vs real » mène à la ligne du tableau, surlignée un instant', () => {
    ouvrir()
    fireEvent.click(within(carte('Telhado')).getAllByRole('link')[1])
    const ligne = document.getElementById('rn-r-o2')
    expect(ligne).toHaveFocus()
    expect(ligne).toHaveClass('rn-flash')
    act(() => { vi.advanceTimersByTime(1600) })
    expect(ligne).not.toHaveClass('rn-flash')
  })
})

it('au téléphone, cinq cartes puis toutes', () => {
  etat.tables.chantiers = Array.from({ length: 8 }, (_, i) => obra(`o${i + 1}`, `Obra ${i + 1}`))
  const { container } = ouvrir()
  expect(container.querySelector('.rn-grid')).toHaveClass('curta')
  fireEvent.click(screen.getByRole('button', { name: 'Mostrar mais 3' }))
  expect(container.querySelector('.rn-grid')).not.toHaveClass('curta')
  expect(within(carte('Obra 6')).getAllByRole('link')[0]).toHaveFocus()
})

describe('coûts horaires', () => {
  const CLE = 'fixit_couts_horaires_fiche-1'
  const ouvrirFenetre = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Custos horários' }))
    return screen.getByRole('dialog')
  }

  it('enregistrés sous la clé de toujours, ils changent la main-d’œuvre', () => {
    ouvrir()
    const fenetre = ouvrirFenetre()
    expect(fenetre).toHaveTextContent('encargos incluídos')
    regler('Operário (€/h)', '50')
    expect(localStorage.getItem(CLE)).toBeNull()
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Guardar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(JSON.parse(localStorage.getItem(CLE)!)).toMatchObject({ ouvrier: 50, chef_chantier: 30 })
    expect(montants(carte('Pintura'))['Mão de obra']).toBe('−1 300 €')
    expect(etat.succes).toHaveBeenCalledWith('Custos horários atualizados')
  })

  it('Cancelar ne change rien', () => {
    ouvrir()
    const fenetre = ouvrirFenetre()
    regler('Operário (€/h)', '50')
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Cancelar' }))
    expect(localStorage.getItem(CLE)).toBeNull()
    expect(montants(carte('Pintura'))['Mão de obra']).toBe('−740 €')
  })

  it.each<[string, (fenetre: HTMLElement) => void]>([
    ['la croix', (fenetre) => fireEvent.click(within(fenetre).getAllByRole('button', { name: 'Fechar' })[0])],
    ['Échap', (fenetre) => fireEvent.keyDown(fenetre, { key: 'Escape' })],
  ])('fermée par %s : rien de gardé, et la fenêtre rouvre sur les anciens coûts', (_geste, quitter) => {
    const ecrire = vi.spyOn(Storage.prototype, 'setItem')
    ouvrir()
    const fenetre = ouvrirFenetre()
    regler('Operário (€/h)', '50')
    quitter(fenetre)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(ecrire).not.toHaveBeenCalled()
    expect(montants(carte('Pintura'))['Mão de obra']).toBe('−740 €')
    ouvrirFenetre()
    expect(screen.getByLabelText('Operário (€/h)')).toHaveValue(22)
  })

  it('écran quitté par le Retour du téléphone, fenêtre ouverte : rien de gardé', () => {
    const { unmount } = ouvrir()
    ouvrirFenetre()
    regler('Operário (€/h)', '50')
    unmount()
    expect(localStorage.getItem(CLE)).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it.each(['storage', EVENEMENT_STOCKAGE_RESTAURE])('coûts changés ailleurs pendant que la fenêtre est ouverte (%s) : elle les montre, et ne les écrase pas', (evenement) => {
    ouvrir()
    const fenetre = ouvrirFenetre()
    regler('Operário (€/h)', '50')
    localStorage.setItem(CLE, JSON.stringify({ ouvrier: 23, chef_chantier: 35, conducteur_travaux: 41, secretaire: 21, gerant: 60, autre: 12 }))
    act(() => { window.dispatchEvent(new Event(evenement)) })
    expect(screen.getByLabelText('Encarregado (€/h)')).toHaveValue(35)
    expect(screen.getByLabelText('Operário (€/h)')).toHaveValue(50)
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Guardar' }))
    expect(JSON.parse(localStorage.getItem(CLE)!)).toEqual({ ouvrier: 50, chef_chantier: 35, conducteur_travaux: 41, secretaire: 21, gerant: 60, autre: 12 })
  })

  it('nombre que le navigateur ne lit pas (« 1.234,56 ») : la fenêtre le dit, rien n’est enregistré', () => {
    ouvrir()
    const fenetre = ouvrirFenetre()
    const champ = screen.getByLabelText('Operário (€/h)')
    fireEvent.change(champ, { target: { value: '' } })
    Object.defineProperty(champ, 'validity', { value: { badInput: true, valid: false } })
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Guardar' }))
    expect(within(fenetre).getByRole('alert')).toBeInTheDocument()
    expect(localStorage.getItem(CLE)).toBeNull()
  })

  it.each(['', '0', '-3'])('« %s » est refusé, la saisie reste', (saisi) => {
    ouvrir()
    const fenetre = ouvrirFenetre()
    regler('Operário (€/h)', saisi)
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Guardar' }))
    expect(fenetre).toHaveTextContent('Indique um custo superior a zero para cada função.')
    expect(screen.getByLabelText('Operário (€/h)')).toHaveAttribute('aria-invalid', 'true')
    expect(localStorage.getItem(CLE)).toBeNull()
  })

  it('navigateur qui refuse l’écriture : la fenêtre le dit et garde la saisie', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    ouvrir()
    const fenetre = ouvrirFenetre()
    regler('Operário (€/h)', '50')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Guardar' }))
    expect(within(fenetre).getByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText('Operário (€/h)')).toHaveValue(50)
    expect(etat.succes).not.toHaveBeenCalled()
  })

  it.each(['{', '[]', 'null'])('réglage abîmé « %s » : les coûts proposés', (abime) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    localStorage.setItem(CLE, abime)
    ouvrir()
    expect(montants(carte('Pintura'))['Mão de obra']).toBe('−740 €')
  })

  it('compte en lecture seule : étiquette, champs bloqués, rien à enregistrer', () => {
    ouvrir({ droits: ferme({ modules: ['rentabilite'] }) })
    expect(screen.getByText('Só leitura')).toBeInTheDocument()
    const fenetre = ouvrirFenetre()
    expect(screen.getByLabelText('Operário (€/h)')).toBeDisabled()
    expect(within(fenetre).queryByRole('button', { name: 'Guardar' })).toBeNull()
    expect(within(fenetre).queryByRole('button', { name: 'Cancelar' })).toBeNull()
    fireEvent.submit(fenetre.querySelector('form') ?? fenetre)
    fireEvent.click(within(fenetre).getAllByRole('button', { name: 'Fechar' }).at(-1)!)
    expect(localStorage.getItem('fixit_couts_horaires_fiche-1')).toBeNull()
    expect(etat.succes).not.toHaveBeenCalled()
  })
})

describe('rien à montrer', () => {
  it('chantiers fermés à ce compte (comptable) : « Sem acesso », jamais une invitation à en créer', () => {
    ouvrir({ droits: ferme({ modules: ['chantiers', 'equipes', 'pointage'] }) })
    expect(screen.getByText('Sem acesso')).toBeInTheDocument()
    // Le serveur peut lui rendre ses propres chantiers, sans montant : aucun total n'en sort.
    expect(document.querySelectorAll('.kpi, .rn-c')).toHaveLength(0)
    expect(screen.queryByText(/Crie as suas obras/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull()
  })

  it('chantiers non lus : « Tentar novamente » les relit', () => {
    etat.enEchec.add('chantiers')
    ouvrir()
    expect(screen.queryByText('Nenhuma obra')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(etat.relues).toEqual(['chantiers'])
  })

  it('compte vide : un lien vers les chantiers', () => {
    etat.tables.chantiers = []
    const aller = vi.fn()
    ouvrir({ aller })
    expect(screen.getByText('Nenhuma obra')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Ver as obras' }))
    expect(aller).toHaveBeenCalledWith('chantiers')
  })

  it('des chantiers sans aucun montant : il le dit autrement', () => {
    etat.tables = { chantiers: [obra('o1', 'Pintura', { budget: '' })] }
    ouvrir()
    expect(screen.getByText('Nenhum valor registado')).toBeInTheDocument()
  })

  it('un nom sans espace se coupe au lieu d’élargir l’écran ; un nom ordinaire n’est pas touché', () => {
    const long = 'Impermeabilizacao'.repeat(3)
    etat.tables.chantiers = [obra('c1', long, { client: long }), obra('c2', 'Telhado')]
    const { container } = ouvrir()
    fireEvent.click(carte(long).querySelector('.rn-links a')!)
    const coupes = [...container.querySelectorAll<HTMLElement>('[style*="overflow-wrap"]')].map((e) => e.textContent ?? '')
    expect(coupes.filter((texte) => !texte.includes(long))).toEqual([])
    expect(container.querySelectorAll('.rn-det .c2 [style*="overflow-wrap"]')).toHaveLength(2)
    expect(container.querySelectorAll('.rn-cmp .c2 [style*="overflow-wrap"]')).toHaveLength(1)
  })
})
