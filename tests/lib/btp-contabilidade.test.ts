/** Calculs de la Comptabilité d'une société BTP (design final) : ventes, prestations de l'Agenda, dépenses. */
import { describe, expect, it } from 'vitest'
import {
  deLaPeriode, depensesDesChantiers, depensesHT, depensesSaisies, doublonsPossibles, interventionsTerminees, parMois, repartir, totalDesVentes, tvaDeductible,
  tvaParTaux, ventesDe, type Vente,
} from '@/lib/btp/contabilidade'
import type { Facture } from '@/lib/btp/factures'
import { facturationDuPainel } from '@/lib/btp/painel'
import type { DepenseObra } from '@/lib/btp/rentabilite-obra'
import type { Artisan, Booking, Service } from '@/lib/types'
import { acompte, avoir, devis, facture } from '../helpers/documents-btp'

const taxe = (montant: number, taux: number) => ({ tvaEnabled: true, lines: [{ description: 'Trabalhos', qty: 1, priceHT: montant, totalHT: montant, tvaRate: taux }] })
const ventes = (...documents: unknown[]): Vente[] => ventesDe(documents as Facture[], facturationDuPainel(documents as never), 'PT')
const resume = ({ doc, etat, compriseDans }: Vente) => [(doc as { docNumber?: string }).docNumber, etat, compriseDans]

describe('ventes : les factures de la société, chacune une seule fois', () => {
  it('un brouillon, un devis et une facture annulée n’y sont pas ; un avoir se déduit', () => {
    const lignes = ventes(
      facture('FT-1', 1000, { ...taxe(1000, 20), status: 'paid', paidAt: '2030-02-01', docDate: '2030-01-10' }), facture('FT-2', 400, { ...taxe(400, 20), docDate: '2030-02-10' }),
      facture('FT-3', 900, { status: 'brouillon' }), facture('FT-4', 800, { status: 'annule' }), devis('ORC-1', 5000), avoir('NC-1', 100, 'FT-2', { ...taxe(-100, 20), docDate: '2030-03-01' }),
    )
    expect(lignes.map(resume)).toEqual([['FT-1', 'encaissee', undefined], ['FT-2', 'aEncaisser', undefined], ['NC-1', 'deduite', undefined]])
    expect(totalDesVentes(lignes)).toEqual({ ht: 1300, tva: 260, ttc: 1560, sansTva: 0 })
  })

  it('une facture entièrement annulée par un avoir est soldée, pas encaissée', () => {
    const lignes = ventes(facture('FT-1', 1000), avoir('NC-1', 1000, 'FT-1'), facture('FT-2', 500, { status: 'paid' }))
    expect(new Map(lignes.map((vente) => [resume(vente)[0], vente.etat]))).toEqual(new Map([['FT-1', 'soldee'], ['NC-1', 'deduite'], ['FT-2', 'encaissee']]))
  })

  it('« soldée » suppose un avoir : une facture à 0 € impayée reste à encaisser', () => {
    expect(ventes(facture('FT-1', 0))[0].etat).toBe('aEncaisser')
    expect(ventes(facture('FT-1', 0), avoir('NC-1', 50, 'FT-1', { status: 'annule' }))[0].etat).toBe('aEncaisser')
    // L'avoir d'une autre facture ne la solde pas.
    expect(ventes(facture('FT-1', 0), facture('FT-2', 100), avoir('NC-1', 100, 'FT-2')).map(resume)).toEqual([['FT-1', 'aEncaisser', undefined], ['FT-2', 'soldee', undefined], ['NC-1', 'deduite', undefined]])
  })

  it('le total est celui du reste du logiciel', () => {
    const documents = [
      facture('FT-1', 1000.55), facture('FT-2', 5000, { docDate: '2030-04-01' }), acompte('AD-1', 1500, 'FT-2'), acompte('AD-2', 700, 'ORC-9'), avoir('NC-1', 200, 'FT-1'), avoir('NC-2', 1500, 'AD-1'),
    ]
    const lignes = ventes(...documents)
    expect(totalDesVentes(lignes).ht).toBe(facturationDuPainel(documents).facture)
  })

  it('un acompte pris sur une facture, et son avoir, sont marqués ; celui d’un devis compte', () => {
    const lignes = ventes(facture('FT-2', 5000), acompte('AD-1', 1500, 'FT-2', { status: 'paid' }), acompte('AD-2', 700, 'ORC-9'), avoir('NC-2', 1500, 'AD-1'))
    expect(new Map(lignes.map((vente) => [resume(vente)[0], vente.compriseDans]))).toEqual(new Map([['FT-2', undefined], ['AD-2', undefined], ['AD-1', 'FT-2'], ['NC-2', 'FT-2']]))
  })

  it('un acompte annulé, ou pris sur une facture annulée, n’est pas au journal', () => {
    const lignes = ventes(facture('FT-1', 5000), acompte('AD-1', 1500, 'FT-1', { status: 'annule' }), facture('FT-2', 900, { status: 'annule' }), acompte('AD-2', 300, 'FT-2'))
    expect(lignes.map((vente) => resume(vente)[0])).toEqual(['FT-1'])
  })

  it('la TVA de chaque taux, l’autoliquidation et une facture sans TVA', () => {
    const lignes = ventes(
      facture('FT-1', 0, { tvaEnabled: true, lines: [{ description: 'a', qty: 1, priceHT: 100, totalHT: 100, tvaRate: 23 }, { description: 'b', qty: 1, priceHT: 200, totalHT: 200, tvaRate: 6 }] }),
      facture('FT-2', 50, taxe(50, 23)), facture('FT-3', 300, { ...taxe(300, 20), regimeTva: 'autoliquidation_btp' }), facture('FT-4', 80, { ...taxe(80, 20), tvaEnabled: false }),
    )
    expect(tvaParTaux(lignes.slice(0, 2))).toEqual([{ taux: 23, montant: 34.5 }, { taux: 6, montant: 12 }])
    expect(lignes[0].taux).toEqual([{ taux: 6, montant: 12 }, { taux: 23, montant: 23 }])
    expect(lignes[3].tva).toBe(0)
    expect(lignes[3].taux).toHaveLength(0)
  })

  it('un document à moitié écrit ne casse rien, et le document rendu est celui d’origine', () => {
    const abime = { docType: 'facture', status: 'envoye', docNumber: 'FT-1', docDate: 12, lines: null, clientName: { a: 1 } }
    const [vente] = ventes(abime)
    expect(vente).toMatchObject({ jour: null, client: '', ht: 0, ttc: 0 })
    expect(vente.doc).toBe(abime)
    // Un ancien statut est lu autrement, sans changer le document : c'est lui que l'on ouvre en PDF.
    const ancien = facture('FT-2', 100, { status: 'paye' })
    expect(ventes(ancien)[0]).toMatchObject({ etat: 'encaissee' })
    expect(ventes(ancien)[0].doc).toBe(ancien)
  })
})

