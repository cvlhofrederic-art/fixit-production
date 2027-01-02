/** Ventes de l'écran Comptabilité & Fiscalité partagé (lib/documents/ventes-comptables.ts) : artisans, et sociétés en Rétro. */
import { describe, expect, it } from 'vitest'
import { totalDesVentes, ventesDe } from '@/lib/btp/contabilidade'
import { documentsLisibles } from '@/lib/btp/factures'
import { facturationDuPainel } from '@/lib/btp/painel'
import { fichierFec } from '@/lib/documents/export-fec'
import { regimeDeTva, ventesDesFactures, ventesDesRendezVous, type VenteComptable } from '@/lib/documents/ventes-comptables'
import type { Artisan, Booking } from '@/lib/types'

type Doc = Record<string, unknown>
const ligne = (totalHT: number, tvaRate = 20) => ({ id: 1, description: 'Travaux', qty: 1, unit: 'f', priceHT: totalHT, totalHT, tvaRate })
const facture = (docNumber: string, docDate: string, status: string, lines: object[], reste: Doc = {}): Doc => ({
  id: `id-${docNumber}`, docType: 'facture', docNumber, docDate, status, clientName: `Client ${docNumber}`, docTitle: `Travaux ${docNumber}`, lines, ...reste,
})

const PAYEE = facture('F-2031-001', '2031-05-06', 'paid', [ligne(1000)])
const ENVOYEE = facture('F-2031-002', '2031-05-10', 'envoye', [ligne(500, 10)])
const AVOIR = facture('AV-2031-001', '2031-05-12', 'envoye', [ligne(-200)], { factureSubType: 'avoir', parentInvoiceNumber: 'F-2031-001' })
const ACOMPTE_SUR_FACTURE = facture('F-2031-003', '2031-05-11', 'paid', [ligne(150, 10)], { factureSubType: 'acompte', parentInvoiceNumber: 'F-2031-002' })
const COMPTE: Doc[] = [
  PAYEE, ENVOYEE, AVOIR, ACOMPTE_SUR_FACTURE,
  facture('F-2031-004', '2031-05-13', 'cancelled', [ligne(9000)]),
  facture('BR-0001', '2031-05-13', 'brouillon', [ligne(8000)]),
  { ...facture('D-2031-001', '2031-05-01', 'signed', [ligne(7000)]), docType: 'devis' },
]

const ventes = (documents: readonly Doc[], estSociete = false, pays: 'FR' | 'PT' = 'FR') => ventesDesFactures(documents, pays, estSociete)
const resume = ({ jour, piece, ht, ttc, etat }: VenteComptable) => [jour, piece, ht, ttc, etat]
const total = (liste: readonly VenteComptable[]) => ({ ht: liste.reduce((s, v) => s + v.ht, 0), ttc: liste.reduce((s, v) => s + v.ttc, 0) })

