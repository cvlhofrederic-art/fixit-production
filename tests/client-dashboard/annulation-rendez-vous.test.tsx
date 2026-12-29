/**
 * Espace client (/{locale}/client/dashboard/) : un rendez-vous annulé par le client ne s'affiche annulé qu'une fois
 * l'annulation enregistrée. Avant (relevé du 26/12/2026), la réponse de la base n'était pas lue : sur un refus, le client
 * croyait son rendez-vous annulé et le professionnel se déplaçait. Vraie page, vraies sections, données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { RappelAuth } from '../helpers/simulations-dashboard'

const mocks = vi.hoisted(() => ({ rappels: [] as RappelAuth[], order: vi.fn(), ecrit: vi.fn(), reponse: vi.fn(), toastError: vi.fn() }))

vi.mock('@/lib/supabase', async () => (await import('../helpers/simulations-dashboard')).moduleSupabaseSimule({
  auth: {
    getUser: async () => ({ data: { user: { id: 'client-1', email: 'client@example.com', app_metadata: { role: 'client' }, user_metadata: {} } }, error: null }),
    getSession: async () => ({ data: { session: { access_token: 'jeton' } } }),
  },
  rappels: mocks.rappels,
  from: (table: string) => ({
    select: () => ({ eq: () => ({ order: mocks.order }) }),
    update: (valeur: unknown) => ({ eq: (_colonne: string, id: string) => ({ select: () => { mocks.ecrit(table, id, valeur); return mocks.reponse() } }) }),
  }),
}))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: vi.fn(async () => 'jeton') }))
vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }))
vi.mock('next/navigation', async () => (await import('../helpers/simulations-dashboard')).moduleNavigationSimule('/fr/client/dashboard/'))
vi.mock('@/components/chat/FixyChatGeneric', () => ({ default: () => null }))

import ClientDashboardPage from '@/app/(commun)/client/dashboard/page'
import { LanguageProvider } from '@/lib/i18n/context'

const rendezVous = {
  id: 'r1', booking_date: '2026-12-29', booking_time: '10:00:00', status: 'confirmed', address: '1 rue du Test', notes: '', duration_minutes: 60,
  price_ht: 100, price_ttc: 100, artisan_id: 'pro-1', services: { name: 'Peinture murs' }, profiles_artisan: { company_name: 'Pro 1', rating_avg: 0, rating_count: 0 },
}
const MOTS = {
  fr: { aVenir: 'À venir (1)', annuler: 'Annuler', confirmer: 'Confirmer annulation' },
  pt: { aVenir: 'Próximas (1)', annuler: 'Cancelar', confirmer: 'Confirmar cancelamento' },
}

async function annuler(langue: 'fr' | 'pt') {
  render(<LanguageProvider initialLocale={langue}><ClientDashboardPage /></LanguageProvider>)
  // De l'accueil, la carte ouvre la liste des rendez-vous, où se trouve « Annuler ».
  fireEvent.click(await screen.findByRole('button', { name: MOTS[langue].aVenir }, { timeout: 10_000 }))
  fireEvent.click(screen.getByText('Peinture murs'))
  fireEvent.click(await screen.findByRole('button', { name: MOTS[langue].annuler }, { timeout: 10_000 }))
  fireEvent.click(screen.getByRole('button', { name: MOTS[langue].confirmer }))
  await waitFor(() => expect(screen.queryByRole('button', { name: MOTS[langue].confirmer })).toBeNull())
  expect(mocks.ecrit.mock.calls).toEqual([['bookings', 'r1', { status: 'cancelled' }]])
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T12:00:00Z') })
  mocks.rappels.length = 0
  for (const espion of [mocks.toastError, mocks.ecrit]) espion.mockClear()
  mocks.order.mockResolvedValue({ data: [rendezVous], error: null })
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ data: [] })))
  vi.stubGlobal('scrollTo', vi.fn())
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('annulation d’un rendez-vous par le client', () => {
  it.each([
    ['refusée par la base', { data: null, error: { message: 'refus' }, status: 500 }, 'fr', "Le rendez-vous n'a pas été annulé."],
    ['aucune ligne modifiée', { data: [], error: null, status: 200 }, 'pt', 'A marcação não foi cancelada.'],
  ] as const)('%s : le rendez-vous reste à venir et le client est prévenu', async (_cas, reponse, langue, message) => {
    mocks.reponse.mockResolvedValue(reponse)
    await annuler(langue)
    expect(screen.getByRole('button', { name: MOTS[langue].annuler })).toBeInTheDocument()
    expect(mocks.toastError.mock.calls).toEqual([[message]])
  })

  it('enregistrée : le rendez-vous n’est plus à venir, sans message', async () => {
    mocks.reponse.mockResolvedValue({ data: [{ id: 'r1' }], error: null, status: 200 })
    await annuler('fr')
    expect(screen.queryByRole('button', { name: MOTS.fr.annuler })).toBeNull()
    expect(mocks.toastError).not.toHaveBeenCalled()
  })
})
