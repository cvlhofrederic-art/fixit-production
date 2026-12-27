// tests/lib/btp-recettes.test.ts
//
// Calculs de l'écran Recettes final d'une société BTP (lib/btp/recettes.ts) : bilan de l'année, dépenses datées, derniers
// paiements et nature de chacun.

import { describe, expect, it } from 'vitest'
import { facturationDuPainel, type FacturePainel, type Paiement } from '@/lib/btp/painel'
import { bilanDeLAnnee, cumul, derniersPaiements, moisDeLAnnee, mouvementsDesDepenses, natureDuPaiement, paiementsDuMois } from '@/lib/btp/recettes'
import { cleDate } from '@/lib/agenda/dates'
import { acompte, avoir, devis, facture } from '../helpers/documents-btp'

describe('bilanDeLAnnee', () => {
  const bilan = (annee: number, ...documents: FacturePainel[]) => bilanDeLAnnee(facturationDuPainel(documents), annee)

  it('les factures de l’année, et ce qui en est encaissé ; celles des autres années n’y sont pas', () => {
    const documents = [
      facture('FT-1', 1000, { docDate: '2025-11-03', status: 'paid', paidAt: '2026-02-10' }), facture('FT-2', 400, { docDate: '2025-12-30' }),
      facture('FT-3', 2000, { docDate: '2026-01-02', status: 'paid' }), facture('FT-4', 600.5, { docDate: '2026-12-31' }),
    ]
    expect(bilan(2026, ...documents)).toEqual({ facture: 2600.5, encaisse: 2000 })
    expect(bilan(2025, ...documents)).toEqual({ facture: 1400, encaisse: 1000 })
    expect(bilan(2027, ...documents)).toEqual({ facture: 0, encaisse: 0 })
  })

  it('acompte payé sur une facture de l’année : la facture n’est comptée qu’une fois', () => {
    expect(bilan(2026, facture('FT-1', 1000), acompte('AD-1', 300, 'FT-1', { status: 'paid' }))).toEqual({ facture: 1000, encaisse: 300 })
  })

  it('avoir : retiré de l’année où il est fait ; jamais un encaissement négatif', () => {
    const documents = [facture('FT-1', 1000, { docDate: '2025-06-01', status: 'paid' }), avoir('NC-1', 250, 'FT-1', { docDate: '2026-01-15' })]
    expect(bilan(2026, ...documents)).toEqual({ facture: -250, encaisse: 0 })
    expect(bilan(2026, ...documents, facture('FT-2', 800, { status: 'paid' }))).toEqual({ facture: 550, encaisse: 550 })
  })

  it('avoir sur une facture d’une autre année : rien n’est reçu ni rendu, l’encaissé de chaque année reste le sien', () => {
    const documents = [
      facture('FT-1', 1000, { docDate: '2025-12-10' }), avoir('NC-1', 250, 'FT-1', { docDate: '2026-01-15' }), facture('FT-2', 800, { docDate: '2026-02-01', status: 'paid' }),
    ]
    expect(bilan(2026, ...documents)).toEqual({ facture: 550, encaisse: 800 })
    expect(bilan(2025, ...documents)).toEqual({ facture: 1000, encaisse: 0 })
  })

  it('avoir sans lien vers sa facture : il baisse le facturé, pas ce qui est encaissé', () => {
    expect(bilan(2026, facture('FT-1', 500, { status: 'paid' }), facture('FT-2', 1000), avoir('NC-1', 400, ''))).toEqual({ facture: 1100, encaisse: 500 })
  })

  it('acompte sur une facture, payé l’année d’après : encaissé dans l’année de cette facture', () => {
    const documents = [facture('FT-1', 1000, { docDate: '2025-12-10' }), acompte('AD-1', 300, 'FT-1', { docDate: '2026-01-05', status: 'paid', paidAt: '2026-01-20' })]
    expect(bilan(2025, ...documents)).toEqual({ facture: 1000, encaisse: 300 })
    expect(bilan(2026, ...documents)).toEqual({ facture: 0, encaisse: 0 })
  })

  it('facture sans date : dans aucune année', () => {
    expect(bilan(2026, facture('FT-1', 1000, { docDate: '' }), facture('FT-2', 50, { docDate: 'demain' }))).toEqual({ facture: 0, encaisse: 0 })
  })
})

describe('mois de l’année et totaux cumulés', () => {
  it('de janvier à décembre', () => {
    const mois = moisDeLAnnee(2027).map(cleDate)
    expect(mois).toHaveLength(12)
    expect([mois[0], mois[1], mois[11]]).toEqual(['2027-01-01', '2027-02-01', '2027-12-01'])
  })

  it('chaque mois ajoute au total, au centime près', () => {
    expect(cumul([0.1, 0.2, 0, -0.05])).toEqual([0.1, 0.3, 0.3, 0.25])
    expect(cumul([])).toEqual([])
  })
})

