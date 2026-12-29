// tests/lib/date-facture.test.ts — date d'une facture BTP (lib/documents/date-facture.ts) : celle de l'émission.
import { describe, expect, it } from 'vitest'
import { dateDuDocument, factureEmise } from '@/lib/documents/date-facture'

const FACTURE = { docType: 'facture', docNumber: 'FACT-2026-090', docDate: '2026-10-05', status: 'envoye', sentAt: '2026-10-05T09:00:00.000Z' }
const LE_JOUR = '2026-12-26'

describe('date d’une facture', () => {
  it.each([
    ['émise', FACTURE, '2026-10-05'],
    ['émise, moment de l’envoi perdu', { ...FACTURE, sentAt: undefined }, '2026-10-05'],
    ['payée, moment de l’envoi perdu', { ...FACTURE, sentAt: undefined, status: 'payee' }, '2026-10-05'],
    ['à émettre', { ...FACTURE, docNumber: '', status: 'brouillon', sentAt: undefined }, LE_JOUR],
    ['à émettre, numéro provisoire', { ...FACTURE, docNumber: 'BR-2026-001', sentAt: undefined }, LE_JOUR],
    ['envoyée sans numéro ni moment d’envoi', { ...FACTURE, docNumber: ' ', sentAt: undefined }, LE_JOUR],
    ['devis envoyé basculé en facture, à émettre', { ...FACTURE, docNumber: 'DEV-2026-012', sentAt: undefined }, LE_JOUR],
    ['devis portugais basculé en facture, à émettre', { ...FACTURE, docNumber: 'ORC-2026-012', sentAt: undefined }, LE_JOUR],
    ['émise, sans date enregistrée', { ...FACTURE, docDate: undefined }, LE_JOUR],
    ['devis en brouillon : sa date reste', { ...FACTURE, docType: 'devis', status: 'brouillon', sentAt: undefined }, '2026-10-05'],
  ])('%s', (_cas, doc, attendue) => {
    expect(dateDuDocument(doc, LE_JOUR)).toBe(attendue)
  })

  it('une facture en brouillon n’est pas émise, même numérotée', () => {
    expect(factureEmise({ ...FACTURE, status: 'brouillon', sentAt: undefined })).toBe(false)
  })
})
