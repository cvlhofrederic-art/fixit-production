// tests/lib/btp-painel.test.ts
//
// Calculs du Tableau de bord final d'une société BTP (lib/btp/painel.ts) : facturation, encaissements, séries par mois,
// valeur des chantiers, acomptes, semaine en cours.

import { describe, expect, it } from 'vitest'
import {
  acomptesFactures, douzeDerniersMois, facturationDuPainel, semaineEnCours, seriesDuPainel, totauxParMois, valeurDesObras,
  type FacturePainel,
} from '@/lib/btp/painel'
import { cleDate } from '@/lib/agenda/dates'

/** Facture émise de `montant` € HT ; les autres champs selon le cas. */
const facture = (docNumber: string, montant: number, plus: Record<string, unknown> = {}): FacturePainel => ({
  docNumber, docType: 'facture', status: 'envoye', docDate: '2026-12-01', clientName: 'Cliente A',
  lines: [{ description: 'Trabalhos', qty: 1, priceHT: montant, totalHT: montant }], ...plus,
} as FacturePainel)
const acompte = (docNumber: string, montant: number, parent: string, plus: Record<string, unknown> = {}) =>
  facture(docNumber, montant, { factureSubType: 'acompte', parentInvoiceNumber: parent, ...plus })
const avoir = (docNumber: string, montant: number, parent: string, plus: Record<string, unknown> = {}) =>
  facture(docNumber, -montant, { factureSubType: 'avoir', parentInvoiceNumber: parent, ...plus })

const totalHT = (mouvements: ReadonlyArray<{ montantHT: number }>) => Math.round(mouvements.reduce((s, m) => s + m.montantHT, 0) * 100) / 100
const chiffres = (documents: Array<FacturePainel | null>) => {
  const { facture: facturé, encaisse, reste, taux, ouvertes, factures, paiements } = facturationDuPainel(documents)
  // Le graphique et la jauge disent la même chose : mois par mois, les mêmes totaux.
  expect({ facturé: totalHT(factures), encaisse: totalHT(paiements), total: totalHT([{ montantHT: encaisse }, { montantHT: reste }]) })
    .toEqual({ facturé, encaisse, total: facturé })
  return { facturé, encaisse, reste, taux, ouvertes: ouvertes.map(o => [o.facture.docNumber, o.reste]) }
}

