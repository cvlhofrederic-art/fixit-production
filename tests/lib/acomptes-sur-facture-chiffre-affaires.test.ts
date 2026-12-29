// Acomptes émis SUR une facture (« → Acompte » de la liste des factures) : un même euro ne compte qu'une fois dans le
// chiffre d'affaires. Défaut antérieur relevé par la relecture adverse du 02/12/2026.
//
// Le modèle : la facture parente (FACT-…, 10 000 € HT) est émise en entier ; le bouton « → Acompte » émet ensuite des
// factures d'acompte (AC-…, 30 % puis 70 %) qui portent `parentInvoiceNumber` = le numéro de cette facture. Ces
// acomptes fractionnent le PAIEMENT de la facture : ils ne facturent pas une seconde fois les mêmes travaux. Le
// chiffre d'affaires est donc porté par la facture parente seule. Jusqu'ici, `facturesDuChiffreAffaires` gardait la
// parente ET ses acomptes : 20 000 € de CA pour 10 000 € de travaux.
//
// Ce qui ne bouge pas : un acompte émis sur un DEVIS (`parentInvoiceNumber` = numéro du devis) reste du chiffre
// d'affaires, puisque la facture de solde le déduit ; une facture annulée sort avec ses dépendants, comme avant.
import { describe, it, expect } from 'vitest'
import { facturesDuChiffreAffaires } from '@/lib/documents/liste-effective'
import { caParChantier } from '@/lib/rentabilite/ca-chantier'
import { docRevenueHT } from '@/lib/stats-doc-total'

const ligne = (description: string, totalHT: number) => ({ id: 1, description, qty: 1, unit: 'f', priceHT: totalHT, tvaRate: 20, totalHT })

const FACTURE = {
  id: 'f-10', docType: 'facture', factureSubType: 'standard', docNumber: 'FACT-2026-010', status: 'pending',
  docDate: '2026-11-02', clientName: 'SCI Les Tilleuls', chantierId: 'ch-a', lines: [ligne('Ravalement', 10000)],
}
// « → Acompte » recopie la facture parente au pourcentage (lib/acompte-prefill.ts) : son rattachement au chantier compris.
const ACOMPTE_1 = {
  id: 'ac-1', docType: 'facture', factureSubType: 'acompte', docNumber: 'AC-2026-001', status: 'paid',
  docDate: '2026-11-05', clientName: 'SCI Les Tilleuls', chantierId: 'ch-a', parentInvoiceNumber: 'FACT-2026-010',
  acomptePourcentage: 30, lines: [ligne('Acompte 30 %', 3000)],
}
const ACOMPTE_2 = {
  id: 'ac-2', docType: 'facture', factureSubType: 'acompte', docNumber: 'AC-2026-002', status: 'pending',
  docDate: '2026-11-12', clientName: 'SCI Les Tilleuls', chantierId: 'ch-a', parentInvoiceNumber: 'FACT-2026-010',
  acomptePourcentage: 70, lines: [ligne('Acompte 70 %', 7000)],
}
// Acompte émis sur un devis, déduit ensuite de la facture de solde : ce modèle-là est juste et ne bouge pas.
const ACOMPTE_SUR_DEVIS = {
  id: 'ac-9', docType: 'facture', factureSubType: 'acompte', docNumber: 'AC-2026-009', status: 'paid',
  docDate: '2026-11-03', clientName: 'EURL Martin', parentInvoiceNumber: 'DEV-2026-004', sourceDevisNumber: 'DEV-2026-004',
  lines: [ligne('Acompte 30 %', 1500)],
}
const SOLDE_DU_DEVIS = {
  id: 'f-11', docType: 'facture', docNumber: 'FACT-2026-011', status: 'pending', docDate: '2026-11-20',
  clientName: 'EURL Martin', sourceDevisNumber: 'DEV-2026-004',
  lines: [ligne('Travaux', 5000), ligne('Acompte déjà facturé — AC-2026-009', -1500)],
}

const total = (docs: readonly object[]) => docs.reduce((s, d) => s + docRevenueHT(d), 0)
const numeros = (docs: ReadonlyArray<{ docNumber?: string }>) => docs.map((d) => d.docNumber)

