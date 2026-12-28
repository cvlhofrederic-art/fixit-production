// Statistiques et Revenus (components/dashboard/StatsRevenusSection.tsx, mise en page V5), société BTP et artisan :
// une facture réglée par des acomptes émis SUR elle (« → Acompte » de la liste des factures) compte une seule fois.
// Défaut antérieur relevé par la relecture adverse du 02/12/2026.
//
// La règle : la facture parente porte le chiffre d'affaires ; ses acomptes sont les encaissements fractionnés de cette
// facture. Donc CA facturé = la facture ; encaissé = ses acomptes payés, plus le reste de la facture si elle est marquée
// payée ; à encaisser = la facture moins ses acomptes payés. Avant : facture ET acomptes dans le CA (20 000 € pour
// 10 000 € de travaux), et une facture marquée payée après ses acomptes encaissée deux fois.
//
// Les mêmes chiffres pour les deux rôles : l'écran est partagé (V5) et le bouton « → Acompte » existe chez l'un et
// l'autre (FacturesSection, `orgRole === 'pro_societe' || orgRole === 'artisan'`).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import type { Artisan } from '@/lib/types'
import { formatPrice } from '@/lib/utils'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/components/stats/ResumeActivite', () => ({ default: () => null }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: () => ({ items: [], loading: false, error: null }),
  signalerPlafondsAtteints: () => {},
  signalerChargementImpossible: () => {},
}))

import StatsRevenusSection from '@/components/dashboard/StatsRevenusSection'

const ARTISAN = { id: 'fiche-acomptes', user_id: 'compte-acomptes', company_name: 'BATIR TEST SAS' } as unknown as Artisan
// 16/11/2026 à midi, heure du poste : tous les documents sont du mois en cours.
const MAINTENANT = new Date(2026, 10, 16, 12)

const ligne = (description: string, totalHT: number) => ({ id: 1, description, qty: 1, unit: 'f', priceHT: totalHT, tvaRate: 20, totalHT })

const facture = (status: string) => ({
  id: 'f-10', docType: 'facture', factureSubType: 'standard', docNumber: 'FACT-2026-010', status, docDate: '2026-11-02',
  clientName: 'SCI Les Tilleuls', docTitle: 'Ravalement façade', lines: [ligne('Ravalement', 10000)],
})
const acompte1 = (status: string) => ({
  id: 'ac-1', docType: 'facture', factureSubType: 'acompte', docNumber: 'AC-2026-001', status, docDate: '2026-11-05',
  clientName: 'SCI Les Tilleuls', docTitle: 'Acompte n° 1 sur 2 (30 %) — Ravalement façade',
  parentInvoiceNumber: 'FACT-2026-010', acomptePourcentage: 30, lines: [ligne('Acompte 30 %', 3000)],
})
const acompte2 = (status: string) => ({
  id: 'ac-2', docType: 'facture', factureSubType: 'acompte', docNumber: 'AC-2026-002', status, docDate: '2026-11-12',
  clientName: 'SCI Les Tilleuls', docTitle: 'Acompte n° 2 sur 2 (70 %) — Ravalement façade',
  parentInvoiceNumber: 'FACT-2026-010', acomptePourcentage: 70, lines: [ligne('Acompte 70 %', 7000)],
})
// Modèle « acompte sur devis » : l'acompte est émis sur le devis, la facture de solde le déduit. Déjà juste, inchangé.
const ACOMPTE_SUR_DEVIS = {
  id: 'ac-9', docType: 'facture', factureSubType: 'acompte', docNumber: 'AC-2026-009', status: 'paid', docDate: '2026-11-03',
  clientName: 'EURL Martin', docTitle: 'Acompte sur devis DEV-2026-004', parentInvoiceNumber: 'DEV-2026-004',
  sourceDevisNumber: 'DEV-2026-004', lines: [ligne('Acompte 30 %', 1500)],
}
const SOLDE_DU_DEVIS = {
  id: 'f-11', docType: 'facture', docNumber: 'FACT-2026-011', status: 'pending', docDate: '2026-11-04',
  clientName: 'EURL Martin', docTitle: 'Facture de solde', sourceDevisNumber: 'DEV-2026-004',
  lines: [ligne('Travaux', 5000), ligne('Acompte déjà facturé — AC-2026-009', -1500)],
}