describe('mouvementsDesDepenses', () => {
  it('montant et jour ; un montant illisible vaut zéro, un jour illisible n’est dans aucun mois', () => {
    expect(mouvementsDesDepenses([
      { amount: '120.50', date: '2026-12-03' }, { amount: 30, date: '2026-12-04T10:00:00Z' }, { amount: 'abc', date: '2026-12-05' }, { amount: 9, date: null }, { amount: 8 },
    ])).toEqual([
      { jour: '2026-12-03', montantHT: 120.5 }, { jour: '2026-12-04', montantHT: 30 }, { jour: '2026-12-05', montantHT: 0 },
      { jour: null, montantHT: 9 }, { jour: null, montantHT: 8 },
    ])
  })
})

describe('paiements', () => {
  const paiement = (docNumber: string, jour: string | null): Paiement => ({ jour, montantHT: 10, document: facture(docNumber, 10), factureLe: jour })
  const numeros = (paiements: Paiement[]) => paiements.map((p) => p.document.docNumber)
  const PAIEMENTS = [paiement('FT-10', '2026-12-04'), paiement('FT-7', null), paiement('FT-2', '2026-12-04'), paiement('FT-1', '2026-11-30'), paiement('FT-3', '2026-12-20')]

  it('ceux d’un mois, du premier au dernier ; le même jour, dans l’ordre des numéros', () => {
    expect(numeros(paiementsDuMois(PAIEMENTS, new Date(2026, 11, 1)))).toEqual(['FT-2', 'FT-10', 'FT-3'])
    expect(paiementsDuMois(PAIEMENTS, new Date(2025, 11, 1))).toEqual([])
  })

  it('les derniers d’abord, au plus le nombre demandé ; sans jour connu, à la fin', () => {
    expect(numeros(derniersPaiements(PAIEMENTS, 10))).toEqual(['FT-3', 'FT-10', 'FT-2', 'FT-1', 'FT-7'])
    expect(numeros(derniersPaiements(PAIEMENTS, 2))).toEqual(['FT-3', 'FT-10'])
    // La liste reçue garde son ordre.
    expect(numeros(PAIEMENTS)).toEqual(['FT-10', 'FT-7', 'FT-2', 'FT-1', 'FT-3'])
  })
})

describe('natureDuPaiement', () => {
  const nature = (document: FacturePainel, ...autres: FacturePainel[]) => natureDuPaiement(document, [document, ...autres])

  it('acompte sur un devis, acompte sur une facture, situation, avoir', () => {
    expect(nature(acompte('AD-1', 300, 'ORC-1'), devis('ORC-1', 1000))).toEqual({ genre: 'acompte' })
    expect(nature(acompte('AD-1', 300, 'FT-1'), facture('FT-1', 1000))).toEqual({ genre: 'acompteSurFacture', facture: 'FT-1' })
    expect(nature(facture('FT-1', 300, { factureSubType: 'situation' }))).toEqual({ genre: 'situation' })
    expect(nature(avoir('NC-1', 300, 'FT-1'), facture('FT-1', 1000))).toEqual({ genre: 'avoir' })
  })

  it('facture seule de ses travaux : unique ; après ses propres acomptes : le solde', () => {
    expect(nature(facture('FT-1', 1000))).toEqual({ genre: 'unique' })
    expect(nature(facture('FT-1', 1000), acompte('AD-1', 300, 'FT-2'), facture('FT-2', 900))).toEqual({ genre: 'unique' })
    expect(nature(facture('FT-1', 1000), acompte('AD-1', 300, 'FT-1'))).toEqual({ genre: 'solde' })
  })

  it('facture d’un devis qui a déjà eu un acompte ou une situation : finale', () => {
    const duDevis = facture('FT-9', 700, { sourceDevisNumber: 'ORC-1' })
    expect(nature(duDevis, acompte('AD-1', 300, 'ORC-1'))).toEqual({ genre: 'finale' })
    expect(nature(duDevis, facture('FT-8', 300, { factureSubType: 'situation', sourceDevisNumber: 'ORC-1' }))).toEqual({ genre: 'finale' })
    // Rien d'autre sur ce devis, ou des documents d'un autre devis.
    expect(nature(duDevis, acompte('AD-1', 300, 'ORC-2'), facture('FT-8', 300, { factureSubType: 'situation', sourceDevisNumber: 'ORC-2' }))).toEqual({ genre: 'unique' })
    // Une deuxième facture ordinaire du même devis n'est pas une situation.
    expect(nature(duDevis, facture('FT-8', 300, { sourceDevisNumber: 'ORC-1' }))).toEqual({ genre: 'unique' })
  })

  it('document ancien sans sous-type, facture de solde : le même type que la liste des factures', () => {
    expect(nature(facture('AV-1', -300))).toEqual({ genre: 'avoir' })
    for (const titre of ['Situation n° 2', 'Situação n.º 2']) expect(nature(facture('F-1', 300, { docTitle: titre }))).toEqual({ genre: 'situation' })
    for (const numero of ['AC-1', 'AD-1']) expect(nature(facture(numero, 300))).toEqual({ genre: 'acompte' })
    for (const docTitle of ['Facture de solde — Hall', 'Fatura de saldo — Átrio']) {
      expect(nature(facture('F-1', 700, { docTitle, factureSubType: 'standard' }))).toEqual({ genre: 'finale' })
    }
    expect(nature(facture('F-9', 700, { sourceDevisNumber: 'ORC-1' }), facture('SIT-1', 300, { sourceDevisNumber: 'ORC-1' }))).toEqual({ genre: 'finale' })
  })
})