describe('facturationDuPainel', () => {
  it('payée ou à encaisser : les deux font toujours le total facturé', () => {
    expect(chiffres([
      facture('FT-1', 1000, { status: 'paid' }), facture('FT-2', 600), facture('FT-3', 2400, { status: 'overdue' }),
    ])).toEqual({ facturé: 4000, encaisse: 1000, reste: 3000, taux: 25, ouvertes: [['FT-3', 2400], ['FT-2', 600]] })
  })

  it('rien de facturé : aucun taux, plutôt que 0 % ou 100 %', () => {
    expect(chiffres([])).toEqual({ facturé: 0, encaisse: 0, reste: 0, taux: null, ouvertes: [] })
    // Brouillons, devis, documents illisibles : rien n'est facturé.
    expect(chiffres([
      null, facture('', 900, { status: 'brouillon' }), facture('BR-1', 900), facture('ORC-1', 900, { docType: 'devis' }),
    ]).facturé).toBe(0)
  })

  it('acompte sur une facture : la facture n’est comptée qu’une fois, son reste baisse quand il est payé', () => {
    const documents = [facture('FT-1', 1000), acompte('AD-1', 300, 'FT-1', { status: 'paid' }), acompte('AD-2', 200, 'FT-1')]
    expect(chiffres(documents)).toEqual({ facturé: 1000, encaisse: 300, reste: 700, taux: 30, ouvertes: [['FT-1', 700]] })
    documents[0].status = 'paid'
    expect(chiffres(documents)).toEqual({ facturé: 1000, encaisse: 1000, reste: 0, taux: 100, ouvertes: [] })
  })

  it('acompte sur un devis : une facture comme une autre', () => {
    expect(chiffres([acompte('AD-1', 300, 'ORC-9', { status: 'paid' }), facture('FT-1', 700)]))
      .toEqual({ facturé: 1000, encaisse: 300, reste: 700, taux: 30, ouvertes: [['FT-1', 700]] })
  })

  it('avoir : déduit de sa facture à encaisser, ou de ce qui est encaissé si elle est payée', () => {
    expect(chiffres([facture('FT-1', 1000), avoir('NC-1', 250, 'FT-1')]))
      .toEqual({ facturé: 750, encaisse: 0, reste: 750, taux: 0, ouvertes: [['FT-1', 750]] })
    expect(chiffres([facture('FT-1', 1000, { status: 'paid' }), avoir('NC-1', 250, 'FT-1')]))
      .toEqual({ facturé: 750, encaisse: 750, reste: 0, taux: 100, ouvertes: [] })
    // Marqué payé alors que sa facture ne l'est pas : il réduit le reste, il n'encaisse rien en négatif.
    expect(chiffres([facture('FT-1', 1000), avoir('NC-1', 250, 'FT-1', { status: 'paid' })]))
      .toEqual({ facturé: 750, encaisse: 0, reste: 750, taux: 0, ouvertes: [['FT-1', 750]] })
    // Avoir total : plus rien à encaisser sur cette facture.
    expect(chiffres([facture('FT-1', 1000), avoir('NC-1', 1000, 'FT-1'), facture('FT-2', 500)]))
      .toEqual({ facturé: 500, encaisse: 0, reste: 500, taux: 0, ouvertes: [['FT-2', 500]] })
  })

  it('avoir d’une facture réglée en partie par acompte : déduit une seule fois', () => {
    expect(chiffres([facture('FT-1', 1000), acompte('AD-1', 300, 'FT-1', { status: 'paid' }), avoir('NC-1', 100, 'FT-1')]))
      .toEqual({ facturé: 900, encaisse: 300, reste: 600, taux: 33.3, ouvertes: [['FT-1', 600]] })
  })

  it('avoir plus gros que le reste d’une facture réglée par acomptes : la différence est à rendre', () => {
    const regles = [facture('FT-1', 1000), acompte('AD-1', 300, 'FT-1', { status: 'paid' }), acompte('AD-2', 700, 'FT-1', { status: 'paid' })]
    expect(chiffres([...regles, avoir('NC-1', 250, 'FT-1')])).toEqual({ facturé: 750, encaisse: 750, reste: 0, taux: 100, ouvertes: [] })
    expect(chiffres([...regles.slice(0, 2), avoir('NC-1', 900, 'FT-1')])).toEqual({ facturé: 100, encaisse: 100, reste: 0, taux: 100, ouvertes: [] })
    // Tout est annulé : rien de cette facture ne compte dans l'encaissé des autres.
    expect(chiffres([...regles.slice(0, 2), avoir('NC-1', 1000, 'FT-1'), facture('FT-2', 500, { status: 'paid' })]))
      .toEqual({ facturé: 500, encaisse: 500, reste: 0, taux: 100, ouvertes: [] })
  })

  it('avoir sur un acompte : l’acompte ne compte plus que pour ce qu’il en reste', () => {
    expect(chiffres([facture('FT-1', 1000), acompte('AD-1', 300, 'FT-1', { status: 'paid' }), avoir('NC-1', 100, 'AD-1')]))
      .toEqual({ facturé: 1000, encaisse: 200, reste: 800, taux: 20, ouvertes: [['FT-1', 800]] })
  })

  it('avoir sans lien vers sa facture (documents d’avant le 09/12/2026) : déduit du reste de l’ensemble, puis de l’encaissé', () => {
    expect(chiffres([facture('FT-1', 1000), avoir('NC-1', 400, '')]))
      .toEqual({ facturé: 600, encaisse: 0, reste: 600, taux: 0, ouvertes: [['FT-1', 1000]] })
    expect(chiffres([facture('FT-1', 1000, { status: 'paid' }), avoir('NC-1', 400, 'INCONNUE')]))
      .toEqual({ facturé: 600, encaisse: 600, reste: 0, taux: 100, ouvertes: [] })
  })

  it('100 % seulement quand tout est encaissé', () => {
    expect(chiffres([facture('FT-1', 99999, { status: 'paid' }), facture('FT-2', 1)]).taux).toBe(99.9)
  })

  it('annulée ou remboursée : ne compte plus, son avoir non plus', () => {
    for (const status of ['annule', 'cancelled', 'refunded', 'rembourse']) {
      expect(chiffres([facture('FT-1', 1000, { status }), avoir('NC-1', 1000, 'FT-1'), facture('FT-2', 500, { status: 'payee' })]))
        .toEqual({ facturé: 500, encaisse: 500, reste: 0, taux: 100, ouvertes: [] })
    }
  })

  it('échéance : la règle du PDF, et la plus proche de ce qui n’est pas payé', () => {
    const echeance = (documents: FacturePainel[]) => facturationDuPainel(documents).ouvertes
      .map(o => (o.echeance ? cleDate(o.echeance) : null))
    expect(echeance([facture('FT-1', 10)])).toEqual(['2026-12-31']) // 30 jours par défaut
    expect(echeance([facture('FT-1', 10, { paymentDelay: '60 jours fin de mois' })])).toEqual(['2027-01-31'])
    expect(echeance([facture('FT-1', 10, { paymentDue: '2026-12-20' })])).toEqual(['2026-12-20'])
    expect(echeance([facture('FT-1', 10, { docDate: '' })])).toEqual([null])
    expect(echeance([
      facture('FT-1', 1000, { paymentDue: '2027-02-28' }),
      acompte('AD-1', 300, 'FT-1', { paymentDue: '2026-12-10', status: 'paid' }),
      acompte('AD-2', 300, 'FT-1', { paymentDue: '2027-01-10' }),
    ])).toEqual(['2027-01-10'])
    // Acompte annulé par un avoir : il n'attend plus de paiement, l'échéance de la facture reprend.
    expect(echeance([
      facture('FT-1', 1000, { paymentDue: '2027-02-28' }), acompte('AD-1', 300, 'FT-1', { paymentDue: '2026-12-10' }), avoir('NC-1', 300, 'AD-1'),
    ])).toEqual(['2027-02-28'])
  })

  it('nom du client : tel que le document le porte', () => {
    const clients = facturationDuPainel([
      facture('FT-1', 30, { clientName: 'Ana' }), facture('FT-2', 20, { clientName: undefined, client_name: 'Rui' }),
      facture('FT-3', 10, { clientName: undefined }),
    ]).ouvertes.map(o => o.client)
    expect(clients).toEqual(['Ana', 'Rui', ''])
  })
})

