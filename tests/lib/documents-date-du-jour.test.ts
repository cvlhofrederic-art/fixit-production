/**
 * Date d'émission des documents préparés hors du formulaire (23/12/2026) : le jour du poste, pas le jour UTC.
 *
 * En France, entre minuit et 1 h (2 h l'été), `toISOString` donne la veille : la facture d'acompte de l'artisan, le PDF
 * d'une facture en brouillon téléchargé depuis la liste et un fichier Factur-X sans date partaient datés de la veille.
 * Le 1er janvier, le numéro (année du poste) et la date d'émission ne tombaient plus dans la même année. La société BTP
 * datait déjà ses acomptes du jour du poste (lib/acompte-par-taux.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dansLeFuseau } from '../helpers/fuseau'
import { entreesPdfV2 } from '../helpers/mocks-formulaires-devis'

const pdfBtp = vi.hoisted(() => ({ entrees: [] as Array<Record<string, unknown>> }))

vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/rib-profil', () => ({ chargerRibProfil: vi.fn(async () => null) }))
vi.mock('@/lib/pdf/devis-generator-v2', async () => (await import('../helpers/mocks-formulaires-devis')).generateurPdfV2Espion())
vi.mock('@/lib/pdf/pdfa3-wrap', async () => (await import('../helpers/mocks-formulaires-devis')).habillagePdfA3Neutre())
vi.mock('@/lib/pdf/devis-pdf-v3', () => ({
  generateDevisPdfV3: vi.fn(async (entree: Record<string, unknown>) => {
    pdfBtp.entrees.push(entree)
    return { filename: 'x.pdf', fichier: new Uint8Array(0), pdfArrayBuffer: new ArrayBuffer(0) }
  }),
}))

import { buildAcomptePrefill } from '@/lib/acompte-prefill'
import { cleDate } from '@/lib/agenda/dates'
import { generateFacturXML } from '@/lib/facturx-mapper'
import { produireFichierDocument } from '@/lib/pdf/download-saved-devis'

const LIGNES = [{ id: 1, description: 'Pose', qty: 1, unit: 'f', priceHT: 1000, tvaRate: 10, totalHT: 1000 }]
const DEVIS = { id: 'dev-1', docNumber: 'DEV-2026-004', docType: 'devis', docDate: '2026-12-10', docTitle: 'Salle de bain', lines: LIGNES }
const FACTURE = {
  id: 'fac-1', docType: 'facture' as const, docNumber: '', docTitle: 'Salle de bain', docDate: '2026-12-10', status: 'brouillon',
  clientName: 'M. Test', tvaEnabled: true, paymentCondition: '30 jours', lines: LIGNES,
}

/** Date d'émission imprimée sur le PDF téléchargé depuis la liste, artisan (V2) ou société BTP (V3). */
async function dateImprimee(document: Record<string, unknown>, societeBtp: boolean): Promise<unknown> {
  await produireFichierDocument(document as never, {
    locale: 'fr', t: (cle: string) => cle, artisan: { id: 'art-1', company_name: 'Entreprise Exemple' }, useBtpDesign: societeBtp,
  })
  if (societeBtp) return pdfBtp.entrees.at(-1)?.docDate
  return cleDate((entreesPdfV2.at(-1)?.devis as { date_emission: Date }).date_emission)
}

beforeEach(() => {
  entreesPdfV2.length = 0
  pdfBtp.entrees.length = 0
})
afterEach(() => { vi.useRealTimers() })

describe('documents datés du jour du poste, en France juste après minuit', () => {
  dansLeFuseau('Europe/Paris')

  for (const [quand, instant, jour] of [
    ['1er janvier, 0 h 30', '2026-12-31T23:30:00Z', '2027-01-01'],
    ['15 juillet, 1 h 30 (heure d’été)', '2027-07-14T23:30:00Z', '2027-07-15'],
  ] as const) {
    describe(quand, () => {
      beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(instant) }) })

      it('facture d’acompte préparée depuis un devis', () => {
        expect(buildAcomptePrefill(DEVIS, { percentage: 30, ordre: 1, total: 3, declencheur: 'À la signature' }).docDate).toBe(jour)
      })

      for (const [qui, societeBtp] of [['artisan', false], ['société BTP', true]] as const) {
        it(`PDF d’une facture en brouillon téléchargé depuis la liste (${qui})`, async () => {
          expect(await dateImprimee(FACTURE, societeBtp)).toBe(jour)
        })

        it(`PDF d’une facture émise : sa date reste celle de l’émission (${qui})`, async () => {
          const emise = { ...FACTURE, docNumber: 'FACT-2026-090', status: 'envoye', sentAt: '2026-12-10T09:00:00.000Z' }
          expect(await dateImprimee(emise, societeBtp)).toBe('2026-12-10')
        })
      }

      // Une facture émise puis réenregistrée avant le 26/12/2026 a perdu le moment de son envoi (sentAt).
      it('PDF d’une facture émise dont l’envoi a été effacé par un réenregistrement (société BTP) : sa date reste', async () => {
        expect(await dateImprimee({ ...FACTURE, docNumber: 'FACT-2026-090', status: 'envoye' }, true)).toBe('2026-12-10')
      })

      it('Factur-X d’un document sans date exploitable', () => {
        const xml = generateFacturXML({
          docType: 'facture', docNumber: 'FACT-2027-001', docDate: '', companyName: 'Entreprise Exemple', companySiret: '', companyAddress: '', companyEmail: '',
          tvaEnabled: true, clientName: 'M. Test', clientAddress: '', lines: LIGNES,
        } as unknown as Parameters<typeof generateFacturXML>[0])
        expect(xml).toContain(`<udt:DateTimeString format="102">${jour.replaceAll('-', '')}</udt:DateTimeString>`)
      })
    })
  }
})