describe('factures émises', () => {
  it.each([['artisan', false], ['société', true]] as const)('%s : chaque facture une fois, la plus récente d’abord ; ni brouillon, ni devis, ni annulée, ni acompte déjà compris', (_, estSociete) => {
    expect(ventes(COMPTE, estSociete).map(resume)).toEqual([
      ['2031-05-12', 'AV-2031-001', -200, -240, 'deduite'],
      ['2031-05-10', 'F-2031-002', 500, 550, 'aEncaisser'],
      ['2031-05-06', 'F-2031-001', 1000, 1200, 'encaissee'],
    ])
  })

  it('client, travaux et clé ; deux factures du même jour : le plus grand numéro d’abord', () => {
    const lues = ventes([PAYEE, facture('F-2031-10', '2031-05-06', 'paid', [ligne(1)]), facture('F-2031-9', '2031-05-06', 'paid', [ligne(1)], { docTitle: '  ' })])
    expect(lues.map(({ piece }) => piece)).toEqual(['F-2031-10', 'F-2031-9', 'F-2031-001'])
    expect(lues.map(({ client }) => client)).toEqual(['Client F-2031-10', 'Client F-2031-9', 'Client F-2031-001'])
    expect(lues.map(({ travaux }) => travaux)).toEqual(['Travaux F-2031-10', '', 'Travaux F-2031-001'])
    expect(new Set(lues.map(({ cle }) => cle)).size).toBe(3)
  })

  it('sans TVA (franchise) : le même montant avec et sans', () => {
    expect(ventes([{ ...PAYEE, tvaEnabled: false }]).map(resume)).toEqual([['2031-05-06', 'F-2031-001', 1000, 1000, 'encaissee']])
  })

  it('Portugal : la TVA de 23 % des lignes', () => {
    const [vente] = ventes([facture('FT 1', '2031-05-06', 'envoye', [ligne(1000, 23)])], false, 'PT')
    expect([vente.ht, vente.ttc]).toEqual([1000, 1230])
  })

  it('artisan, document au rendu complet : matériaux et frais compris', () => {
    const complete = facture('F-2031-020', '2031-05-06', 'paid', [ligne(1000)], {
      versionRendu: 2, materialLines: [ligne(200, 10)], fraisAnnexes: [{ id: 'f', total_ht: 50, tva_applicable: 20 }],
    })
    expect(total(ventes([complete]))).toEqual({ ht: 1250, ttc: 1480 })
  })

  it.each([['artisan', false], ['société', true]] as const)('%s : une facture sans détail garde son total hors taxe, sa TVA est inconnue', (_, estSociete) => {
    const sommaire: Doc = { id: 'x', docType: 'facture', docNumber: 'F-2031-030', docDate: '2031-05-06', status: 'paid', totalHT: 300 }
    expect(ventes([sommaire], estSociete)).toMatchObject([{ ht: 300, ttc: 300, tvaInconnue: true, client: '', travaux: '' }])
    expect(ventes([PAYEE], estSociete)[0].tvaInconnue).toBe(false)
  })

  it('une date absente ou illisible n’est d’aucun jour ; une ligne vide ne bloque pas les autres', () => {
    const abimes = [null, facture('F-1', '', 'paid', [ligne(10)]), facture('F-2', 'bientôt', 'paid', [ligne(20)]), PAYEE] as Doc[]
    expect(ventes(abimes).map(({ jour, piece }) => [jour, piece])).toEqual([['2031-05-06', 'F-2031-001'], ['', 'F-2'], ['', 'F-1']])
  })

  it('un avoir qui solde une facture : ni payée, ni à encaisser', () => {
    const solde = facture('AV-2', '2031-05-12', 'envoye', [ligne(-500, 10)], { factureSubType: 'avoir', parentInvoiceNumber: 'F-2031-002' })
    expect(ventes([ENVOYEE, solde]).map(({ piece, etat }) => [piece, etat])).toEqual([['AV-2', 'deduite'], ['F-2031-002', 'soldee']])
  })
})

describe('facture en partie payée', () => {
  const resteDe = (documents: readonly Doc[], estSociete = false) => Object.fromEntries(ventes(documents, estSociete).map(({ piece, reste }) => [piece, reste]))

  it.each([['artisan', false], ['société', true]] as const)('%s : ce qui reste dû après l’acompte payé ; rien pour les autres', (_, estSociete) => {
    expect(resteDe(COMPTE, estSociete)).toEqual({ 'AV-2031-001': undefined, 'F-2031-002': 350, 'F-2031-001': undefined })
  })

  it('un acompte pas encore payé, ou un avoir seul, n’est pas un paiement', () => {
    expect(resteDe([ENVOYEE, { ...ACOMPTE_SUR_FACTURE, status: 'envoye' }])).toEqual({ 'F-2031-002': undefined })
    const avoir = facture('AV-2', '2031-05-12', 'envoye', [ligne(-100, 10)], { factureSubType: 'avoir', parentInvoiceNumber: 'F-2031-002' })
    expect(resteDe([ENVOYEE, avoir])).toEqual({ 'AV-2': undefined, 'F-2031-002': undefined })
    expect(resteDe([ENVOYEE, avoir, ACOMPTE_SUR_FACTURE])['F-2031-002']).toBe(250)
  })

  it('une facture payée qui garde le numéro d’une autre, sans être son acompte, ne l’a pas payée en partie', () => {
    expect(ventes([ENVOYEE, { ...ACOMPTE_SUR_FACTURE, factureSubType: 'standard' }])).toMatchObject([
      { piece: 'F-2031-003', etat: 'encaissee', reste: undefined }, { piece: 'F-2031-002', etat: 'aEncaisser', reste: undefined },
    ])
  })

  describe('artisan, documents d’avant le rendu complet : leur PDF ne compte ni matériaux, ni frais', () => {
    const sections = (part: number): Doc => ({ materialLines: [ligne(800 * part)], fraisAnnexes: [{ id: 'f', total_ht: 50 * part, tva_applicable: 20 }] })
    const ANCIENNE = facture('F-5', '2031-05-06', 'envoye', [ligne(1000)], sections(1))
    const ACOMPTE = facture('F-6', '2031-05-08', 'paid', [ligne(300)], { ...sections(0.3), factureSubType: 'acompte', parentInvoiceNumber: 'F-5' })

    it('le reste non plus', () => {
      expect(ventes([ANCIENNE, ACOMPTE])).toMatchObject([{ ht: 1000, ttc: 1200, reste: 700 }])
      // Au rendu complet, et chez une société, ils comptent des deux côtés.
      expect(ventes([ANCIENNE, ACOMPTE].map((doc) => ({ ...doc, versionRendu: 2 })))).toMatchObject([{ ht: 1850, reste: 1295 }])
      expect(ventes([ANCIENNE, ACOMPTE], true)).toMatchObject([{ ht: 1850, reste: 1295 }])
    })

    it('un avoir de ce que le client devait la solde', () => {
      const avoir = facture('AV-5', '2031-05-09', 'envoye', [ligne(-1000)], { factureSubType: 'avoir', parentInvoiceNumber: 'F-5' })
      expect(ventes([ANCIENNE, avoir]).map(({ piece, etat }) => [piece, etat])).toEqual([['AV-5', 'deduite'], ['F-5', 'soldee']])
    })
  })
})