describe('périodes', () => {
  const lignes = [{ jour: '2030-01-05', n: 1 }, { jour: '2030-03-31', n: 2 }, { jour: null, n: 3 }, { jour: '2030-04-01', n: 4 }, { jour: '2029-01-05', n: 5 }]
  it('garde les lignes de la période, la plus récente d’abord', () => {
    expect(deLaPeriode(lignes, { annee: 2030, trimestre: 0 }).map(({ n }) => n)).toEqual([2, 1])
    expect(deLaPeriode(lignes, { annee: 2030 }).map(({ n }) => n)).toEqual([4, 2, 1])
  })
  it('range les montants dans leur mois', () => {
    expect(parMois(lignes, 2030, ({ n }) => n)).toEqual([1, 0, 2, 4, 0, 0, 0, 0, 0, 0, 0, 0])
  })
  it('additionne par nom, le plus gros d’abord', () => {
    expect(repartir([{ a: 'x', m: 0.1 }, { a: 'y', m: 1 }, { a: 'x', m: 0.2 }], ({ a }) => a, ({ m }) => m)).toEqual([{ nom: 'y', montant: 1 }, { nom: 'x', montant: 0.3 }])
  })
})

describe('prestations terminées de l’Agenda', () => {
  const fiche = { id: 'a', country: 'PT', language: 'pt', tva_auto_activate: true } as unknown as Artisan
  const rdv = (plus: Record<string, unknown>) => ({ id: 'r', status: 'completed', booking_date: '2030-02-03', price_ttc: 123, notes: 'Client: Cliente A | Tel: 910 000 001', ...plus }) as unknown as Booking
  it('seulement celles terminées, avec leur client et leur prestation', () => {
    const lues = interventionsTerminees([rdv({ id: 'r1', service_id: 's' }), rdv({ id: 'r2', status: 'confirmed' }), null, rdv({ id: 'r3', notes: null, price_ttc: null, booking_date: 'demain' })], [{ id: 's', name: 'Muro' } as unknown as Service], fiche)
    expect(lues.map(({ id }) => id)).toEqual(['r1', 'r3'])
    expect(lues[0]).toMatchObject({ jour: '2030-02-03', prestation: 'Muro', client: 'Cliente A', ttc: 123 })
    expect(lues[0].ht + lues[0].tva).toBeCloseTo(123, 2)
    expect(lues[1]).toMatchObject({ jour: null, prestation: '', client: '', ht: 0, tva: 0, ttc: 0 })
  })
})