/**
 * Documents rangés dans le stockage du navigateur (titulaire, artisan) ou, avec `depuisLeTableauDeBord`, passés par la
 * liste du tableau de bord — le chemin réel d'une société, dont les documents sont relus depuis la base.
 */
function monter(
  activePage: 'stats' | 'revenus',
  orgRole: 'pro_societe' | 'artisan',
  documents: object[],
  depuisLeTableauDeBord = false,
) {
  if (!depuisLeTableauDeBord) localStorage.setItem(`fixit_documents_${ARTISAN.id}`, JSON.stringify(documents))
  return render(
    <StatsRevenusSection
      artisan={ARTISAN} bookings={[]} services={[]} pendingBookings={[]} completedBookings={[]}
      totalRevenue={0} activePage={activePage} orgRole={orgRole}
      savedDocuments={depuisLeTableauDeBord ? documents as never : undefined}
    />,
  )
}

const prix = (montant: number) => formatPrice(montant, 'fr')
/** Valeurs des quatre indicateurs, dans l'ordre de l'écran. */
const indicateurs = (conteneur: HTMLElement) =>
  Array.from(conteneur.querySelectorAll('.v5-kpi-v')).map((n) => n.textContent)
/** Lignes de « Encaissements récents » : [document (colonne chantier), montant]. */
const encaissements = (conteneur: HTMLElement) =>
  Array.from(conteneur.querySelectorAll('table.v5-dt tbody tr'))
    .map((tr) => [tr.children[2]?.textContent ?? '', tr.children[3]?.textContent ?? ''])
    .sort((a, b) => a[0].localeCompare(b[0]))
const sousTitreKpi = (conteneur: HTMLElement, rang: number) => conteneur.querySelectorAll('.v5-kpi-s')[rang]?.textContent
/** Étiquette de la dernière barre du graphe « CA mensuel » : le mois en cours. */
const barreDuMois = (conteneur: HTMLElement) => Array.from(conteneur.querySelectorAll('.ch-bar-v')).at(-1)?.textContent

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(MAINTENANT)
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe.each(['pro_societe', 'artisan'] as const)('Revenus (%s) — facture réglée par ses acomptes', (role) => {
  it('premier acompte payé, le reste dû : encaissé 3 000, en attente 7 000, recouvrement 30 %', () => {
    // Avant : à encaisser 17 000 € (la facture entière ET le second acompte), recouvrement 15 % (3 000 / 20 000).
    const { container } = monter('revenus', role, [facture('pending'), acompte1('paid'), acompte2('pending')])
    const [caAnnee, mois, enAttente, recouvrement] = indicateurs(container)
    expect(caAnnee).toBe(prix(3000))
    expect(mois).toBe(prix(3000))
    expect(enAttente).toBe(prix(7000))
    expect(recouvrement).toBe('30%')
    // Une seule facture attend un paiement : la parente, pour son reste.
    expect(sousTitreKpi(container, 2)).toBe('1 proDash.stats.facture')
  })

  it('les deux acomptes payés PUIS la facture marquée payée : 10 000 € encaissés, et non 20 000 €', () => {
    const { container } = monter('revenus', role, [facture('paid'), acompte1('paid'), acompte2('paid')])
    const [caAnnee, mois, enAttente, recouvrement] = indicateurs(container)
    expect(caAnnee).toBe(prix(10000))
    expect(mois).toBe(prix(10000))
    expect(enAttente).toBe(prix(0))
    expect(recouvrement).toBe('100%')
    // Les encaissements sont les deux acomptes ; la facture n'apporte plus rien (ses acomptes la couvrent).
    expect(encaissements(container)).toEqual([
      ['Acompte n° 1 sur 2 (30 %) — Ravalement façade', `+${prix(3000)}`],
      ['Acompte n° 2 sur 2 (70 %) — Ravalement façade', `+${prix(7000)}`],
    ])
  })

  it('premier acompte payé, puis le client règle le reste et la facture est marquée payée : 10 000 €', () => {
    // Avant : 13 000 € encaissés (3 000 + la facture entière) et 7 000 € encore « en attente » sur le second acompte.
    const { container } = monter('revenus', role, [facture('paid'), acompte1('paid'), acompte2('pending')])
    const [caAnnee, , enAttente, recouvrement] = indicateurs(container)
    expect(caAnnee).toBe(prix(10000))
    expect(enAttente).toBe(prix(0))
    expect(recouvrement).toBe('100%')
    // La facture n'est encaissée que pour son reste.
    expect(encaissements(container)).toEqual([
      ['Acompte n° 1 sur 2 (30 %) — Ravalement façade', `+${prix(3000)}`],
      ['Ravalement façade', `+${prix(7000)}`],
    ])
  })

  it('acompte sur DEVIS et facture de solde : chiffres inchangés', () => {
    const { container } = monter('revenus', role, [ACOMPTE_SUR_DEVIS, SOLDE_DU_DEVIS])
    const [caAnnee, mois, enAttente, recouvrement] = indicateurs(container)
    expect(caAnnee).toBe(prix(1500))
    expect(mois).toBe(prix(1500))
    expect(enAttente).toBe(prix(3500))
    // 1 500 / 5 000
    expect(recouvrement).toBe('30%')
  })
})

