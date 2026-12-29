// Vrai formulaire artisan (components/DevisFactureForm.tsx) sur /pt (04/12/2026, « Fait au mieux méthode pro ») :
//   - un orçamento nouveau porte la marque « rendu complet » (lib/version-rendu.ts), comme en français ; avant, le
//     formulaire portugais ne la posait jamais : le PDF imprimait l'IVA des matériaux sans leur montant dans le
//     sous-total, et les acomptes sur le HT sous un total c/ IVA ;
//   - un document portugais d'avant reste sans marque (PDF d'origine) ;
//   - « Télécharger » : PDF portugais, matériaux imprimés, acomptes sur le total c/ IVA avec leur pourcentage ;
//   - envoi par e-mail : langue « pt » et montant écrit en portugais (« 1.476,00 € c/ IVA »).
// Données fictives.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react'
import type { ArtisanBasic } from '@/lib/devis-types'
import { entreesPdfV2 } from '../helpers/mocks-formulaires-devis'

vi.mock('@/lib/i18n/context', async () => {
  const { traductions } = await import('../helpers/mocks-formulaires-devis')
  // Traducteur de la langue du document : les vrais dictionnaires (« c/ IVA »).
  const reel = await vi.importActual<typeof import('@/lib/i18n/context')>('@/lib/i18n/context')
  return { ...traductions('pt'), traducteurPour: reel.traducteurPour }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
// Générateur simulé qui rend aussi le PDF en base64 (« datauristring »), lu par l'envoi par e-mail.
vi.mock('@/lib/pdf/devis-generator-v2', async () => {
  const { entreesPdfV2: entrees } = await import('../helpers/mocks-formulaires-devis')
  return {
    generateDevisPdfV2: vi.fn(async (entree: Record<string, unknown>) => {
      entrees.push(entree)
      return {
        output: (format?: string) => (format === 'datauristring'
          ? 'data:application/pdf;base64,JVBERi0xLjQK'
          : new TextEncoder().encode('%PDF-v2').buffer),
        save: () => undefined,
      }
    }),
  }
})
vi.mock('@/lib/pdf/pdfa3-wrap', async () => (await import('../helpers/mocks-formulaires-devis')).habillagePdfA3Neutre())

import DevisFactureForm from '@/components/DevisFactureForm'

const ARTISAN = { id: 'art-artisan-pt', company_name: 'Canalizações Exemplo', email: 'geral@exemplo.test' } as unknown as ArtisanBasic
const CLE_BROUILLONS = `fixit_drafts_${ARTISAN.id}`

const LINHA = { id: 1, description: 'Reparação de canalização', qty: 1, unit: 'u', priceHT: 1000, tvaRate: 23, totalHT: 1000 }
const MATERIAL = { id: 2, description: 'Tubo multicamada', qty: 1, unit: 'u', priceHT: 200, tvaRate: 23, totalHT: 200 }

// Orçamento nouveau sur /pt : 1 200 € s/ IVA + 276 € d'IVA = 1 476 € c/ IVA.
const NOVO = {
  docType: 'devis', docTitle: 'Canalização', clientName: 'Cliente Exemplo', clientEmail: 'cliente@exemplo.test', tvaEnabled: true,
  insuranceName: 'Seguradora Exemplo', insuranceNumber: 'AP-1', lines: [LINHA], materialLines: [MATERIAL], fraisAnnexes: [],
  // Contrôle de conformité complet : « Validar e enviar » ouvre la fenêtre d'envoi.
  companyStatus: 'eni', companySiret: '123456789', companyRCS: 'CRC Porto 1', tvaNumber: 'PT123456789',
  acomptesEnabled: true, acomptes: [
    { id: 'a1', ordre: 1, label: 'Adiantamento 1', pourcentage: 30, declencheur: 'Na assinatura' },
    { id: 'a2', ordre: 2, label: 'Adiantamento 2', pourcentage: 70, declencheur: 'Na entrega' },
  ],
}
// Orçamento enregistré sur /pt avant le 04/12/2026 (sans marque).
const ANTIGO = {
  ...NOVO, id: '6f1c2a34-0000-4000-8000-00000000c0p1', docNumber: '', status: 'brouillon', savedAt: '2026-11-20T10:00:00.000Z',
}

const brouillons = () => JSON.parse(localStorage.getItem(CLE_BROUILLONS) || '[]') as Array<Record<string, unknown>>
const monter = (initialData: unknown) => render(
  <DevisFactureForm artisan={ARTISAN} services={[]} bookings={[]} onBack={vi.fn()} initialData={initialData as never} />,
)
const enregistre = async () => {
  await waitFor(() => expect(brouillons()).toHaveLength(1), { timeout: 5000 })
  return brouillons()[0]
}

let appels: Array<{ url: string; corps: unknown }> = []
beforeEach(() => {
  localStorage.clear()
  entreesPdfV2.length = 0
  appels = []
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    appels.push({ url: String(url), corps: init?.body ? JSON.parse(String(init.body)) : undefined })
    return new Response(JSON.stringify({ number: 'ORC-2026-001', success: true }), { status: 200 })
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('formulaire artisan sur /pt — marque « rendu complet »', () => {
  it('orçamento nouveau : marque posée', async () => {
    monter(NOVO)
    expect((await enregistre()).versionRendu).toBe(2)
  })

  it('orçamento d\'avant rouvert : aucune marque (PDF d\'origine)', async () => {
    monter(ANTIGO)
    expect('versionRendu' in (await enregistre())).toBe(false)
  })
})

// L'étiquette technique « [scope:mo] » de la prestation, masquée à l'écran, partait sur le PDF remis au client (22/12/2026).
it('« Importer une intervention » sur /pt : total sans IVA, à 23 %, sans les étiquettes du catalogue', async () => {
  const pintura = { id: 's1', name: 'Pintura', description: 'Duas demãos [unit:m2|min:25|max:25] [scope:mo]', price_ht: 25, price_ttc: 25 }
  const pedido = { id: 'b1', status: 'confirmed', service_id: 's1', client_id: 'client-1', services: { name: 'Pintura' }, price_ht: 1230, price_ttc: 1230 }
  render(<DevisFactureForm artisan={ARTISAN} services={[pintura as never]} bookings={[pedido]} onBack={vi.fn()} initialData={{ ...NOVO, lines: [] } as never} />)
  fireEvent.change(screen.getByDisplayValue('devis.quickImportPlaceholder'), { target: { value: 'b1' } })
  await screen.findAllByDisplayValue('Pintura')
  expect((await enregistre()).lines).toMatchObject([{ description: 'Pintura\nDuas demãos', unit: 'f', priceHT: 1000, tvaRate: 23, totalHT: 1000 }])
})

describe('formulaire artisan sur /pt — PDF et envoi par e-mail', () => {
  it('« Télécharger » : PDF portugais, matériaux imprimés, acomptes sur le total c/ IVA ; e-mail en portugais', async () => {
    monter(NOVO)
    await enregistre()
    fireEvent.click(screen.getByText('devis.downloadPdf'))
    await waitFor(() => expect(entreesPdfV2).toHaveLength(1), { timeout: 5000 })
    const [pdf] = entreesPdfV2
    expect(pdf.locale).toBe('pt')
    expect(pdf.versionRendu).toBe(2)
    expect((pdf.lignes as Array<{ designation: string }>).map((l) => l.designation))
      .toEqual(['Reparação de canalização', 'Tubo multicamada'])
    expect(pdf.tvaBreakdown).toEqual([{ rate: 23, base: 1200, amount: 276 }])
    expect(pdf.acomptes).toEqual([
      { label: 'Adiantamento 1', montant: 442.8, pourcentage: 30, declencheur: 'Na assinatura', statut: 'en attente' },
      { label: 'Adiantamento 2', montant: 1033.2, pourcentage: 70, declencheur: 'Na entrega', statut: 'en attente' },
    ])

    // « Valider et envoyer » : fenêtre d'envoi, puis envoi par e-mail (le client a une adresse).
    fireEvent.click(screen.getByText('devis.validateAndSend'))
    fireEvent.click(await screen.findByText('Envoyer par email (PDF joint)', {}, { timeout: 5000 }))
    await waitFor(() => expect(appels.some((a) => a.url === '/api/devis/send-email')).toBe(true), { timeout: 5000 })
    const envoi = appels.find((a) => a.url === '/api/devis/send-email')?.corps as Record<string, unknown>
    expect(envoi.langue).toBe('pt')
    expect(envoi.totalStr).toBe('1.476,00 € c/ IVA')
    expect(envoi.to).toBe('cliente@exemplo.test')
  })
})
