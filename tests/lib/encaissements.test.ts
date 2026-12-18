// lib/documents/encaissements.ts — chiffre d'affaires, encaissé et reste à encaisser des factures, chaque euro une fois.
//
// Ce que chaque cas protège : la facture parente porte le CA ; ses acomptes émis sur elle (« → Acompte ») en sont les
// encaissements ; marquée payée, elle n'apporte que son reste ; en attente, elle ne doit que son reste. Sans acompte
// sur elle, une facture garde exactement l'ancien calcul.
import { describe, it, expect } from 'vitest'
import { chiffresDesFactures, totalHT } from '@/lib/documents/encaissements'

const ligne = (totalHT: number) => ({ id: 1, description: 'Travaux', qty: 1, unit: 'f', priceHT: totalHT, tvaRate: 20, totalHT })
const enAttente = (statut: string | null | undefined) => statut === 'envoye' || statut === 'pending'

const facture = (status: string, extra: object = {}) => ({
  docType: 'facture', docNumber: 'FACT-2026-010', status, lines: [ligne(10000)], ...extra,
})
const acompte = (numero: string, montant: number, status: string, extra: object = {}) => ({
  docType: 'facture', factureSubType: 'acompte', docNumber: numero, status, parentInvoiceNumber: 'FACT-2026-010',
  lines: [ligne(montant)], ...extra,
})

const resume = (docs: object[]) => {
  const c = chiffresDesFactures(docs as Array<{ docNumber?: string }>, enAttente)
  return {
    factures: c.factures.map((d) => d.docNumber),
    encaisse: totalHT(c.encaissements),
    lignesEncaissees: c.encaissements.map((e) => [e.document.docNumber, e.montantHT]),
    enAttente: c.enAttente.map((e) => [e.document.docNumber, e.montantHT]),
    payees: c.facturesPayees.map((d) => d.docNumber),
  }
}

describe('chiffresDesFactures — facture sans acompte : l\'ancien calcul', () => {
  it('payée : encaissée en entier ; envoyée : en attente en entier ; en retard : ni l\'un ni l\'autre', () => {
    expect(resume([facture('paid')])).toMatchObject({ encaisse: 10000, enAttente: [], payees: ['FACT-2026-010'] })
    expect(resume([facture('envoye')])).toMatchObject({ encaisse: 0, enAttente: [['FACT-2026-010', 10000]] })
    expect(resume([facture('overdue')])).toMatchObject({ encaisse: 0, enAttente: [] })
  })
})

