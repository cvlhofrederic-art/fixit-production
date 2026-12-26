/**
 * Les chiffres des factures d'une société BTP, au centime, d'un écran à l'autre : liste (lib/btp/factures.ts), Tableau de
 * bord (painel.ts), Recettes (recettes.ts) et document d'acompte émis (lib/acompte-par-taux.ts). Résultats calculés à la
 * main. Données fictives.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { buildAcompteParTauxPrefill } from '@/lib/acompte-par-taux'
import { documentsLisibles, echeanceImprimee, montantEnRetard, recapitulerAcompte, suivreFactures, type Facture } from '@/lib/btp/factures'
import { facturationDuPainel, type FacturePainel } from '@/lib/btp/painel'
import { bilanDeLAnnee } from '@/lib/btp/recettes'
import { totalTtcListe } from '@/lib/documents/liste-factures'
import { formatPaymentDueDate } from '@/lib/pdf/payment-due'
import { docRevenueHT } from '@/lib/stats-doc-total'
import { acompte, avoir, facture } from '../helpers/documents-btp'

const AUJOURDHUI = new Date(2026, 11, 26)
const suivre = (documents: FacturePainel[]) => {
  const lus = documentsLisibles(documents)
  const facturation = facturationDuPainel(lus)
  return { facturation, suivies: suivreFactures(lus, facturation.ouvertes, AUJOURDHUI) }
}

/** Montants HT et taux, une ligne chacun ; `plus` : remise, régime. */
const lignes = (...montants: Array<[montant: unknown, taux: unknown]>) =>
  montants.map(([montant, tvaRate], i) => ({ id: i + 1, description: 'Ligne', qty: 1, unit: 'u', priceHT: montant, totalHT: montant, tvaRate }))
const taxee = (montants: Array<[montant: unknown, taux: unknown]>, plus: Record<string, unknown> = {}) =>
  facture('F-1', 0, { regimeTva: 'classique', tvaEnabled: true, lines: lignes(...montants), ...plus }) as Facture

describe('facturé, encaissé, reste : liste, Tableau de bord et Recettes disent la même chose', () => {
  const paye = { status: 'paid', paidAt: '2026-12-10' }
  it.each<[string, FacturePainel[], chiffres: [facture: number, encaisse: number, reste: number], restes: Record<string, number>]>([
    ['payée en partie par acomptes', [facture('F-1', 1234.56), acompte('AC-1', 370.37, 'F-1', paye), acompte('AC-2', 246.91, 'F-1')], [1234.56, 370.37, 864.19], { 'F-1': 864.19, 'AC-1': 0, 'AC-2': 246.91 }],
    ['acomptes payés en entier, à un centime près', [facture('F-1', 100.01), acompte('AC-1', 50, 'F-1', { ...paye, acomptePourcentage: 50 }), acompte('AC-2', 50, 'F-1', { ...paye, acomptePourcentage: 50 })], [100.01, 100.01, 0], { 'F-1': 0, 'AC-1': 0, 'AC-2': 0 }],
    ['acompte annulé', [facture('F-1', 800), acompte('AC-1', 240, 'F-1', { status: 'annule' })], [800, 0, 800], { 'F-1': 800, 'AC-1': 0 }],
    ['acompte payé puis couvert par un avoir', [facture('F-1', 800), acompte('AC-1', 240, 'F-1', paye), avoir('AV-1', 240, 'AC-1')], [800, 0, 800], { 'F-1': 800, 'AC-1': 0, 'AV-1': 0 }],
    ['avoir partiel sur une facture payée', [facture('F-1', 800, paye), avoir('AV-1', 199.99, 'F-1')], [600.01, 600.01, 0], { 'F-1': 0, 'AV-1': 0 }],
    ['avoir total', [facture('F-1', 800), avoir('AV-1', 800, 'F-1'), facture('F-2', 50)], [50, 0, 50], { 'F-1': 0, 'AV-1': 0, 'F-2': 50 }],
    ['remboursée', [facture('F-1', 800, { status: 'refunded', paidAt: '2026-12-02' }), facture('F-2', 50, paye)], [50, 50, 0], { 'F-1': 0, 'F-2': 0 }],
    ['solde, acomptes du devis déjà déduits de ses lignes', [
      acompte('AC-1', 300.33, 'DEV-1', { ...paye, sourceDevisNumber: 'DEV-1' }), acompte('AC-2', 200, 'DEV-1', { sourceDevisNumber: 'DEV-1' }),
      facture('F-1', 0, { sourceDevisNumber: 'DEV-1', docTitle: 'Facture de solde — Travaux', factureSubType: 'standard', lines: lignes([1000.33, 20], [-300.33, 20], [-200, 20]) }),
    ], [1000.33, 300.33, 700], { 'AC-1': 0, 'AC-2': 200, 'F-1': 500 }],
    ['brouillon et annulée à côté', [facture('F-1', 10, { status: 'brouillon' }), facture('F-2', 20, { status: 'annule' }), facture('F-3', 30)], [30, 0, 30], { 'F-1': 0, 'F-2': 0, 'F-3': 30 }],
  ])('%s', (_, documents, [facturee, encaisse, reste], restes) => {
    const { facturation, suivies } = suivre(documents)
    expect(facturation).toMatchObject({ facture: facturee, encaisse, reste })
    expect(Object.fromEntries(suivies.map((suivie) => [suivie.doc.docNumber, suivie.reste]))).toEqual(restes)
    const bilan = bilanDeLAnnee(facturation, 2026)
    expect(bilan.facture).toBe(facturee)
    // Recettes additionne les paiements : un centime d'arrondi entre des acomptes à 100 % et leur facture y reste visible.
    expect(Math.abs(bilan.encaisse - encaisse)).toBeLessThan(0.011)
  })

  it.each<[string, Facture, ht: number, ttc: number]>([
    ['trois taux', taxee([[1234.56, 20], [789.01, 10], [45.67, 5.5]]), 2069.24, 2397.56],
    ['taux 0 % à côté d’un autre', taxee([[1000, 0], [333.33, 20]]), 1333.33, 1400],
    ['autoliquidation', taxee([[999.99, 20]], { regimeTva: 'autoliquidation_btp' }), 999.99, 999.99],
    ['franchise', taxee([[777.77, 20]], { regimeTva: 'franchise_293b', tvaEnabled: false }), 777.77, 777.77],
    ['remise de 7,5 %', taxee([[1000.01, 20], [500.03, 10]], { remiseGlobale: { type: 'pourcentage', valeur: 7.5 } }), 1387.54, 1618.79],
    ['ligne négative', taxee([[1000, 20], [-150.55, 20]]), 849.45, 1019.34],
  ])('montant hors taxes et TTC : %s', (_, doc, ht, ttc) => {
    expect(facturationDuPainel([doc]).facture).toBe(ht)
    expect(totalTtcListe(doc, 'pro_societe')).toBe(ttc)
  })
})