describe('dépenses', () => {
  const saisie = (plus: Record<string, unknown>) => ({ id: '1', label: 'Areia', amount: 120, category: 'materiel', date: '2030-02-03', notes: '', ...plus })
  const chantier = (plus: Partial<DepenseObra> & Record<string, unknown>) => ({ id: 'd', label: 'Cimento', amount: 100, category: 'materiaux', date: '2030-02-03', chantier_id: 'o1', ...plus }) as DepenseObra

  it('celles saisies ici sont TVA comprise, au taux normal du pays', () => {
    expect(depensesSaisies([saisie({})], 0.2)[0]).toMatchObject({ ht: 100, tva: 20, ttc: 120, categorie: 'materiel', description: 'Areia' })
    expect(depensesSaisies([saisie({ amount: '123' })], 0.23)[0]).toMatchObject({ ht: 100, tva: 23, ttc: 123 })
    // Au centime : la TVA est ce qui reste, pour que les deux parts refassent le montant payé.
    expect(depensesSaisies([saisie({ amount: 100 })], 0.23)[0]).toMatchObject({ ht: 81.3, tva: 18.7, ttc: 100 })
  })
  it('une ligne abîmée ne casse rien : montant nul, catégorie « autre », sans jour', () => {
    expect(depensesSaisies([null, 'x', saisie({ amount: 'abc', category: 'inconnue', date: undefined, label: 4 })], 0.2)).toEqual([
      expect.objectContaining({ ht: 0, tva: 0, ttc: 0, categorie: 'autre', jour: null, description: '' }),
    ])
  })
  it('celles des chantiers sont hors taxe, sans TVA connue ; sans chantier, c’est une copie, elle ne compte pas', () => {
    const lues = depensesDesChantiers([chantier({}), chantier({ id: 'e', chantier_id: undefined, chantierId: 'o2', category: 'peage' }), chantier({ id: 'f', chantier_id: undefined }), null as unknown as DepenseObra])
    expect(lues.map(({ chantier: ou, categorie, ht, tva, ttc }) => [ou, categorie, ht, tva, ttc])).toEqual([['o1', 'materiel', 100, null, null], ['o2', 'transport', 100, null, null]])
  })
  it('totaux : hors taxe pour toutes, TVA des seules dépenses saisies ici', () => {
    const toutes = [...depensesSaisies([saisie({})], 0.2), ...depensesDesChantiers([chantier({ amount: 50.05 })])]
    expect([depensesHT(toutes), tvaDeductible(toutes)]).toEqual([150.05, 20])
  })
  it('signale un doublon possible : même jour et même montant, avec ou sans TVA', () => {
    const possibles = (montant: number, date = '2030-02-03') => doublonsPossibles([...depensesSaisies([saisie({})], 0.2), ...depensesDesChantiers([chantier({ amount: montant, date })])]).map(({ description }) => description)
    expect([possibles(100), possibles(120), possibles(120.01)]).toEqual([['Areia'], ['Areia'], ['Areia']])
    expect([possibles(110), possibles(100, '2030-02-04')]).toEqual([[], []])
  })
})
