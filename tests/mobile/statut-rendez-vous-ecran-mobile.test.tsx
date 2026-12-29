/**
 * Écran mobile du pro (app/(commun)/pro/mobile/page.tsx) : accepter ou refuser un rendez-vous (26/12/2026). Le nouveau
 * statut s'affichait sans lire la réponse de la base : un refus ou une coupure du réseau laissaient croire le client
 * prévenu ; un rendez-vous non créé ne disait rien. La section Accueil, chargée à la demande, est réduite ici au statut et au geste qu'elle reçoit de la page.
 */
import { beforeEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Booking } from '@/lib/types'
import { creerBancEcranMobile, simulationsEcranMobile } from '../helpers/ecran-mobile-simule'

function AccueilReduit({ pendingBookings, updateBookingStatus, setShowNewRdv }: {
  pendingBookings?: Booking[]; updateBookingStatus?: (id: string, statut: string) => void; setShowNewRdv?: (ouvert: boolean) => void
}) {
  if (!pendingBookings || !updateBookingStatus) return null
  return (
    <>
      <button type="button" onClick={() => updateBookingStatus('rdv-1', 'cancelled')}>En attente : {pendingBookings.length}</button>
      <button type="button" onClick={() => setShowNewRdv?.(true)}>Nouveau</button>
    </>
  )
}

const banc = creerBancEcranMobile()
banc.prestations = [{ id: 'prestation-1', name: 'Entretien', active: true, duration_minutes: 60, price_ht: 50, price_ttc: 60 }]
const rappel = vi.fn(async () => undefined)
const simulations: Record<string, () => object> = {
  ...simulationsEcranMobile(banc, AccueilReduit),
  '@/lib/bookings-fetch': () => ({
    fetchAllBookings: async () => ({ data: [{ id: 'rdv-1', artisan_id: 'fiche-artisan', status: 'pending', booking_date: '2026-12-28', booking_time: '10:00:00' }] }),
  }),
  '@/lib/notifications': () => ({ cancelInterventionReminder: async () => undefined, scheduleInterventionReminder: rappel }),
}
for (const [chemin, fabrique] of Object.entries(simulations)) vi.doMock(chemin, fabrique)

beforeEach(() => {
  banc.ecritures = []
  banc.reponseEcriture.mockReset()
  banc.toastError.mockReset()
  banc.refusCreation = undefined
  rappel.mockClear()
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) })))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

async function ouvrir() {
  const { default: MobileDashboard } = await import('@/app/(commun)/pro/mobile/page')
  render(<MobileDashboard />)
  return screen.findByRole('button', { name: 'En attente : 1' }, { timeout: 5000 })
}
async function refuser() {
  fireEvent.click(await ouvrir())
  await waitFor(() => expect(banc.ecritures).toHaveLength(1))
}

it('rendez-vous refusé et enregistré : il quitte la liste, sans message', async () => {
  banc.reponseEcriture.mockResolvedValue({ data: [{ id: 'rdv-1' }], error: null, status: 200 })
  await refuser()
  expect(await screen.findByRole('button', { name: 'En attente : 0' })).toBeInTheDocument()
  expect(banc.toastError).not.toHaveBeenCalled()
})

it('refus non enregistré : il reste en attente, et c’est dit', async () => {
  banc.reponseEcriture.mockResolvedValue({ data: [], error: null, status: 200 })
  await refuser()
  await waitFor(() => expect(banc.toastError.mock.calls).toEqual([["Le rendez-vous n'a pas été modifié."]]))
  expect(screen.getByRole('button', { name: 'En attente : 1' })).toBeInTheDocument()
})

it('accepté depuis la notification mais non enregistré : elle reste affichée, sans rappel programmé ; enregistré, elle se ferme', async () => {
  const avantAbonnement = banc.notifier
  await ouvrir()
  // La page ne s'abonne aux notifications qu'après son affichage, et `ouvrir()` peut finir juste avant : sur une machine
  // lente, la notification envoyée trop tôt se perdait et le bouton n'apparaissait jamais.
  await waitFor(() => expect(banc.notifier).not.toBe(avantAbonnement))
  act(() => banc.notifier({ id: 'n1', title: 'Nouvelle demande', type: 'new_booking', data_json: { booking_id: 'rdv-1' } }))
  banc.reponseEcriture.mockResolvedValueOnce({ data: null, error: { message: 'refusé' }, status: 403 })
  fireEvent.click(screen.getByRole('button', { name: 'mob.confirm' }))
  await waitFor(() => expect(banc.toastError).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(screen.getByRole('button', { name: 'mob.confirm' })).toBeEnabled())
  expect(rappel).not.toHaveBeenCalled()

  banc.reponseEcriture.mockResolvedValueOnce({ data: [{ id: 'rdv-1' }], error: null, status: 200 })
  fireEvent.click(screen.getByRole('button', { name: 'mob.confirm' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'mob.confirm' })).toBeNull())
  await waitFor(() => expect(rappel).toHaveBeenCalledTimes(1))
})

it('rendez-vous que la base ne crée pas : c’est dit, et la saisie reste ouverte', async () => {
  await ouvrir()
  banc.refusCreation = { data: null, error: { message: 'refusé' }, status: 403 }
  fireEvent.click(screen.getByRole('button', { name: 'Nouveau' }))
  const choix = (await screen.findByRole('option', { name: /Entretien/ })).closest('select') as HTMLSelectElement
  fireEvent.change(choix, { target: { value: 'prestation-1' } })
  fireEvent.change(document.querySelector('input[type="date"]') as HTMLInputElement, { target: { value: '2026-12-30' } })
  fireEvent.change(document.querySelector('input[type="time"]') as HTMLInputElement, { target: { value: '10:00' } })
  fireEvent.click(screen.getByRole('button', { name: '+ mob.createRdv' }))
  await waitFor(() => expect(banc.toastError.mock.calls).toEqual([["Le rendez-vous n'a pas été créé."]]))
  expect(screen.getByRole('button', { name: '+ mob.createRdv' })).toBeInTheDocument()
})