describe('acompte : la fenêtre annonce ce que le document contient', () => {
  const emis = (doc: Facture, percentage: number) =>
    buildAcompteParTauxPrefill(doc as unknown as Record<string, unknown>, { percentage, ordre: 1, total: 1, declencheur: 'x' }) as unknown as Facture & { lines: { tvaRate: number; totalHT: number }[] }

  it.each<[string, Facture, pourcentage: number, parTaux: Array<[taux: number, montant: number]>, total: number]>([
    ['30 %, trois taux', taxee([[1234.56, 20], [789.01, 10], [45.67, 5.5]]), 30, [[20, 370.37], [10, 236.7], [5.5, 13.7]], 620.77],
    ['33,333 % ramené à 33,33 %', taxee([[2000, 20], [1000, 10]]), 33.333, [[20, 666.6], [10, 333.3]], 999.9],
    ['12,345 % porté à 12,35 %', taxee([[1000, 20]], { regimeTva: 'autoliquidation_btp' }), 12.345, [[0, 123.5]], 123.5],
    ['100 %, avec remise', taxee([[1000.01, 20], [500.03, 10]], { remiseGlobale: { type: 'pourcentage', valeur: 7.5 } }), 100, [[20, 925.01], [10, 462.53]], 1387.54],
    ['taux 0 %', taxee([[1000, 0], [333.33, 20]]), 50, [[20, 166.67], [0, 500]], 666.67],
    ['quantité et total écrits en texte', taxee([['1000', '20']], { lines: [{ id: 1, qty: '4', priceHT: '250', totalHT: '1000', tvaRate: '20' }] }), 30, [[20, 300]], 300],
  ])('%s', (_, doc, pourcentage, parTaux, total) => {
    const document = emis(doc, pourcentage)
    expect(document.lines.map(({ tvaRate, totalHT }) => [tvaRate, totalHT])).toEqual(parTaux)
    expect(docRevenueHT(document)).toBe(total)
    expect(recapitulerAcompte(doc, [], [doc], pourcentage).cetAcompte).toBe(total)
  })

  it('100 % après un acompte : le dépassement se voit au centime', () => {
    const doc = taxee([[1000, 20]])
    const premier = acompte('AC-1', 300, 'F-1') as Facture
    expect(recapitulerAcompte(doc, [premier], [doc, premier], 70)).toEqual({ base: 1000, dejaEmis: 300, cetAcompte: 700, reste: 0 })
    expect(recapitulerAcompte(doc, [premier], [doc, premier], 70.01)).toEqual({ base: 1000, dejaEmis: 300, cetAcompte: 700.1, reste: -0.1 })
  })
})