describe('chiffresDesFactures — facture réglée par des acomptes émis sur elle', () => {
  it('rien de payé : la facture attend 10 000 €, ses acomptes envoyés n\'ajoutent rien', () => {
    const r = resume([facture('pending'), acompte('AC-1', 3000, 'pending'), acompte('AC-2', 7000, 'pending')])
    expect(r.factures).toEqual(['FACT-2026-010'])
    expect(r.encaisse).toBe(0)
    expect(r.enAttente).toEqual([['FACT-2026-010', 10000]])
  })

  it('un acompte payé : 3 000 encaissés, 7 000 en attente', () => {
    const r = resume([facture('pending'), acompte('AC-1', 3000, 'paid'), acompte('AC-2', 7000, 'pending')])
    expect(r.lignesEncaissees).toEqual([['AC-1', 3000]])
    expect(r.enAttente).toEqual([['FACT-2026-010', 7000]])
  })

  it('tous les acomptes payés, facture non marquée : soldée, plus rien en attente', () => {
    const r = resume([facture('pending'), acompte('AC-1', 3000, 'paid'), acompte('AC-2', 7000, 'paid')])
    expect(r.encaisse).toBe(10000)
    expect(r.enAttente).toEqual([])
  })

  it('tous les acomptes payés ET facture marquée payée : 10 000, la facture n\'apporte rien de plus', () => {
    const r = resume([facture('paid'), acompte('AC-1', 3000, 'paid'), acompte('AC-2', 7000, 'paid')])
    expect(r.encaisse).toBe(10000)
    expect(r.lignesEncaissees).toEqual([['AC-1', 3000], ['AC-2', 7000]])
    // Elle reste une facture payée (« factures émises » des Statistiques la compte une fois).
    expect(r.payees).toEqual(['FACT-2026-010'])
  })

  it('un acompte payé puis la facture marquée payée : l\'acompte, et la facture pour son reste', () => {
    const r = resume([facture('paid'), acompte('AC-1', 3000, 'paid'), acompte('AC-2', 7000, 'envoye')])
    expect(r.lignesEncaissees).toEqual([['AC-1', 3000], ['FACT-2026-010', 7000]])
    expect(r.encaisse).toBe(10000)
  })

  it('acompte annulé ou brouillon : ignoré', () => {
    const r = resume([
      facture('pending'),
      acompte('AC-1', 3000, 'cancelled'),
      acompte('BR-77', 3000, 'paid'),
      acompte('AC-2', 7000, 'paid'),
    ])
    expect(r.lignesEncaissees).toEqual([['AC-2', 7000]])
    expect(r.enAttente).toEqual([['FACT-2026-010', 3000]])
  })

  it('acompte payé puis annulé par un avoir : il n\'encaisse plus rien, la facture attend son montant entier', () => {
    const avoir = {
      docType: 'facture', factureSubType: 'avoir', docNumber: 'AV-1', status: 'pending',
      parentInvoiceNumber: 'AC-1', lines: [ligne(-3000)],
    }
    const r = resume([facture('pending'), acompte('AC-1', 3000, 'paid'), avoir])
    expect(r.factures).toEqual(['FACT-2026-010'])
    expect(r.encaisse).toBe(0)
    expect(r.enAttente).toEqual([['FACT-2026-010', 10000]])
  })

  it('acomptes payés au-delà de la facture : chaque paiement compte, le reste ne devient jamais négatif', () => {
    const r = resume([facture('paid'), acompte('AC-1', 6000, 'paid'), acompte('AC-2', 6000, 'paid')])
    expect(r.encaisse).toBe(12000)
    expect(r.lignesEncaissees).toEqual([['AC-1', 6000], ['AC-2', 6000]])
  })

  it('acomptes qui couvrent la facture à un centime près (arrondis) : soldée, rien ne reste en attente', () => {
    // Relecture adverse : chaque acompte est arrondi au centime ligne par ligne (artisan) ou taux par taux (BTP),
    // sans dernière échéance « par différence ». 100,06 € en 33,33 / 33,33 / 33,34 % : acomptes de 100,05 €.
    const base = facture('pending', { lines: [ligne(100.06)] })
    const r = resume([
      base,
      acompte('AC-1', 33.35, 'paid', { acomptePourcentage: 33.33 }),
      acompte('AC-2', 33.35, 'paid', { acomptePourcentage: 33.33 }),
      acompte('AC-3', 33.35, 'paid', { acomptePourcentage: 33.34 }),
    ])
    expect(r.enAttente).toEqual([])
    expect(r.encaisse).toBe(100.05)
    // Sans pourcentage connu (document ancien) : 4 × 25,01 € = 100,04 €, deux centimes pour quatre acomptes.
    const r2 = resume([base, ...[1, 2, 3, 4].map((n) => acompte(`AC-${n}`, 25.01, 'paid'))])
    expect(r2.enAttente).toEqual([])
  })

  it('un vrai reste n\'est pas pris pour un arrondi', () => {
    const r = resume([facture('pending', { lines: [ligne(100.06)] }), acompte('AC-1', 100.0, 'paid')])
    expect(r.enAttente).toEqual([['FACT-2026-010', 0.06]])
  })

  it('avoir TOTAL sur la facture après un acompte payé : rien en attente, jamais un montant négatif', () => {
    // Relecture adverse : avant, l'avoir (−10 000) était rangé à part et la facture attendait 7 000 : −3 000 en attente.
    const avoir = {
      docType: 'facture', factureSubType: 'avoir', docNumber: 'AV-1', status: 'pending',
      parentInvoiceNumber: 'FACT-2026-010', lines: [ligne(-10000)],
    }
    const r = resume([facture('pending'), acompte('AC-1', 3000, 'paid'), avoir])
    expect(r.factures).toEqual(['FACT-2026-010', 'AV-1'])
    expect(r.encaisse).toBe(3000)
    expect(r.enAttente).toEqual([])
  })

  it('avoir PARTIEL sur la facture après un acompte payé : il réduit le reste de la facture', () => {
    const avoir = {
      docType: 'facture', factureSubType: 'avoir', docNumber: 'AV-1', status: 'pending',
      parentInvoiceNumber: 'FACT-2026-010', lines: [ligne(-1000)],
    }
    const r = resume([facture('pending'), acompte('AC-1', 3000, 'paid'), avoir])
    expect(r.enAttente).toEqual([['FACT-2026-010', 6000]])
  })

  it('facture présente deux fois sous le même numéro : ses acomptes ne sont encaissés qu\'une fois', () => {
    const r = resume([facture('pending', { id: 'a' }), facture('pending', { id: 'b' }), acompte('AC-1', 3000, 'paid')])
    expect(r.lignesEncaissees).toEqual([['AC-1', 3000]])
  })

  it('montants au centime : pas d\'écart de virgule flottante', () => {
    const r = resume([
      facture('pending', { lines: [ligne(1000.1)] }),
      acompte('AC-1', 300.03, 'paid'),
    ])
    expect(r.enAttente).toEqual([['FACT-2026-010', 700.07]])
  })
})

describe('chiffresDesFactures — acompte sur devis : inchangé', () => {
  it('l\'acompte et la facture de solde sont deux factures du chiffre d\'affaires', () => {
    const acompteDevis = {
      docType: 'facture', factureSubType: 'acompte', docNumber: 'AC-9', status: 'paid',
      parentInvoiceNumber: 'DEV-2026-004', lines: [ligne(1500)],
    }
    const solde = { docType: 'facture', docNumber: 'FACT-2026-011', status: 'pending', lines: [ligne(5000), ligne(-1500)] }
    const r = resume([acompteDevis, solde])
    expect(r.factures).toEqual(['AC-9', 'FACT-2026-011'])
    expect(r.encaisse).toBe(1500)
    expect(r.enAttente).toEqual([['FACT-2026-011', 3500]])
  })
})