describe('un artisan facture-t-il la TVA ce jour-là ?', () => {
  const AVEC = (jour: string) => facture(`F-${jour}`, jour, 'paid', [ligne(100)], { tvaEnabled: true })
  const SANS = (jour: string) => facture(`F-${jour}`, jour, 'paid', [ligne(100)], { tvaEnabled: false })
  const jours = (documents: readonly Doc[], parDefaut: boolean, ...voulus: string[]) => {
    const factureLaTva = regimeDeTva(ventes(documents), parDefaut)
    return voulus.map(factureLaTva)
  }

  it.each([true, false])('sans aucune facture : le réglage de ses documents (%s)', (parDefaut) => {
    expect(jours([], parDefaut, '2031-05-06', '2020-01-01')).toEqual([parDefaut, parDefaut])
  })

  it.each([true, false])('ses factures passent avant ce réglage (%s)', (parDefaut) => {
    expect(jours([AVEC('2031-05-06')], parDefaut, '2031-01-01', '2031-12-31')).toEqual([true, true])
    expect(jours([SANS('2031-05-06')], parDefaut, '2031-01-01', '2031-12-31')).toEqual([false, false])
  })

  it('une année sans facture suit celle d’avant, pas celle d’après', () => {
    expect(jours([AVEC('2030-05-06')], false, '2029-12-31', '2031-03-01', '2033-03-01')).toEqual([false, true, true])
    expect(jours([SANS('2030-05-06'), AVEC('2032-02-01')], true, '2029-12-31', '2031-03-01', '2032-01-15')).toEqual([true, false, true])
  })

  it('passé à la TVA en cours d’année : après sa dernière facture sans TVA, pas avant', () => {
    const documents = [SANS('2031-02-03'), SANS('2031-04-20'), AVEC('2031-06-02'), AVEC('2031-09-01')]
    expect(jours(documents, false, '2031-01-01', '2031-04-20', '2031-04-21', '2031-06-02', '2031-12-31')).toEqual([false, false, true, true, true])
    // Dans n'importe quel ordre.
    expect(jours([...documents].reverse(), true, '2031-04-20', '2031-04-21')).toEqual([false, true])
  })

  it('déjà à la TVA l’année d’avant : une facture sans TVA en début d’année n’y change rien', () => {
    expect(jours([AVEC('2030-11-02'), SANS('2031-01-10'), AVEC('2031-03-01')], false, '2031-01-05', '2031-01-20')).toEqual([true, true])
    // Revenu à la franchise : aucune facture de l'année n'en porte.
    expect(jours([AVEC('2030-11-02'), SANS('2031-01-10')], true, '2030-12-31', '2031-01-05')).toEqual([true, false])
  })

  it('l’année d’avant est la plus récente, même quand la plus vieille dit autre chose', () => {
    expect(jours([SANS('2028-05-06'), AVEC('2030-05-06')], false, '2031-05-06')).toEqual([true])
    expect(jours([AVEC('2028-05-06'), SANS('2030-05-06')], true, '2031-05-06')).toEqual([false])
  })

  it('ni une facture annulée par un avoir, ni l’avoir, ni une facture sans détail, ni une facture sans date ne le disent', () => {
    const erreur = [{ ...AVEC('2031-02-01'), status: 'envoye' }, facture('AV-1', '2031-02-02', 'envoye', [ligne(-100)], { factureSubType: 'avoir', parentInvoiceNumber: 'F-2031-02-01' })]
    expect(ventes(erreur).map(({ etat }) => etat)).toEqual(['deduite', 'soldee'])
    expect(jours([...erreur, SANS('2031-03-01')], true, '2031-06-01')).toEqual([false])
    const sommaire: Doc = { id: 'x', docType: 'facture', docNumber: 'F-9', docDate: '2031-02-01', status: 'paid', totalHT: 300 }
    expect(jours([sommaire], true, '2031-06-01')).toEqual([true])
    expect(jours([sommaire, AVEC('2031-03-01')], false, '2031-01-15')).toEqual([true])
    expect(jours([{ ...AVEC(''), docNumber: 'F-10' }], false, '2031-06-01')).toEqual([false])
  })

  it('une facture au régime de la TVA qui n’en porte pas compte quand même : autoliquidation, taux zéro', () => {
    const zero = facture('F-1', '2031-05-06', 'paid', [ligne(100, 0)], { tvaEnabled: true })
    const soustraitance = facture('F-2', '2031-05-06', 'paid', [ligne(100, 0)], { autoliquidationBTP: true })
    for (const doc of [zero, soustraitance]) {
      expect(ventes([doc])).toMatchObject([{ ht: 100, ttc: 100, avecTva: true }])
      expect(jours([doc], false, '2031-06-01')).toEqual([true])
    }
    expect(ventes([SANS('2031-05-06')])[0].avecTva).toBe(false)
  })
})

