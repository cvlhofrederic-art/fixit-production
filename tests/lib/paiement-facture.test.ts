// tests/lib/paiement-facture.test.ts — jour de paiement et acomptes d'une facture (fenêtre « Payée » des factures BTP,
// demande de Frédéric du 01/12/2026). Données fictives.
//
// Ce que chaque cas protège :
//   - le jour par défaut est celui du poste, pas celui de l'UTC (entre minuit et deux heures, l'UTC donne la veille) ;
//   - un jour de paiement impossible (format, 31 février, futur, an 1900) est refusé ;
//   - les acomptes proposés sont ceux de la facture, qu'ils aient été émis sur elle (« → Acompte ») ou sur le devis dont
//     elle vient ; ni brouillon, ni annulé, ni l'acompte d'une autre facture.

import { describe, it, expect } from 'vitest'
import {
  dateDePaiementValide, dateDuJourLocale, dernierJourAccepteServeur, formaterDatePaiement, horodatagePaiement,
} from '@/lib/documents/date-paiement'
import { acomptesDeLaFacture, appliquerPaiement, datePaiementDe, estPayee, jourDuSoldeParLesAcomptes } from '@/lib/documents/paiement-facture'

describe('jour de paiement', () => {
  it('jour du poste, au format AAAA-MM-JJ', () => {
    // 1er décembre 2026 à 00 h 30, heure du poste : c'est bien le 1er, même si l'UTC est encore la veille.
    expect(dateDuJourLocale(new Date(2026, 11, 1, 0, 30))).toBe('2026-12-01')
    expect(dateDuJourLocale(new Date(2026, 0, 9, 23, 59))).toBe('2026-01-09')
  })

  it('serveur : accepte le lendemain UTC (il est déjà demain à Paris à 23 h UTC l’été)', () => {
    expect(dernierJourAccepteServeur(new Date(Date.UTC(2026, 11, 31, 23, 0)))).toBe('2027-01-01')
    expect(dernierJourAccepteServeur(new Date(Date.UTC(2026, 10, 30, 8, 0)))).toBe('2026-12-01')
  })

  it('jours refusés : format, jour inexistant, futur, avant l’an 2000, autre type', () => {
    const borne = '2026-12-01'
    expect(dateDePaiementValide('2026-12-01', borne)).toBe(true)
    expect(dateDePaiementValide('2026-11-28', borne)).toBe(true)
    expect(dateDePaiementValide('2026-12-02', borne)).toBe(false)
    expect(dateDePaiementValide('2026-02-30', borne)).toBe(false)
    expect(dateDePaiementValide('2026-13-01', borne)).toBe(false)
    expect(dateDePaiementValide('28/11/2026', borne)).toBe(false)
    expect(dateDePaiementValide('2026-11-28T10:00:00Z', borne)).toBe(false)
    expect(dateDePaiementValide('1999-12-31', borne)).toBe(false)
    expect(dateDePaiementValide('', borne)).toBe(false)
    expect(dateDePaiementValide(undefined, borne)).toBe(false)
    expect(dateDePaiementValide(20261128, borne)).toBe(false)
  })

  it('colonne paid_at à midi UTC, affichage JJ/MM/AAAA', () => {
    expect(horodatagePaiement('2026-11-28')).toBe('2026-11-28T12:00:00.000Z')
    expect(formaterDatePaiement('2026-11-28')).toBe('28/11/2026')
    expect(formaterDatePaiement('n’importe quoi')).toBe('n’importe quoi')
  })
})

describe('document payé', () => {
  it('statut du navigateur ou de la base, jour lu seulement s’il est valide', () => {
    expect(estPayee({ status: 'paid' })).toBe(true)
    expect(estPayee({ status: 'payee' })).toBe(true)
    expect(estPayee({ status: 'pending' })).toBe(false)
    expect(datePaiementDe({ status: 'paid', paidAt: '2026-11-20' })).toBe('2026-11-20')
    expect(datePaiementDe({ status: 'paid' })).toBeNull()
    expect(datePaiementDe({ status: 'paid', paidAt: '20/11/2026' })).toBeNull()
  })

  it('appliquerPaiement : statut de la base et jour, le reste du document intact', () => {
    const doc = { id: 'x', docNumber: 'AD-2026-002', status: 'pending', lines: [{ totalHT: 100 }] }
    expect(appliquerPaiement(doc, '2026-11-28')).toEqual({ ...doc, status: 'paid', paidAt: '2026-11-28' })
    expect(doc.status).toBe('pending')
  })
})