describe('facturesDuChiffreAffaires — la facture parente porte le chiffre d\'affaires, pas ses acomptes', () => {
  it('une facture et ses deux acomptes : 10 000 € de CA, et non 20 000 €', () => {
    const factures = facturesDuChiffreAffaires([FACTURE, ACOMPTE_1, ACOMPTE_2])
    expect(numeros(factures)).toEqual(['FACT-2026-010'])
    expect(total(factures)).toBe(10000)
  })

  it('que la parente soit payée, en attente ou en retard, ses acomptes ne s\'ajoutent jamais au CA', () => {
    for (const status of ['paid', 'pending', 'envoye', 'overdue']) {
      expect(total(facturesDuChiffreAffaires([{ ...FACTURE, status }, ACOMPTE_1, ACOMPTE_2]))).toBe(10000)
    }
  })

  it('l\'avoir d\'un acompte sur facture sort avec lui : sinon le CA tomberait SOUS la facture', () => {
    // L'acompte 1 est annulé par un avoir de −3 000 € : la facture vaut toujours 10 000 €. Écarter l'acompte et
    // garder son avoir donnerait 7 000 €.
    const avoir = {
      id: 'av-1', docType: 'facture', factureSubType: 'avoir', docNumber: 'AV-2026-001', status: 'pending',
      docDate: '2026-11-06', parentInvoiceNumber: 'AC-2026-001', lines: [ligne('Annulation', -3000)],
    }
    expect(total(facturesDuChiffreAffaires([FACTURE, ACOMPTE_1, ACOMPTE_2, avoir]))).toBe(10000)
  })

  it('un acompte émis sur un DEVIS reste du chiffre d\'affaires : la facture de solde le déduit déjà', () => {
    const factures = facturesDuChiffreAffaires([ACOMPTE_SUR_DEVIS, SOLDE_DU_DEVIS])
    expect(numeros(factures)).toEqual(['AC-2026-009', 'FACT-2026-011'])
    expect(total(factures)).toBe(5000)
  })

  it('les deux modèles côte à côte : 10 000 € + 5 000 €', () => {
    expect(total(facturesDuChiffreAffaires([FACTURE, ACOMPTE_1, ACOMPTE_2, ACOMPTE_SUR_DEVIS, SOLDE_DU_DEVIS]))).toBe(15000)
  })

  it('un acompte dont la facture parente n\'est pas dans la liste reste compté : rien ne dit qu\'il fait double emploi', () => {
    // Liste partielle (périmètre d'un salarié, cache incomplet) : sans la parente, l'acompte est la seule trace de
    // ces travaux.
    expect(numeros(facturesDuChiffreAffaires([ACOMPTE_1]))).toEqual(['AC-2026-001'])
  })

  it('facture parente annulée : elle sort avec ses acomptes, comme avant', () => {
    expect(facturesDuChiffreAffaires([{ ...FACTURE, status: 'cancelled' }, ACOMPTE_1, ACOMPTE_2])).toEqual([])
  })

  it('un avoir ordinaire sur la facture parente continue de se soustraire', () => {
    const avoir = {
      id: 'av-2', docType: 'facture', factureSubType: 'avoir', docNumber: 'AV-2026-002', status: 'pending',
      parentInvoiceNumber: 'FACT-2026-010', lines: [ligne('Remise après réception', -1000)],
    }
    expect(total(facturesDuChiffreAffaires([FACTURE, ACOMPTE_1, avoir]))).toBe(9000)
  })
})

describe('caParChantier — le chantier ne reçoit la facture qu\'une fois', () => {
  it('facture de 10 000 € et ses acomptes rattachés au même chantier : 10 000 €', () => {
    const r = caParChantier([FACTURE, ACOMPTE_1, ACOMPTE_2], [{ id: 'ch-a', client: 'SCI Les Tilleuls' }])
    expect(r.parChantier.get('ch-a')).toBe(10000)
  })

  it('rattachés par le nom du client (aucun chantierId) : 10 000 € aussi', () => {
    const sansChantier = [FACTURE, ACOMPTE_1, ACOMPTE_2].map(({ chantierId: _c, ...d }) => d)
    const r = caParChantier(sansChantier, [{ id: 'ch-a', client: 'SCI Les Tilleuls' }])
    expect(r.parChantier.get('ch-a')).toBe(10000)
  })

  it('acompte sur devis et facture de solde : inchangé, 5 000 €', () => {
    const r = caParChantier([ACOMPTE_SUR_DEVIS, SOLDE_DU_DEVIS], [{ id: 'ch-m', client: 'EURL Martin' }])
    expect(r.parChantier.get('ch-m')).toBe(5000)
  })
})