describe('Société BTP — documents de la liste du tableau de bord, relus depuis la base', () => {
  it('statuts de la base (pending, paid) : mêmes chiffres que depuis le stockage', () => {
    // La forme relue par fetchDocumentsFromSupabase recopie raw_data : factureSubType et parentInvoiceNumber y sont.
    const { container } = monter('revenus', 'pro_societe', [facture('pending'), acompte1('paid'), acompte2('pending')], true)
    const [caAnnee, , enAttente, recouvrement] = indicateurs(container)
    expect(caAnnee).toBe(prix(3000))
    expect(enAttente).toBe(prix(7000))
    expect(recouvrement).toBe('30%')
  })

  it('Statistiques : la facture une fois, depuis la liste du tableau de bord', () => {
    const { container } = monter('stats', 'pro_societe', [facture('paid'), acompte1('paid'), acompte2('paid')], true)
    expect(indicateurs(container)[0]).toBe(prix(10000))
    expect(barreDuMois(container)).toBe('10k')
  })
})

describe.each(['pro_societe', 'artisan'] as const)('Statistiques (%s) — facture réglée par ses acomptes', (role) => {
  it('« CA facturé » et le graphe du mois comptent la facture une fois', () => {
    const { container } = monter('stats', role, [facture('paid'), acompte1('paid'), acompte2('paid')])
    // Avant : 20 000 € et « 3 factures émises ».
    expect(indicateurs(container)[0]).toBe(prix(10000))
    expect(sousTitreKpi(container, 0)).toBe('1 factures émises')
    expect(barreDuMois(container)).toBe('10k')
  })

  it('facture en attente, un acompte payé : 10 000 € facturés, au total comme sur le mois', () => {
    const { container } = monter('stats', role, [facture('pending'), acompte1('paid'), acompte2('pending')])
    // Avant le 28/12/2026 : 3 000 €, l'acompte encaissé, sous le libellé « CA facturé ».
    expect(indicateurs(container)[0]).toBe(prix(10000))
    expect(sousTitreKpi(container, 0)).toBe('1 factures émises')
    // Avant : 20k (facture + acomptes).
    expect(barreDuMois(container)).toBe('10k')
  })
})

// Graphique « CA mensuel » (18/12/2026) : la hauteur des barres était un pourcentage d'une colonne sans hauteur définie,
// que le navigateur ignore : toutes les barres faisaient 4 px, dans les deux designs. Elles sont désormais en pixels.
describe.each(['pro_societe', 'artisan'] as const)('Statistiques (%s) — barres du CA mensuel', (role) => {
  it('la plus haute fait 120 px, les autres à proportion ; un mois sans chiffre garde un trait de 6 px', () => {
    const octobre = { ...facture('paid'), id: 'f-9', docNumber: 'FACT-2026-009', docDate: '2026-10-15', lines: [ligne('Peinture', 5000)] }
    const { container } = monter('stats', role, [facture('paid'), octobre])
    const hauteurs = Array.from(container.querySelectorAll<HTMLElement>('.ch-bar')).map((barre) => barre.style.height)
    expect(hauteurs).toEqual(['6px', '6px', '6px', '6px', '60px', '120px'])
  })
})