describe('acomptesDeLaFacture', () => {
  const FACTURE = { id: 'f1', docType: 'facture', docNumber: 'FT-2026-010', status: 'pending', sourceDevisNumber: 'ORC-2026-005' }
  const acompte = (docNumber: string, champs: Record<string, unknown>) =>
    ({ id: `id-${docNumber}`, docType: 'facture', factureSubType: 'acompte', docNumber, status: 'pending', ...champs })

  const SUR_LA_FACTURE = acompte('AD-2026-011', { parentInvoiceNumber: 'FT-2026-010', acompteOrdre: 1 })
  const SUR_LE_DEVIS = acompte('AD-2026-012', { parentInvoiceNumber: 'ORC-2026-005', acompteOrdre: 2, status: 'paid', paidAt: '2026-11-20' })
  const LIE_PAR_LE_FORMULAIRE = acompte('AD-2026-014', { sourceDevisNumber: 'ORC-2026-005' })
  const ANNULE = acompte('AD-2026-013', { parentInvoiceNumber: 'FT-2026-010', status: 'cancelled' })
  const REMBOURSE = acompte('AD-2026-016', { parentInvoiceNumber: 'FT-2026-010', status: 'refunded' })
  const BROUILLON = acompte('', { parentInvoiceNumber: 'FT-2026-010', status: 'brouillon' })
  const AUTRE_FACTURE = acompte('AD-2026-099', { parentInvoiceNumber: 'FT-2026-001' })
  const TOUTES = [FACTURE, AUTRE_FACTURE, ANNULE, REMBOURSE, SUR_LE_DEVIS, BROUILLON, LIE_PAR_LE_FORMULAIRE, SUR_LA_FACTURE]

  it('émis sur la facture ou sur son devis, triés par numéro ; ni annulé, ni remboursé, ni brouillon, ni ceux d’une autre facture', () => {
    expect(acomptesDeLaFacture(FACTURE, TOUTES).map(a => a.docNumber)).toEqual(['AD-2026-011', 'AD-2026-012', 'AD-2026-014'])
  })

  it('un acompte rattaché par les deux liens n’apparaît qu’une fois', () => {
    const lesDeux = acompte('AD-2026-015', { parentInvoiceNumber: 'FT-2026-010', sourceDevisNumber: 'ORC-2026-005' })
    expect(acomptesDeLaFacture(FACTURE, [FACTURE, lesDeux]).map(a => a.docNumber)).toEqual(['AD-2026-015'])
  })

  it('facture sans devis d’origine : seulement ses propres acomptes', () => {
    const { sourceDevisNumber: _sansDevis, ...seule } = FACTURE
    expect(acomptesDeLaFacture(seule, TOUTES).map(a => a.docNumber)).toEqual(['AD-2026-011'])
  })

  it('lien par identifiant de devis (sourceDevisId)', () => {
    const facture = { id: 'f2', docType: 'facture', docNumber: 'FT-2026-020', status: 'pending', sourceDevisId: 'devis-uuid' }
    const parId = acompte('AD-2026-021', { sourceDevisId: 'devis-uuid' })
    expect(acomptesDeLaFacture(facture, [facture, parId]).map(a => a.docNumber)).toEqual(['AD-2026-021'])
  })

  it('solde par les acomptes : 100 % émis sur la facture et tous payés → jour du dernier acompte', () => {
    const A1 = acompte('AD-2026-021', { parentInvoiceNumber: 'FT-2026-010', acomptePourcentage: 30, status: 'paid', paidAt: '2026-11-10' })
    const A2 = acompte('AD-2026-022', { parentInvoiceNumber: 'FT-2026-010', acomptePourcentage: 70 })
    const cle2 = `${A2.id}|${A2.docNumber}`
    // A2 pas encore payé : pas de solde.
    expect(jourDuSoldeParLesAcomptes(FACTURE, [A1, A2], { [`${A1.id}|${A1.docNumber}`]: '2026-11-10' })).toBeNull()
    // A2 coché à l'instant (jour saisi) : solde au plus tard des deux jours.
    expect(jourDuSoldeParLesAcomptes(FACTURE, [A1, A2], { [cle2]: '2026-11-28' })).toBe('2026-11-28')
    expect(jourDuSoldeParLesAcomptes(FACTURE, [A1, A2], { [cle2]: '2026-11-05' })).toBe('2026-11-10')
  })

  it('pas de solde : moins de 100 %, acomptes du devis, facture déjà payée, acompte payé sans jour connu', () => {
    const A1 = acompte('AD-2026-021', { parentInvoiceNumber: 'FT-2026-010', acomptePourcentage: 30, status: 'paid', paidAt: '2026-11-10' })
    const A2 = acompte('AD-2026-022', { parentInvoiceNumber: 'FT-2026-010', acomptePourcentage: 60, status: 'paid', paidAt: '2026-11-12' })
    expect(jourDuSoldeParLesAcomptes(FACTURE, [A1, A2], {})).toBeNull()
    // Émis sur le devis : ils se déduisent d'une facture de solde, qui se paie à part.
    const D1 = acompte('AD-2026-031', { parentInvoiceNumber: 'ORC-2026-005', acomptePourcentage: 100, status: 'paid', paidAt: '2026-11-10' })
    expect(jourDuSoldeParLesAcomptes(FACTURE, [D1], {})).toBeNull()
    const T1 = { ...A1, acomptePourcentage: 100 }
    expect(jourDuSoldeParLesAcomptes({ ...FACTURE, status: 'paid' }, [T1], {})).toBeNull()
    expect(jourDuSoldeParLesAcomptes(FACTURE, [{ ...T1, paidAt: undefined }], {})).toBeNull()
    expect(jourDuSoldeParLesAcomptes(FACTURE, [T1], {})).toBe('2026-11-10')
  })

  it('un acompte ou un avoir n’a pas d’acomptes', () => {
    expect(acomptesDeLaFacture(SUR_LA_FACTURE, TOUTES)).toEqual([])
    expect(acomptesDeLaFacture({ ...FACTURE, factureSubType: 'avoir' }, TOUTES)).toEqual([])
  })
})
