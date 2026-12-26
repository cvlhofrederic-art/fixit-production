/**
 * Écrans Recettes et Statistiques du design final d'une société BTP (components/dashboard/final/{recettes,statistiques}),
 * montés avec leurs vrais calculs : seules les lectures sont simulées. Les règles ont leurs propres tests (btp-painel,
 * btp-recettes, btp-statistiques) ; ici, ce que l'écran montre dans les deux langues, selon les droits du compte et pendant
 * la lecture.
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
  demandees: [] as unknown[],
  signalerChargementImpossible: vi.fn(),
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: (options: { table: string }) => {
    etat.demandees.push(options)
    const { table } = options
    return {
      items: etat.tables[table] ?? etat.vide, loading: etat.enLecture.has(table), error: etat.enEchec.has(table) ? 'Erreur de chargement' : null,
      coupee: etat.coupees.has(table),
    }
  },
  signalerChargementImpossible: etat.signalerChargementImpossible,
}))

import RecettesFinal from '@/components/dashboard/final/recettes/RecettesFinal'
import StatistiquesFinal from '@/components/dashboard/final/statistiques/StatistiquesFinal'
import { acompte, avoir, devis, facture } from '../helpers/documents-btp'
import { indicateurs, paroles, propre, texteDe, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof RecettesFinal>[0]
const ECRANS = { Recettes: RecettesFinal, Statistiques: StatistiquesFinal }

/** Trois mois de factures ; en décembre, un acompte sur devis payé, une facture qui attend et une en retard. */
const DOCUMENTS = [
  facture('FT-1', 4000, { docDate: '2026-10-08', status: 'paid', paidAt: '2026-11-05', chantierId: 'o1' }),
  facture('FT-2', 6000, { docDate: '2026-11-10', status: 'paid', paidAt: '2026-12-02', clientName: 'Cliente B', docTitle: 'Muro de suporte' }),
  facture('FT-3', 3000, { docDate: '2026-12-01', paymentDue: '2026-12-20', chantierId: 'o1' }),
  facture('FT-4', 2000, { docDate: '2026-12-15', paymentDue: '2027-01-15', clientName: 'Cliente B' }),
  acompte('AD-1', 1500, 'ORC-3', { docDate: '2026-12-16', status: 'paid', paidAt: '2026-12-18', clientName: 'Cliente C' }),
  avoir('NC-1', 500, 'FT-2', { docDate: '2026-12-19', clientName: 'Cliente B' }),
  devis('ORC-1', 4000, { docDate: '2026-10-01', status: 'signe', chantierId: 'o1' }),
  devis('ORC-2', 9000, { docDate: '2026-11-03', docTitle: 'Terraço' }),
  devis('ORC-3', 12000, { docDate: '2026-12-10', status: 'accepte', clientName: 'Cliente C', docTitle: 'Fachada' }),
  devis('', 700, { status: 'brouillon' }),
]