describe('échéance et retard', () => {
  const fuseau = process.env.TZ
  afterEach(() => { process.env.TZ = fuseau })
  const etatLe = (moment: Date, plus: Record<string, unknown>) => {
    const lus = documentsLisibles([facture('F-1', 100, plus)])
    return suivreFactures(lus, facturationDuPainel(lus).ouvertes, moment)[0].etat
  }

  it.each(['Europe/Paris', 'Europe/Lisbon', 'Atlantic/Azores'])('%s : le jour même jusqu’à minuit moins une, en retard le lendemain à 0 h, changements d’heure compris', (tz) => {
    process.env.TZ = tz
    // Passages à l'heure d'été (29/03/2026) et d'hiver (25/10/2026) : l'échéance, puis un délai qui les traverse.
    for (const plus of [{ paymentDelay: '2026-03-29' }, { docDate: '2026-02-27', paymentDelay: '30 jours' }]) {
      expect(etatLe(new Date(2026, 2, 28, 12), plus)).toBe('emise')
      expect(etatLe(new Date(2026, 2, 29, 23, 59), plus)).toBe('emise')
      expect(etatLe(new Date(2026, 2, 30, 0, 0), plus)).toBe('enRetard')
    }
    for (const plus of [{ paymentDelay: '2026-10-25' }, { docDate: '2026-09-25', paymentDelay: '30 dias' }]) {
      expect(etatLe(new Date(2026, 9, 25, 23, 59), plus)).toBe('emise')
      expect(etatLe(new Date(2026, 9, 26, 0, 0), plus)).toBe('enRetard')
    }
  })

  it.each([
    ['30 jours fin de mois', '2026-01-31', '31/03/2026'], ['45 dias fim do mês', '2026-01-15', '31/03/2026'], ['Comptant à réception', '2026-02-28', '28/02/2026'], ['60 jours', '2026-12-15', '13/02/2027'],
  ])('« %s » du %s : la date imprimée sur le PDF', (paymentDelay, docDate, imprimee) => {
    const doc = facture('F-1', 100, { paymentDelay, docDate }) as Facture
    expect(formatPaymentDueDate(paymentDelay, docDate, 'fr-FR')).toBe(imprimee)
    expect(echeanceImprimee(doc)?.toLocaleDateString('fr-FR')).toBe(imprimee)
  })

  it.each([[{ paymentDelay: 'Acompte 50/50' }], [{ docDate: undefined, paymentDelay: '30 jours' }], [{ docDate: '2026-02-31', paymentDelay: '30 jours' }], [{ docDate: '15/03/2020' }]])(
    'sans date lisible (%o) : jamais en retard', (plus) => { expect(etatLe(AUJOURDHUI, plus)).toBe('emise') })

  it('reste nul : jamais en retard, même avec le statut « en retard » de la base', () => {
    const echue = { paymentDelay: '2026-01-01', status: 'overdue' }
    const { suivies } = suivre([facture('F-1', 100, echue), avoir('AV-1', 100, 'F-1'), facture('F-2', 0, echue), facture('F-3', 100, echue)])
    expect(Object.fromEntries(suivies.map(({ doc, etat }) => [doc.docNumber, etat]))).toEqual({ 'F-1': 'emise', 'AV-1': 'emise', 'F-2': 'emise', 'F-3': 'enRetard' })
  })
})

describe('montant en retard : chaque euro une fois', () => {
  const echu = { paymentDelay: '2026-12-01' }, plusTard = { paymentDelay: '2027-02-01' }
  it.each<[string, FacturePainel[], combien: number, montant: number]>([
    ['la facture et son acompte', [facture('F-1', 1000, echu), acompte('AC-1', 300, 'F-1', echu)], 2, 1000],
    ['un acompte seul', [facture('F-1', 1000, plusTard), acompte('AC-1', 300, 'F-1', echu)], 1, 300],
    ['deux acomptes, plus que le reste après un avoir', [facture('F-1', 1000, plusTard), avoir('AV-1', 400, 'F-1'), acompte('AC-1', 500, 'F-1', echu), acompte('AC-2', 500, 'F-1', echu)], 2, 600],
    ['deux acomptes de deux factures', [facture('F-1', 1000, plusTard), acompte('AC-1', 500, 'F-1', echu), facture('F-2', 200, plusTard), acompte('AC-2', 90.5, 'F-2', echu)], 2, 590.5],
    ['acompte sur un devis, sans facture dans la liste', [acompte('AC-1', 300, 'DEV-1', echu)], 1, 300],
    ['facture payée en partie', [facture('F-1', 1000, echu), acompte('AC-1', 300, 'F-1', { ...echu, status: 'paid' })], 1, 700],
  ])('%s', (_, documents, combien, montant) => {
    const { suivies, facturation } = suivre(documents)
    expect(suivies.filter(({ etat }) => etat === 'enRetard')).toHaveLength(combien)
    expect(montantEnRetard(suivies)).toBe(montant)
    expect(montant).toBeLessThanOrEqual(facturation.reste)
  })
})
