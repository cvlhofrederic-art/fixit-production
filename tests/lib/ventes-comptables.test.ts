/** Ventes de l'écran Comptabilité & Fiscalité partagé (lib/documents/ventes-comptables.ts) : artisans, et sociétés en Rétro. */
import { describe, expect, it } from 'vitest'
import { totalDesVentes, ventesDe } from '@/lib/btp/contabilidade'
import { documentsLisibles } from '@/lib/btp/factures'
import { facturationDuPainel } from '@/lib/btp/painel'
import { fichierFec } from '@/lib/documents/export-fec'
import { ventesDesFactures, ventesDesRendezVous, type VenteComptable } from '@/lib/documents/ventes-comptables'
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
  })
})