let numero = 0
const proprietes = (plus: Partial<Props> = {}): Props => {
  numero += 1 // une société par test : les lectures sont gardées d'une visite à l'autre
  return {
    artisan: { id: `fiche-${numero}`, user_id: `compte-${numero}`, company_name: 'Sociedade Exemplo', language: 'pt' } as unknown as Props['artisan'],
    documents: DOCUMENTS as unknown as Props['documents'], lectureDocuments: 'faite', relireDocuments: vi.fn(),
    droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), ...plus,
  }
}
const ouvrir = (ecran: keyof typeof ECRANS, plus: Partial<Props> = {}) => {
  const Ecran = ECRANS[ecran]
  const props = proprietes(plus)
  // Comme dans la page : l'écran est ouvert quand la base répond, ou échoue, pour les devis et factures.
  const rendu = render(<Ecran {...props} lectureDocuments="en cours" />)
  rendu.rerender(<Ecran {...props} />)
  return { ...rendu, props }
}
const carte = (titre: string | RegExp) => screen.getByRole('heading', { level: 2, name: titre }).closest<HTMLElement>('.card')!
/** La bande du mois : nom et valeur de chacun de ses quatre chiffres. */
const bande = (container: HTMLElement) => [...container.querySelectorAll('.mb-v')].map((e) => [e.querySelector('.l')?.textContent, e.querySelector('b')?.textContent?.replace(/\s/g, ' ')])
const infobulleDe = (graphique: HTMLElement) => graphique.querySelector<HTMLElement>('.ax-tip')!
/** Lignes d'un tableau, une cellule après l'autre. */
const lignesDe = (zone: HTMLElement) => within(zone).getAllByRole('row').slice(1)
  .map((ligne) => within(ligne).getAllByRole('cell').map((cellule) => texteDe(cellule.querySelector('.c2') ?? cellule) || cellule.textContent))

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10, 0) })
  etat.locale = 'pt'
  etat.demandees = []
  etat.enLecture.clear()
  etat.enEchec.clear()
  etat.coupees.clear()
  etat.tables = {
    chantiers: [
      { id: 'o2', titre: 'Pintura', client: 'Cliente D', statut: 'Terminé', created_at: '2026-02-01T09:00:00Z', dateDebut: '2026-10-01', dateFin: '2026-11-20' },
      { id: 'o1', titre: 'Telhado · Rua de Cima', client: 'Cliente A', ville: 'Braga', statut: 'En cours', created_at: '2026-01-01T09:00:00Z' },
    ],
    depenses: [{ id: 'd1', amount: 1200.5, date: '2026-12-04' }, { id: 'd2', amount: 2000, date: '2026-11-04' }],
  }
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Recettes', () => {
  it('en portugais', () => {
    const { container } = ouvrir('Recettes')
    expect(screen.getByRole('heading', { level: 1, name: 'Receitas' })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent('Fluxo de tesouraria e recebimentos')
    expect(screen.getByText('Rubrica')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Dezembro de 2026' })).toHaveTextContent('Mês em curso')
    expect(bande(container)).toEqual([['VN faturado', '6 000 €'], ['Despesas totais', '1 200,50 €'], ['Líquido no bolso', '4 799,50 €'], ['Margem', '80%']])
    expect(indicateurs(container)).toEqual([
      'Faturado 2026 16 000 € recebido 11 000 €', 'Recebimentos dezembro 7 000 €+75,0 %vsnovembro 3 operações',
      'Por receber 5 000 € faturas e adiantamentos por pagar', 'Cobrança 68,8%médio',
    ])
    expect(lignesDe(carte('Recebimentos recentes'))).toEqual([
      ['19/12/2026', 'NC-1 Nota de crédito', 'Cliente B', 'Sem obra', '−500 €'], ['18/12/2026', 'AD-1 Adiantamento', 'Cliente C', 'Sem obra', '+1 500 €'],
      ['02/12/2026', 'FT-2 Única', 'Cliente B', 'Muro de suporte Sem obra', '+6 000 €'], ['05/11/2026', 'FT-1 Única', 'Cliente A', 'Telhado CH-001 · Braga', '+4 000 €'],
    ])
  })

  it('en français : mêmes chiffres, mots français', () => {
    etat.locale = 'fr'
    const { container } = ouvrir('Recettes')
    expect(screen.getByRole('heading', { level: 1, name: 'Recettes' })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent('Flux de trésorerie et encaissements')
    expect(screen.getByRole('region', { name: 'Décembre 2026' })).toHaveTextContent('Mois en cours')
    expect(bande(container)).toEqual([['CA facturé', '6 000 €'], ['Dépenses totales', '1 200,50 €'], ['Net en poche', '4 799,50 €'], ['Marge', '80%']])
    expect(indicateurs(container)).toEqual([
      'Facturé 2026 16 000 € encaissé 11 000 €', 'Encaissements décembre 7 000 €+75,0 %vsnovembre 3 opérations',
      'À encaisser 5 000 € factures et acomptes à payer', 'Recouvrement 68,8%moyen',
    ])
    expect(lignesDe(carte('Encaissements récents')).map((ligne) => ligne[1])).toEqual(['NC-1 Avoir', 'AD-1 Acompte', 'FT-2 Unique', 'FT-1 Unique'])
    expect(lignesDe(carte('Encaissements récents')).map((ligne) => ligne[3])).toEqual(['Sans chantier', 'Sans chantier', 'Muro de suporte Sans chantier', 'Telhado CH-001 · Braga'])
  })

  it('le graphique : douze mois, celui en cours marqué, le détail au clavier et les mêmes chiffres pour un lecteur d’écran', () => {
    const { container } = ouvrir('Recettes')
    const zone = screen.getByRole('slider', { name: 'Recebimentos por mês · 2026' })
    const colonnes = [...zone.querySelectorAll<HTMLElement>('.rn-col')]
    expect(colonnes).toHaveLength(12)
    expect(colonnes.map((c) => c.classList.contains('on'))).toEqual([...Array.from({ length: 11 }, () => false), true])
    expect(colonnes.slice(-3).map((c) => c.querySelector<HTMLElement>('.b')?.style.height)).toEqual(['0%', `${(4000 / 7000) * 100}%`, '100%'])
    const lu = () => propre(zone.getAttribute('aria-valuetext'))
    expect([zone.getAttribute('aria-valuenow'), lu()]).toEqual(['12', 'Dezembro de 2026, Recebido 7 000 €, face ao mês anterior +75,0 %'])
    fireEvent.keyDown(zone, { key: 'ArrowLeft' })
    expect(infobulleDe(zone)).toHaveTextContent('Dezembro de 2026Recebido7 000 €face ao mês anterior+75,0 %')
    fireEvent.keyDown(zone, { key: 'ArrowLeft' })
    // Rien le mois d'avant : aucun écart à dire.
    expect(infobulleDe(zone).textContent?.replace(/\s/g, ' ')).toBe('Novembro de 2026Recebido4 000 €')
    expect([zone.getAttribute('aria-valuenow'), lu()]).toEqual(['11', 'Novembro de 2026, Recebido 4 000 €'])
    expect(within(container.querySelector<HTMLElement>('.cb-chart table')!).getAllByRole('row').at(-1)).toHaveTextContent('Dezembro 20267 000 €')
  })

  it('janvier : l’année recommence, l’écart se compare à décembre', () => {
    vi.setSystemTime(new Date(2027, 0, 12, 10, 0))
    const { container } = ouvrir('Recettes', { documents: [...DOCUMENTS, facture('FT-5', 3500, { docDate: '2027-01-04', status: 'paid', paidAt: '2027-01-08' })] as unknown as Props['documents'] })
    expect(indicateurs(container).slice(0, 2)).toEqual(['Faturado 2027 3 500 € recebido 3 500 €', 'Recebimentos janeiro 3 500 €−50,0 %vsdezembro 1 operação'])
    expect(screen.getByRole('heading', { level: 2, name: 'Recebimentos por mês · 2027' })).toBeInTheDocument()
  })

  it('un mois à venir : aucun écart avec le mois d’avant', () => {
    vi.setSystemTime(new Date(2027, 0, 12, 10, 0))
    ouvrir('Recettes', { documents: [facture('FT-5', 3500, { docDate: '2027-01-04', status: 'paid', paidAt: '2027-01-08' })] as unknown as Props['documents'] })
    const zone = screen.getByRole('slider', { name: 'Recebimentos por mês · 2027' })
    fireEvent.keyDown(zone, { key: 'ArrowRight' })
    fireEvent.keyDown(zone, { key: 'ArrowRight' })
    expect(propre(infobulleDe(zone).textContent)).toBe('Fevereiro de 2027Recebido0 €')
  })

  it('document sans numéro, liste gardée par le navigateur avec une ligne vide : un tiret, et l’écran s’ouvre', () => {
    ouvrir('Recettes', { documents: [null, facture('', 100, { status: 'paid' })] as unknown as Props['documents'] })
    expect(lignesDe(carte('Recebimentos recentes')).map((ligne) => ligne[1])).toEqual(['— Única'])
  })

  it('le reste à encaisser se range par délai, avec le nombre de factures', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const rang = this.parentElement ? [...this.parentElement.children].indexOf(this) : 0
      return this.classList.contains('kx') ? new DOMRect(0, 0, 60, 40) : new DOMRect(rang * 10, 0, 10, 40)
    })
    const { container } = ouvrir('Recettes', { documents: [
      facture('FT-1', 100, { paymentDue: '2026-12-22' }), facture('FT-2', 200, { paymentDue: '2026-12-23' }), facture('FT-3', 300, { paymentDue: '2026-12-30' }),
      facture('FT-4', 400, { paymentDue: '2027-01-13' }), facture('FT-5', 500, { paymentDue: '2027-01-14' }), facture('FT-6', 600, { docDate: '', paymentDue: '30 jours' }),
    ] as unknown as Props['documents'] })
    const parts = container.querySelectorAll('.kpi')[2].querySelector('.kx')!
    const bulles = [...parts.querySelectorAll('i')].map((part, i) => {
      fireEvent.pointerMove(parts, { clientX: i * 10 + 5, clientY: 5 })
      return [part.className, parts.querySelector('.kx-tip')?.textContent?.replace(/\s/g, ' ')]
    })
    expect(bulles).toEqual([
      ['c-r', 'Vencidas · 100 € · 1 fatura'], ['c-a', 'Até 7 dias · 500 € · 2 faturas'], ['c-y', 'Até 21 dias · 400 € · 1 fatura'],
      ['c-g', 'Mais tarde · 500 € · 1 fatura'], ['c-n', 'Sem vencimento · 600 € · 1 fatura'],
    ].map(([classe, texte]) => [expect.stringContaining(classe), texte]))
  })

  it('aucune facture : zéro facturé, aucun taux inventé, et la liste le dit', () => {
    const { container } = ouvrir('Recettes', { documents: [] })
    expect(indicateurs(container)).toEqual([
      'Faturado 2026 0 € recebido 0 €', 'Recebimentos dezembro 0 € 0 operações', 'Por receber 0 € faturas e adiantamentos por pagar', 'Cobrança —',
    ])
    expect(container.querySelectorAll('.kpi')[2].querySelector('.kpi-ic')).toHaveClass('k-ok')
    expect(carte('Recebimentos recentes')).toHaveTextContent('Sem atividade recente')
    expect(bande(container)[3]).toEqual(['Margem', '—'])
  })
})

