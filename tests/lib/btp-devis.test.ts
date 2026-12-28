/** Attente d'un devis envoyé (lib/btp/devis.ts), au jour du poste et pas à celui de Greenwich. Données fictives. */
import { describe, expect, it } from 'vitest'
import { estGagne, joursDAttente, suivreDevis } from '@/lib/btp/devis'
import { affairesDe, documentsLisibles } from '@/components/dashboard/final/pipeline/lignes'
import { chiffresDesDevis } from '@/lib/btp/statistiques'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import { cartesDuPipeline } from '@/lib/documents/pipeline'
import type { SavedDocument } from '@/lib/types'
import { dansLeFuseau } from '../helpers/fuseau'

const devis = (champs: object) => ({ docType: 'devis', docNumber: 'DEV-1', status: 'envoye', docDate: '2026-06-01', ...champs }) as unknown as SavedDocument & DevisDocument

describe('attente d’une réponse, à Paris', () => {
  dansLeFuseau('Europe/Paris')

  it.each([
    ['envoyé à 0 h 30, lu le même jour', '2026-06-10T00:30:00', 0],
    ['envoyé la veille à 23 h 30', '2026-06-09T23:30:00', 1],
    ['sans envoi lisible : la date du devis', 'hier', 9],
  ])('%s', (_, envoi, jours) => {
    const lisible = new Date(envoi)
    const sentAt = Number.isNaN(lisible.getTime()) ? envoi : lisible.toISOString()
    expect(joursDAttente(devis({ sentAt }), new Date('2026-06-10T00:45:00'))).toBe(jours)
  })

  it('seul un devis envoyé attend : ni un brouillon, ni un devis clos ou gagné', () => {
    const suivis = suivreDevis(['envoye', 'brouillon', 'accepte', 'signe', 'refuse', 'expire'].map((status) => devis({ status })), new Date('2026-06-10T12:00:00'))
    expect(suivis.map(({ etat, attente }) => [etat, attente]).sort(([a], [b]) => String(a).localeCompare(String(b)))).toEqual([
      ['accepte', null], ['brouillon', null], ['envoye', 9], ['expire', null], ['refuse', null], ['signe', null],
    ])
  })
})

describe.each(['Europe/Lisbon', 'Europe/Paris'])('sept jours d’attente, à %s', (fuseau) => {
  dansLeFuseau(fuseau)

  it.each([
    ['passage à l’heure d’été', '2026-03-22T23:59:00', '2026-03-29T00:01:00', 7], ['le lendemain du passage à l’heure d’été', '2026-03-22T23:59:00', '2026-03-30T00:01:00', 8],
    ['passage à l’heure d’hiver', '2026-10-18T00:01:00', '2026-10-25T23:59:00', 7], ['le lendemain du passage à l’heure d’hiver', '2026-10-18T00:01:00', '2026-10-26T00:01:00', 8],
    ['d’une année à l’autre', '2026-12-31T23:59:00', '2027-01-08T00:01:00', 8],
  ])('%s', (_, envoi, lu, jours) => {
    expect(joursDAttente(devis({ sentAt: new Date(envoi).toISOString() }), new Date(lu))).toBe(jours)
  })
})

describe('ordre de la liste', () => {
  const ordre = (liste: object[]) => suivreDevis(liste.map(devis), new Date('2026-12-28T12:00:00')).map(({ doc }) => doc.docNumber)

  it('les numéros se suivent, le plus récent en haut, même quand un devis porte une date antérieure', () => {
    const dates = ['2026-11-04', '2026-10-29', '2026-11-18', '2026-11-25', '2026-11-15', '2026-11-21', '2026-12-11']
    const liste = dates.map((docDate, i) => ({ docNumber: `ORC-2026-00${i + 1}`, docDate }))
    const attendu = [7, 6, 5, 4, 3, 2, 1].map((n) => `ORC-2026-00${n}`)
    expect(ordre(liste)).toEqual(attendu)
    expect(ordre([...liste].reverse())).toEqual(attendu)
  })

  it('un brouillon passe devant, un devis sans date suit le numéro qui le précède', () => {
    expect(ordre([
      { docNumber: 'ORC-2026-001', docDate: '2026-11-04' }, { docNumber: 'ORC-2026-002', docDate: '' }, { docNumber: 'ORC-2026-003', docDate: '2026-11-20' },
      { docNumber: 'BR-1', status: 'brouillon', docDate: '2026-01-01' },
    ])).toEqual(['BR-1', 'ORC-2026-003', 'ORC-2026-002', 'ORC-2026-001'])
  })
})

describe('les mêmes devis que le Pipeline et Statistiques', () => {
  const STATUTS = ['brouillon', 'draft', 'envoye', 'sent', 'accepte', 'accepted', 'signe', 'signed', 'refuse', 'rejected', 'expire', 'expired']
  const maintenant = new Date('2026-06-20T12:00:00')
  const liste = [
    ...STATUTS.map((status, i) => devis({ id: `d${i}`, status, docNumber: `DEV-${i}`, savedAt: '2026-06-01', docDate: `2026-06-0${(i % 9) + 1}`, lines: [{ totalHT: 10.01 * (i + 1) }] })),
    devis({ id: 'p1', status: 'envoye', docNumber: 'BR-7', savedAt: '2026-06-01' }), devis({ id: 'p2', status: 'sent', docNumber: 'DEV-90', docDate: '', savedAt: '2026-06-01' }),
  ]

  it('en attente : mêmes numéros et même âge que « Devis envoyé » du Pipeline', () => {
    const lus = documentsLisibles(liste)
    const envoyes = affairesDe(cartesDuPipeline(lus, false), lus, maintenant).filter(({ etape }) => etape === 'sent')
    const attendus = suivreDevis(liste, maintenant).filter(({ etat }) => etat === 'envoye')
    const parNumero = (a: readonly unknown[], b: readonly unknown[]) => String(a[0]).localeCompare(String(b[0]))
    expect(attendus.map(({ doc, attente }) => [`sent-${doc.docNumber}`, attente]).sort(parNumero)).toEqual(envoyes.map(({ cle, attente }) => [cle, attente]).sort(parNumero))
    expect(attendus).toHaveLength(3)
  })

  it('taux : les devis gagnés sont ceux que Statistiques compte signés, les émis tous sauf les brouillons', () => {
    const suivis = suivreDevis(liste, maintenant)
    const [bilan] = chiffresDesDevis(liste as unknown as Parameters<typeof chiffresDesDevis>[0], [maintenant]).parMois
    expect([bilan.signes, bilan.emis]).toEqual([suivis.filter(estGagne).length, suivis.filter(({ etat }) => etat !== 'brouillon').length])
    expect([bilan.signes, bilan.emis]).toEqual([4, 11])
  })
})
