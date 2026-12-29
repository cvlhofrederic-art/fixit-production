/**
 * Dates imprimées sur les devis et factures, à l'ouest de Greenwich (23/12/2026). `new Date('2026-12-31')` vaut minuit UTC :
 * relue à l'heure de la Martinique, ou des Açores l'hiver, une facture du 31 décembre s'imprimait « 30/12/2026 ». Vrais
 * générateurs de l'artisan (V2) et de la société BTP (V3) ; à Paris, rien ne change. Données fictives.
 */
import { describe, expect, it, vi } from 'vitest'
import { dansLeFuseau } from './helpers/fuseau'
import { entreePdfV3, textesPdfV3, traductionFr } from './helpers/entree-pdf-v3'

vi.mock('@/lib/supabase', async () => (await import('./helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/rib-profil', () => ({ chargerRibProfil: vi.fn(async () => null) }))
vi.mock('@/lib/pdf/pdfa3-wrap', () => ({ wrapAsPdfA3: vi.fn(async (octets: ArrayBuffer) => new Uint8Array(octets)) }))

import { produireFichierDocument } from '@/lib/pdf/download-saved-devis'
import { computeEcheanceDate, dateIsoLocale, formatPaymentDueDate } from '@/lib/pdf/payment-due'
import type { PdfV3Input } from '@/lib/pdf/devis-pdf-v3'

const FACTURE = {
  id: 'fac-1', docType: 'facture' as const, docNumber: 'FACT-2026-090', docTitle: 'Salle de bain', status: 'envoye', docDate: '2026-12-31',
  sentAt: '2026-12-31T15:00:00.000Z', prestationDate: '2026-12-15', paymentCondition: '30 jours', clientName: 'M. Test', tvaEnabled: true,
  insuranceName: 'Assureur Exemple', insuranceNumber: 'RC-1', insuranceCoverage: 'France', insuranceType: 'rc_pro' as const,
  lines: [{ id: 1, description: 'Pose', qty: 1, unit: 'f', priceHT: 1000, tvaRate: 10, totalHT: 1000 }],
}

describe.each(['America/Martinique', 'Atlantic/Azores', 'Europe/Paris'])('dates imprimées à l’heure de %s', (fuseau) => {
  dansLeFuseau(fuseau)

  it.each([['artisan', false], ['société BTP', true]] as const)('%s, facture du 31 décembre : émission, prestation, échéance', async (_qui, useBtpDesign) => {
    const { octets } = await produireFichierDocument(FACTURE as never, { locale: 'fr', t: traductionFr, artisan: { id: 'art-1', company_name: 'Entreprise Exemple' }, useBtpDesign })
    const pdf = Buffer.from(octets).toString('latin1')
    for (const date of ['31/12/2026', '15/12/2026', '30/01/2027']) expect(pdf).toContain(`(${date})`)
  })

  it('société BTP, devis : émission et début des travaux', async () => {
    const textes = await textesPdfV3(entreePdfV3({ docDate: '2026-12-31', prestationDate: '2027-01-11' }))
    expect(textes).toEqual(expect.arrayContaining(['31/12/2026', '11/01/2027']))
  })

  it('société BTP, facture : devis d’origine et rapport joint', async () => {
    const attachedRapport = { rapportNumber: 'RAP-1', interventionDate: '2026-12-14' } as unknown as PdfV3Input['attachedRapport']
    const textes = (await textesPdfV3(entreePdfV3({ docType: 'facture', docDate: '2026-12-31', prestationDate: '2026-12-15', sourceDevisRef: 'DEV-2026-030', attachedRapport }))).join(' ')
    expect(textes).toContain('en date du 15/12/2026')
    expect(textes).toContain('14/12/2026')
  })

  it('échéance saisie, calculée, ou comptant', () => {
    expect(['2027-01-30', '30 jours', 'Comptant à réception'].map((condition) => formatPaymentDueDate(condition, '2026-12-31', 'fr-FR'))).toEqual(['30/01/2027', '30/01/2027', '31/12/2026'])
    expect(dateIsoLocale(computeEcheanceDate(new Date(2026, 11, 31), '2027-01-30'))).toBe('2027-01-30')
  })
})