describe('Statistiques', () => {
  it('en portugais', () => {
    const { container } = ouvrir('Statistiques')
    expect(screen.getByRole('heading', { level: 1, name: 'Estatísticas' })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent('Análise da atividade de construção')
    expect(bande(container)[0]).toEqual(['VN faturado', '6 000 €'])
    expect(indicateurs(container)).toEqual([
      'Faturado 16 000 €0,0 %vsnovembro Recebido 11 000 € · por receber 5 000 €', 'Obras ativas 10,0 %vsnovembro 4 orçamentos no total',
      'Taxa de conversão 66,7%+16,7 p.p.vsnovembro', 'Valor médio 8 000 €+100,0 %vsnovembro por obra assinada',
    ])
    expect([...carte(/^Faturação mensal/).querySelectorAll('.colm')].map(texteDe))
      .toEqual(['0 € Jul', '0 € Ago', '0 € Set', '4 000 € Out', '6 000 € Nov', '6 000 € Dez'])
    expect(lignesDe(carte(/^Faturação mensal/)).map((ligne) => propre(ligne.join(' '))))
      .toEqual(['Julho 2026 0 €', 'Agosto 2026 0 €', 'Setembro 2026 0 €', 'Outubro 2026 4 000 €', 'Novembro 2026 6 000 €', 'Dezembro 2026 6 000 €'])
    expect(propre(screen.getByRole('slider', { name: 'Faturação por mês' }).getAttribute('aria-valuetext'))).toBe('Dezembro de 2026, Faturado 6 000 €, face ao mês anterior 0,0 %')
    expect([...carte('Distribuição da faturação por obra').querySelectorAll('.leg li')].map((l) => l.textContent?.replace(/\s/g, ' ')))
      .toEqual(['Fachada · Cliente C12 000 €75%', 'Telhado · Rua de Cima4 000 €25%'])
    expect([...carte('Síntese financeira').querySelectorAll('.sint > div')].map(texteDe))
      .toEqual(['Faturado 16 000 €', 'Recebido 11 000 € por receber 5 000 €', 'Despesas 3 200,50 €', 'Margem bruta 12 799,50 € 80%'])
  })

  it('en français : mêmes chiffres, mots français', () => {
    etat.locale = 'fr'
    const { container } = ouvrir('Statistiques')
    expect(screen.getByRole('heading', { level: 1, name: 'Statistiques' })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent("Analyse de l'activité de construction")
    expect(indicateurs(container)).toEqual([
      'Facturé 16 000 €0,0 %vsnovembre Reçu 11 000 € · reste à recevoir 5 000 €', 'Chantiers actifs 10,0 %vsnovembre 4 devis au total',
      'Taux de conversion 66,7%+16,7 ptsvsnovembre', 'Valeur moyenne 8 000 €+100,0 %vsnovembre par chantier signé',
    ])
    expect(propre(screen.getByRole('slider', { name: 'Facturation par mois' }).getAttribute('aria-valuetext'))).toBe('Décembre 2026, Facturé 6 000 €, vs mois précédent 0,0 %')
    expect([...carte('Synthèse financière').querySelectorAll('.sint > div')].map(texteDe))
      .toEqual(['Facturé 16 000 €', 'Encaissé 11 000 € reste 5 000 € à encaisser', 'Dépenses 3 200,50 €', 'Marge brute 12 799,50 € 80%'])
  })

  it('l’anneau : au survol d’une part ou de sa légende, son pourcentage et son montant ; sinon le total', () => {
    const { container } = ouvrir('Statistiques')
    const anneau = container.querySelector<HTMLElement>('.donut-w')!
    const centre = () => anneau.querySelector('.ax-dc')?.textContent?.replace(/\s/g, ' ')
    expect(centre()).toBe('16 000 €2 obras')
    fireEvent.pointerEnter(anneau.querySelectorAll('.seg')[1])
    expect(centre()).toBe('25%4 000 €')
    expect([...anneau.querySelectorAll('.ax-h')].map((e) => [e.tagName.toLowerCase(), (e as HTMLElement).dataset.k])).toEqual([['circle', '1'], ['li', '1']])
    fireEvent.pointerEnter(anneau.querySelectorAll('.leg li')[0])
    expect(centre()).toBe('75%12 000 €')
    fireEvent.pointerLeave(anneau)
    expect(centre()).toBe('16 000 €2 obras')
    expect(anneau).not.toHaveClass('hov')
  })

  it('une perte se voit : montant en rouge, icône à surveiller', () => {
    etat.tables.depenses = [{ id: 'd1', amount: 20000, date: '2026-12-04' }]
    const { container } = ouvrir('Statistiques')
    const marge = [...carte('Síntese financeira').querySelectorAll('.sint > div')].at(-1)!
    expect(texteDe(marge)).toBe('Margem bruta -4 000 € -25%')
    expect(marge.querySelector('b')).toHaveClass('neg')
    expect(marge.querySelector('.kpi-ic')).toHaveClass('k-warn')
    expect(container.querySelector('.mb-bar')).toHaveClass('neg')
    expect([...container.querySelectorAll<HTMLElement>('.mb-bar i')].map((i) => i.style.width)).toEqual(['100%', '0%'])
  })

  it('société toute neuve : aucun taux ni moyenne, et pas de synthèse sans dépense', () => {
    etat.tables = {}
    const { container } = ouvrir('Statistiques', { documents: [] })
    expect(indicateurs(container)).toEqual(['Faturado 0 € Recebido 0 € · por receber 0 €', 'Obras ativas 0 0 orçamentos no total', 'Taxa de conversão —', 'Valor médio — por obra assinada'])
    expect(carte('Distribuição da faturação por obra')).toHaveTextContent('Nenhum orçamento assinado')
    expect(screen.queryByText('Síntese financeira')).toBeNull()
  })
})

describe('droits du compte', () => {
  const droits = (ferme: { ecrans?: string[]; modules?: string[] }) => ({
    ouvre: (ecran: string) => !ferme.ecrans?.includes(ecran), modifie: (module: string) => !ferme.modules?.includes(module),
  })

  it.each([['Recettes', 'revenus'], ['Statistiques', 'stats']] as const)('%s en lecture seule : l’étiquette', (ecran, module) => {
    const { unmount } = ouvrir(ecran, { droits: droits({ modules: [module] }) })
    expect(screen.getByText('Só leitura')).toBeInTheDocument()
    unmount()
    ouvrir(ecran)
    expect(screen.queryByText('Só leitura')).toBeNull()
  })

  it('dépenses fermées : un tiret et pourquoi, jamais une marge de 100 %', () => {
    const { container, unmount } = ouvrir('Recettes', { droits: droits({ modules: ['compta_btp'] }) })
    expect(bande(container).map(([, valeur]) => valeur)).toEqual(['6 000 €', '—', '—', '—'])
    expect([...container.querySelectorAll('.mb-v')].map((e) => e.getAttribute('title')).slice(1)).toEqual(['Sem acesso', 'Sem acesso', 'Sem acesso'])
    unmount()
    ouvrir('Statistiques', { droits: droits({ modules: ['compta_btp'] }) })
    expect([...carte('Síntese financeira').querySelectorAll('.sint > div')].map(texteDe).slice(2)).toEqual(['Despesas — Sem acesso', 'Margem bruta — Sem acesso'])
  })

  it('factures fermées : ni chiffre, ni liste', () => {
    const { container, unmount } = ouvrir('Recettes', { droits: droits({ ecrans: ['factures'] }) })
    expect(indicateurs(container).map((texte) => texte.slice(-12))).toEqual(Array.from({ length: 4 }, () => '— Sem acesso'))
    expect(carte(/^Recebimentos por mês/)).toHaveTextContent('Sem acesso')
    expect(carte('Recebimentos recentes')).toHaveTextContent('Sem acesso')
    unmount()
    const { container: stats } = ouvrir('Statistiques', { droits: droits({ ecrans: ['factures'] }) })
    expect(indicateurs(stats)[0]).toBe('Faturado — Sem acesso')
    expect(carte(/^Faturação mensal/)).toHaveTextContent('Sem acesso')
  })

  it('devis fermés : ni taux, ni répartition, ni nombre de devis', () => {
    const { container } = ouvrir('Statistiques', { droits: droits({ ecrans: ['devis'] }) })
    expect(indicateurs(container).slice(1)).toEqual(['Obras ativas 10,0 %vsnovembro', 'Taxa de conversão — Sem acesso', 'Valor médio — Sem acesso'])
    expect(carte('Distribuição da faturação por obra')).toHaveTextContent('Sem acesso')
  })

  // Le serveur ne rend alors que les chantiers où ce compte est affecté.
  it('chantiers en lecture seule : ni numéro faux, ni « sem obra », ni nombre d’obras', () => {
    const { unmount } = ouvrir('Recettes', { droits: droits({ modules: ['chantiers'] }) })
    expect(lignesDe(carte('Recebimentos recentes')).map((ligne) => ligne[3])).toEqual(['—', '—', 'Muro de suporte', 'Telhado Braga'])
    unmount()
    const { container } = ouvrir('Statistiques', { droits: droits({ modules: ['chantiers'] }) })
    expect(indicateurs(container)[1]).toBe('Obras ativas — Sem acesso')
  })
})

describe('pendant la lecture', () => {
  it.each(['Recettes', 'Statistiques'] as const)('%s : rien avant la réponse de la base ; après huit secondes, la copie du navigateur et un message', async (ecran) => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) })
    const Ecran = ECRANS[ecran]
    const props = proprietes({ lectureDocuments: 'en cours' })
    const { container, rerender } = render(<Ecran {...props} />)
    expect(screen.getByRole('status')).toHaveTextContent('A carregar…')
    await act(async () => { await vi.advanceTimersByTimeAsync(7900) })
    expect(container.querySelector('.kpi')).toBeNull()
    expect(etat.signalerChargementImpossible).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(indicateurs(container)[0]).toContain('16 000 €')
    expect(etat.signalerChargementImpossible).toHaveBeenCalledTimes(1)
    rerender(<Ecran {...props} documents={DOCUMENTS.slice(0, 1) as unknown as Props['documents']} lectureDocuments="faite" />)
    expect(indicateurs(container)[0]).toContain('4 000 €')
  })

  it.each(['chantiers', 'depenses'])('%s pas encore lus : l’écran attend', (table) => {
    etat.enLecture.add(table)
    const { container } = ouvrir('Recettes')
    expect(container.querySelector('.kpi, .mes-band')).toBeNull()
  })

  it('lectures en échec : « Não carregado », jamais un faux zéro', () => {
    etat.enEchec.add('chantiers')
    etat.enEchec.add('depenses')
    etat.tables = {}
    const { container } = ouvrir('Statistiques', { documents: [], lectureDocuments: 'en échec' })
    expect(bande(container).map(([, valeur]) => valeur)).toEqual(['—', '—', '—', '—'])
    expect(indicateurs(container)).toEqual(['Faturado — Não carregado', 'Obras ativas — Não carregado', 'Taxa de conversão — Não carregado', 'Valor médio — Não carregado'])
    expect([...carte('Síntese financeira').querySelectorAll('.sint > div')].map(texteDe).map((t) => t.replace(/^.* — /, ''))).toEqual(Array.from({ length: 4 }, () => 'Não carregado'))
  })

  // Le serveur ne rend que les lignes les plus récentes d'une longue liste, et le dit.
  it('dépenses coupées : ni total ni marge depuis le début ; le mois reste juste si la liste remonte avant lui', () => {
    etat.coupees.add('depenses')
    const { container, unmount } = ouvrir('Statistiques')
    expect([...carte('Síntese financeira').querySelectorAll('.sint > div')].map(texteDe).slice(2)).toEqual(['Despesas — Lista incompleta', 'Margem bruta — Lista incompleta'])
    expect(bande(container)[1]).toEqual(['Despesas totais', '1 200,50 €'])
    unmount()
    etat.locale = 'fr'
    etat.tables.depenses = [{ id: 'd1', amount: 1200.5, date: '2026-12-04' }, { id: 'd2', amount: 50, date: '2026-12-01' }]
    const { container: recettes } = ouvrir('Recettes')
    expect(bande(recettes).map(([, valeur]) => valeur)).toEqual(['6 000 €', '—', '—', '—'])
    expect(recettes.querySelectorAll('.mb-v')[1]).toHaveAttribute('title', 'Liste incomplète')
  })

  it('chantiers coupés : ni nombre, ni numéro faux, ni « sem obra »', () => {
    etat.coupees.add('chantiers')
    const { container, unmount } = ouvrir('Statistiques')
    expect(indicateurs(container)[1]).toBe('Obras ativas — Lista incompleta')
    unmount()
    ouvrir('Recettes')
    expect(lignesDe(carte('Recebimentos recentes')).map((ligne) => ligne[3])).toEqual(['—', '—', 'Muro de suporte', 'Telhado Braga'])
  })

  it('rien ne s’écrit : ces écrans lisent les listes sans lancer l’import des anciennes données', () => {
    ouvrir('Recettes')
    expect(etat.demandees.length).toBeGreaterThan(0)
    for (const demande of etat.demandees) expect(demande).toMatchObject({ autoImport: false, orgRole: 'pro_societe' })
  })
})