describe('mêmes chiffres que les autres écrans', () => {
  it('société : ceux du nouveau design', () => {
    const lisibles = documentsLisibles(COMPTE)
    const { ht, ttc } = totalDesVentes(ventesDe(lisibles, facturationDuPainel(lisibles), 'FR'))
    expect(total(ventes(COMPTE, true))).toEqual({ ht, ttc })
  })

  it('artisan : ceux de l’export comptable du téléphone', () => {
    const colonnes = fichierFec(COMPTE, []).contenu.split('\n').slice(1).map((texte) => texte.split('|'))
    const solde = (compte: string) => colonnes.filter((champs) => champs[4] === compte)
      .reduce((s, champs) => s + Number(champs[12].replace(',', '.')) - Number(champs[11].replace(',', '.')), 0)
    const { ht, ttc } = total(ventes(COMPTE))
    expect(solde('706000')).toBeCloseTo(ht, 2)
    expect(-solde('411000')).toBeCloseTo(ttc, 2)
    expect(ht).toBe(1300)
  })
})

describe('rendez-vous terminés', () => {
  const FICHE = { id: 'fiche-1', legal_form: 'SARL', country: 'FR' } as unknown as Artisan
  const rdv = (id: string, reste: Doc) => ({ id, status: 'completed', booking_date: '2031-05-06', price_ttc: 120, ...reste }) as unknown as Booking

  it('encaissés, sans numéro de facture, au prix lu par le client', () => {
    const lus = ventesDesRendezVous([
      rdv('a', { notes: 'Client: M. Alpha Essai | porte', services: { name: 'Pose' } }), rdv('b', { booking_date: '2031-05-09', price_ttc: null }),
      rdv('c', { status: 'confirmed' }), rdv('d', { booking_date: null }),
    ], FICHE)
    expect(lus.map(resume)).toEqual([['2031-05-09', '', 0, 0, 'encaissee'], ['2031-05-06', '', 100, 120, 'encaissee']])
    expect(lus.map(({ client, travaux }) => [client, travaux])).toEqual([['', ''], ['M. Alpha Essai', 'Pose']])
    expect(lus.map(({ avecTva }) => avecTva)).toEqual([true, true])
    expect(ventesDesRendezVous([rdv('a', {})], { ...FICHE, legal_form: 'Auto-entrepreneur' })).toMatchObject([{ ht: 120, ttc: 120, avecTva: false }])
  })
})