describe('séries par mois', () => {
  const maintenant = new Date(2026, 11, 23, 15, 0)

  it('douze mois, celui en cours compris', () => {
    expect(douzeDerniersMois(maintenant).map(cleDate)).toEqual([
      '2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01', '2026-06-01', '2026-07-01', '2026-08-01',
      '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01',
    ])
    expect(douzeDerniersMois(new Date(2027, 0, 1)).map(cleDate)[0]).toBe('2026-02-01')
  })

  it('un montant compte dans le mois de son jour ; sans date, dans aucun', () => {
    const mois = douzeDerniersMois(maintenant).slice(-2)
    expect(totauxParMois([
      { jour: '2026-11-30', montantHT: 10.1 }, { jour: '2026-12-01', montantHT: 20.2 }, { jour: '2026-12-31', montantHT: 0.1 },
      { jour: null, montantHT: 99 }, { jour: '2025-12-15', montantHT: 99 },
    ], mois)).toEqual([10.1, 20.3])
  })

  it('facturé au jour de la facture, encaissé au jour du paiement, avoir en moins', () => {
    const facturation = facturationDuPainel([
      facture('FT-1', 1000, { docDate: '2026-10-05', status: 'paid', paidAt: '2026-11-20' }),
      facture('FT-2', 500, { docDate: '2026-11-02', status: 'paid' }), // payée sans jour noté : jour de la facture
      avoir('NC-1', 200, 'FT-1', { docDate: '2026-12-03' }),
    ])
    const series = seriesDuPainel(facturation, [], new Map(), maintenant)
    expect(series.mois.map(m => m.getMonth() + 1)).toEqual([7, 8, 9, 10, 11, 12])
    expect(series.facture).toEqual([0, 0, 0, 1000, 500, -200])
    expect(series.encaisse).toEqual([0, 0, 0, 0, 1500, -200])
  })

  it('avoir fait avant le paiement : l’argent n’est à rendre qu’une fois reçu', () => {
    const facturation = facturationDuPainel([
      facture('FT-1', 1000, { docDate: '2026-10-05', status: 'paid', paidAt: '2026-12-10' }), avoir('NC-1', 200, 'FT-1', { docDate: '2026-11-03' }),
    ])
    expect(seriesDuPainel(facturation, [], new Map(), maintenant).encaisse).toEqual([0, 0, 0, 0, 0, 800])
  })

  it('commence au premier mois facturé ou encaissé, sur six mois au moins', () => {
    const debute = (docDate: string) => seriesDuPainel(facturationDuPainel([facture('FT-1', 10, { docDate })]), [], new Map(), maintenant).mois.length
    expect(debute('2026-03-10')).toBe(10)
    expect(debute('2026-12-10')).toBe(6)
    expect(debute('2025-06-10')).toBe(12) // rien sur la période : les douze mois, vides
  })

  it('chantiers actifs et valeur cumulée : le dernier mois est l’état d’aujourd’hui', () => {
    const obras = [
      { id: 'a', statut: 'En cours', dateDebut: '2026-08-15', dateFin: '2026-09-30', budget: '100' }, // en retard, toujours actif
      { id: 'b', statut: 'Terminé', dateDebut: '2026-07-01', dateFin: '2026-10-02', budget: '10' },
      { id: 'c', statut: 'En attente', dateDebut: '2026-09-01', dateFin: '2027-02-01', budget: '1000' },
      { id: 'd', statut: 'Annulé', dateDebut: '2026-07-01', dateFin: '2026-12-31', budget: '9999' },
      { id: 'e', statut: 'En cours', dateDebut: '', dateFin: '', budget: '5' },
    ]
    const series = seriesDuPainel({ factures: [{ jour: '2026-12-01', montantHT: 1 }], paiements: [] }, obras, valeurDesObras(obras, []), maintenant)
    expect(series.actifs).toEqual([1, 2, 2, 2, 1, 2])
    expect(series.valeur).toEqual([10, 110, 1110, 1110, 1110, 1115])
  })
})

