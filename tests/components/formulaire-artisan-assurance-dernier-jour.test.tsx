/**
 * Fin de validité de l'assurance et PDF de l'artisan (components/DevisFactureForm.tsx, 25/12/2026) : une assurance vaut
 * toute sa dernière journée. Sa date de fin (colonne DATE, « AAAA-MM-JJ ») était lue comme minuit UTC, et le PDF refusé
 * dès ce jour-là. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { dansLeFuseau } from '../helpers/fuseau'
import { entreesPdfV2, formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => {
  const navigateur = (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur()
  // Fiche relue au moment du PDF : assurance valable jusqu'au 25 décembre compris.
  Object.assign(navigateur.supabase.from(), { single: async () => ({ data: { insurance_expiry: '2026-12-25' }, error: null }) })
  return navigateur
})
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/pdf/devis-generator-v2', async () => (await import('../helpers/mocks-formulaires-devis')).generateurPdfV2Espion())

import DevisFactureForm from '@/components/DevisFactureForm'

const FICHE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Entreprise Exemple', email: 'contact@exemple.test', phone: '', bio: '' }
const DEVIS = {
  id: '6f1c2a34-0000-4000-8000-00000000d042', docType: 'devis', docNumber: 'DEV-2026-042', docTitle: 'Salle de bain', docDate: '2026-12-10',
  status: 'envoye', clientName: 'M. Test', insuranceName: 'Assureur Exemple', insuranceNumber: 'POLICE-1', acomptesEnabled: false, acomptes: [],
  lines: [{ id: 1, description: 'Pose', qty: 1, unit: 'f', priceHT: 1000, tvaRate: 10, totalHT: 1000 }], materialLines: [], fraisAnnexes: [],
}

function telechargerLe(instant: string) {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(instant) })
  render(<DevisFactureForm artisan={FICHE as never} services={[]} bookings={[]} onBack={vi.fn()} initialData={DEVIS as never} />)
  fireEvent.click(screen.getByText('devis.downloadPdf'))
}

formulaireIsoleParTest()
beforeEach(() => {
  entreesPdfV2.length = 0
  vi.stubGlobal('alert', vi.fn())
})
afterEach(() => { vi.useRealTimers() })

describe('artisan : PDF d’un devis, assurance valable jusqu’au 25 décembre, en France', () => {
  dansLeFuseau('Europe/Paris')

  it.each([
    ['à midi', '2026-12-25T11:00:00Z'],
    ['à 23 h 30', '2026-12-25T22:30:00Z'],
  ])('le dernier jour, %s : le PDF est produit', async (_heure, instant) => {
    telechargerLe(instant)
    await waitFor(() => expect(entreesPdfV2.length + vi.mocked(alert).mock.calls.length).toBe(1))
    expect(alert).not.toHaveBeenCalled()
  })

  it('le lendemain, dès 0 h 30 : le PDF est refusé', async () => {
    telechargerLe('2026-12-25T23:30:00Z')
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining('a expiré le 25/12/2026')))
    expect(entreesPdfV2).toEqual([])
  })
})