describe('les deux langues', () => {
  /** Ce qui s'écrit pareil dans les deux langues : ce que la société a saisi, « vs » et deux mois abrégés. */
  const SAISI = /^(?:Cliente [A-D]|Rubrica|Telhado.*|CH-\d+.*|Muro de suporte|Fachada.*|[A-Z]+-\d+|vs|Mai|Nov)$/

  it.each<[ecran: keyof typeof ECRANS, cas: string, props: Partial<Props>, preparer: () => void]>([
    ['Recettes', 'tout est rempli', {}, () => {}],
    ['Recettes', 'rien encore', { documents: [] }, () => { etat.tables = {} }],
    ['Recettes', 'compte sans accès', { droits: { ouvre: () => false, modifie: () => false } }, () => {}],
    ['Statistiques', 'tout est rempli', {}, () => {}],
    ['Statistiques', 'rien encore', { documents: [] }, () => { etat.tables = {} }],
    ['Statistiques', 'compte sans accès', { droits: { ouvre: () => false, modifie: () => false } }, () => {}],
  ])('%s, %s : aucun texte ne reste le même d’une langue à l’autre', (ecran, _cas, props, preparer) => {
    preparer()
    const [enPortugais, enFrancais] = ['pt', 'fr'].map((locale) => {
      etat.locale = locale
      const { container, unmount } = ouvrir(ecran, props)
      // Infobulles ouvertes.
      container.querySelectorAll('.kx').forEach((kx) => fireEvent.pointerMove(kx, { clientX: 1, clientY: 1 }))
      container.querySelectorAll('.ax-cg').forEach((graphique) => fireEvent.keyDown(graphique, { key: 'ArrowLeft' }))
      const dits = paroles(container)
      unmount()
      return dits
    })
    expect(Math.min(enPortugais.length, enFrancais.length)).toBeGreaterThan(20)
    expect([...new Set(enFrancais)].filter((texte) => enPortugais.includes(texte) && !SAISI.test(texte))).toEqual([])
  })
})