describe('valeurDesObras et acomptesFactures', () => {
  const obras = [
    { id: 'o1', client: 'Cliente A', statut: 'En cours', budget: '45000' },
    { id: 'o2', client: 'Cliente B', statut: 'Terminé', budget: 8000 },
    { id: 'o3', client: 'Cliente C', statut: 'Annulé', budget: '1000,50' },
  ]

  it('ce qui est facturé remplace la valeur de la fiche dès qu’une facture existe', () => {
    expect(Object.fromEntries(valeurDesObras(obras, [facture('FT-1', 9100, { clientName: 'Cliente B' })])))
      .toEqual({ o1: 45000, o2: 9100, o3: 1000.5 })
  })

  it.each(['annule', 'cancelled', 'refunded', 'rembourse'])('une facture « %s » ne donne plus sa valeur au chantier', (status) => {
    const documents = [null, facture('FT-1', 9100, { clientName: 'Cliente B', status })]
    expect(valeurDesObras(obras, documents).get('o2')).toBe(8000)
  })

  it('factures toutes annulées par des avoirs : la valeur de la fiche, aux centimes d’arrondi près', () => {
    const [fachada, telhado] = [10_250.7, 3100.2] // 10250.7 + 3100.2 - 10250.7 - 3100.2 ne fait pas tout à fait 0
    const documents = [facture('FT-1', fachada), facture('FT-2', telhado), avoir('NC-1', fachada, 'FT-1'), avoir('NC-2', telhado, 'FT-2')]
    expect(valeurDesObras(obras, documents).get('o1')).toBe(45_000)
  })

  it('acomptes facturés, payés ou non, avoirs déduits ; pas ceux d’un chantier annulé', () => {
    const documents = [
      acompte('AD-1', 3000, 'ORC-1', { status: 'paid' }),
      acompte('AD-2', 700, 'FT-1', { status: 'paid', clientName: 'Cliente B' }), facture('FT-1', 7000, { clientName: 'Cliente B' }),
      avoir('NC-1', 500, 'AD-1'),
      acompte('AD-3', 900, 'ORC-2'), // pas encore payé : il compte aussi
      acompte('AD-4', 800, 'ORC-3', { status: 'paid', clientName: 'Cliente C' }), // seul chantier de ce client : annulé
      acompte('AD-5', 60, 'ORC-4', { status: 'paid', clientName: 'Cliente B', chantierId: 'o3' }), // rattaché à l'annulé
      acompte('AD-6', 50, 'ORC-5', { status: 'refunded' }), acompte('AD-7', 40, 'ORC-6', { status: 'annule' }), null,
    ]
    expect(acomptesFactures(documents, obras)).toBe(4100)
    expect(acomptesFactures([], obras)).toBe(0)
  })
})

describe('semaineEnCours', () => {
  const obras = [
    { id: 'a', titre: 'Moradia', statut: 'En cours', dateDebut: '2026-12-21', dateFin: '2026-12-27' },
    { id: 'b', titre: 'Telhado', statut: 'En attente', dateDebut: '2026-12-23', dateFin: '2027-01-15' },
    { id: 'c', titre: 'Anulada', statut: 'Annulé', dateDebut: '2026-12-22', dateFin: '2026-12-24' },
    { id: 'd', titre: 'Antes', statut: 'Terminé', dateDebut: '2026-11-02', dateFin: '2026-12-20' },
  ]
  const rendezVous = [{ jour: '2026-12-23', titre: 'Visita' }, { jour: '2026-12-28', titre: 'Depois' }]

  it('du lundi au dimanche, quel que soit le jour', () => {
    const attendu = ['2026-12-21 debut Moradia', '2026-12-23 debut Telhado', '2026-12-23 rendez-vous Visita', '2026-12-27 fin Moradia']
    for (const jour of [21, 23, 27]) {
      expect(semaineEnCours(obras, rendezVous, new Date(2026, 11, jour, 23, 30)).map(e => `${e.jour} ${e.genre} ${e.titre}`)).toEqual(attendu)
    }
    expect(semaineEnCours(obras, rendezVous, new Date(2026, 11, 28)).map(e => e.titre)).toEqual(['Depois'])
  })
})
