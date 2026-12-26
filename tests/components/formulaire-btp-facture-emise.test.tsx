// Facture BTP déjà émise puis réenregistrée (components/DevisFactureFormBTP.tsx). Jusqu'au 26/12/2026, « Enregistrer
// brouillon » effaçait le moment de son émission : à l'ouverture suivante, puis sur chaque PDF téléchargé depuis la liste,
// elle prenait la date du jour. « Valider et enregistrer » la datait du jour et rendait « envoyée » une facture payée.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ArtisanBasic } from '@/lib/devis-types'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))

import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'

const SOCIETE = { id: 'btp-emise', company_name: 'BATIR EXEMPLE SAS', email: 'contact@batir.test', language: 'fr' } as unknown as ArtisanBasic
const CLE = `fixit_documents_${SOCIETE.id}`
const FACTURE = {
  id: '6f1c2a34-0000-4000-8000-00000000e001', docType: 'facture', docNumber: 'FACT-2026-090', docTitle: 'Salle de bain',
  docDate: '2026-10-05', status: 'envoye', sentAt: '2026-10-05T09:00:00.000Z', clientName: 'Client Exemple',
  lines: [{ id: 1, description: 'Pose', qty: 1, unit: 'f', priceHT: 1000, tvaRate: 10, totalHT: 1000 }], materialLines: [], fraisLines: [],
}
type Facture = Partial<typeof FACTURE>

const ouvrir = (facture: Facture) => {
  localStorage.setItem(CLE, JSON.stringify([facture]))
  render(<DevisFactureFormBTP artisan={SOCIETE} services={[]} bookings={[]} onBack={vi.fn()} initialData={facture as never} />)
}
const enregistree = () => (JSON.parse(localStorage.getItem(CLE) || '[]') as Facture[]).find((d) => d.id === FACTURE.id)
/** La première date du formulaire est celle de l'émission. */
const dateAffichee = () => document.querySelector<HTMLInputElement>('input[type="date"]')?.value

formulaireIsoleParTest()

describe('facture émise, puis réenregistrée', () => {
  it('« Enregistrer brouillon » : émission, date et statut gardés, à l’ouverture suivante aussi', () => {
    ouvrir(FACTURE)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer brouillon' }))
    const apres = enregistree()
    expect(apres).toMatchObject({ sentAt: FACTURE.sentAt, docDate: '2026-10-05', status: 'envoye', docNumber: 'FACT-2026-090' })

    cleanup()
    ouvrir(apres as Facture)
    expect(dateAffichee()).toBe('2026-10-05')
  })

  it.each(['envoye', 'payee'])('« Valider et enregistrer », facture « %s » : ni nouvelle émission, ni retour au statut « envoyée »', async (status) => {
    ouvrir({ ...FACTURE, status })
    fireEvent.click(screen.getByRole('button', { name: 'Valider et enregistrer' }))
    await waitFor(() => expect(enregistree()).toHaveProperty('savedAt'))
    expect(enregistree()).toMatchObject({ sentAt: FACTURE.sentAt, docDate: '2026-10-05', status, docNumber: 'FACT-2026-090' })
  })

  it('facture dont l’émission a déjà été effacée : sa date reste', () => {
    ouvrir({ ...FACTURE, sentAt: undefined })
    expect(dateAffichee()).toBe('2026-10-05')
  })
})

describe('facture à émettre et devis : inchangés', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T10:00:00Z') }) })

  it('facture en brouillon numérotée : datée du jour, émise au moment de la validation', async () => {
    ouvrir({ ...FACTURE, status: 'brouillon', sentAt: undefined })
    expect(dateAffichee()).toBe('2026-12-26')
    fireEvent.click(screen.getByRole('button', { name: 'Valider et enregistrer' }))
    await waitFor(() => expect(enregistree()).toMatchObject({ status: 'envoye' }))
    expect(enregistree()).toMatchObject({ docDate: '2026-12-26', sentAt: '2026-12-26T10:00:00.000Z' })
    vi.useRealTimers()
  })

  it('devis envoyé, validé une nouvelle fois : nouvel envoi, comme avant', async () => {
    ouvrir({ ...FACTURE, docType: 'devis', docNumber: 'DEV-2026-012' })
    fireEvent.click(screen.getByRole('button', { name: 'Valider et enregistrer' }))
    await waitFor(() => expect(enregistree()).toMatchObject({ sentAt: '2026-12-26T10:00:00.000Z' }))
    expect(enregistree()).toMatchObject({ docDate: '2026-10-05', status: 'envoye' })
    vi.useRealTimers()
  })

  // Un devis signé basculé en facture n'a pas émis de facture : ni son envoi ni son statut ne passent à la facture.
  it('devis signé basculé en facture : la facture est émise à sa validation, ou reste à émettre', async () => {
    const DEVIS = { ...FACTURE, docType: 'devis', docNumber: 'DEV-2026-012', status: 'signed' }
    ouvrir(DEVIS)
    fireEvent.click(screen.getByRole('button', { name: 'Facture proforma' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer brouillon' }))
    expect(enregistree()).toMatchObject({ docType: 'facture' })
    expect(enregistree()?.sentAt).toBeUndefined()

    cleanup()
    ouvrir(DEVIS)
    fireEvent.click(screen.getByRole('button', { name: 'Facture proforma' }))
    fireEvent.click(screen.getByRole('button', { name: 'Valider et enregistrer' }))
    await waitFor(() => expect(enregistree()).toMatchObject({ docType: 'facture', status: 'envoye' }))
    expect(enregistree()).toMatchObject({ sentAt: '2026-12-26T10:00:00.000Z' })
    vi.useRealTimers()
  })
})
