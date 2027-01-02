// tests/lib/ecriture-verifiee.test.ts — rendez-vous accepté, refusé, terminé ou créé depuis l'agenda (26/12/2026).
//
// L'écran annonçait le nouveau statut sans lire la réponse de la base : un refus, une ligne filtrée par la RLS (aucune
// erreur, aucune ligne) ou une coupure du réseau laissaient croire le client prévenu. Rien ne change plus à l'écran tant
// que ce n'est pas enregistré, et l'échec se dit dans sa langue. Un rendez-vous non créé ne disait rien non plus.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const h = vi.hoisted(() => ({
  reponse: vi.fn(),
  ecritures: [] as unknown[],
  toastError: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { error: h.toastError } }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      update: (valeur: unknown) => ({ eq: (colonne: string, id: string) => ({ select: () => { h.ecritures.push({ table, valeur, [colonne]: id }); return h.reponse() } }) }),
      insert: () => ({ select: () => ({ single: () => h.reponse() }) }),
    }),
  },
}))

import { useBookings } from '@/hooks/dashboard/useBookings'

const RDV = { id: 'rdv-1', status: 'pending', notes: 'Client: Cliente Exemplo | Tél: 900000000' }
const ENREGISTRE = { data: [{ id: 'rdv-1' }], error: null, status: 200 }

beforeEach(() => {
  localStorage.clear()
  h.reponse.mockReset()
  h.toastError.mockReset()
  h.ecritures.length = 0
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => { vi.restoreAllMocks() })

function agenda(estPt = false) {
  const { result } = renderHook(() => useBookings({ id: 'fiche-1' }, [{ id: 'service-1' }], estPt))
  act(() => { result.current.setBookings([RDV]); result.current.handleBookingClick(RDV as never) })
  return result
}
const clientsAjoutes = () => JSON.parse(localStorage.getItem('fixit_manual_clients_fiche-1') ?? '[]')

describe('statut d’un rendez-vous', () => {
  it.each([['confirmed', 'confirmed_at'], ['cancelled', 'cancelled_at'], ['completed', 'completed_at']])(
    '« %s » enregistré : l’écran suit, sans message', async (statut, date) => {
      h.reponse.mockResolvedValue(ENREGISTRE)
      const result = agenda()
      const enregistre = await act(() => result.current.updateBookingStatus('rdv-1', statut))
      expect(enregistre).toBe(true)
      expect(h.ecritures).toEqual([{ table: 'bookings', id: 'rdv-1', valeur: { status: statut, [date]: expect.any(String) } }])
      expect(result.current.bookings[0]).toMatchObject({ status: statut, [date]: expect.any(String) })
      expect(result.current.showBookingDetail).toBe(false)
      expect(clientsAjoutes()).toHaveLength(statut === 'confirmed' ? 1 : 0)
      expect(h.toastError).not.toHaveBeenCalled()
    })

  it.each([
    ['refus de la base', false, { data: null, error: { message: 'interdit' }, status: 403 }, "Le rendez-vous n'a pas été modifié."],
    ['aucune ligne touchée', true, { data: [], error: null, status: 200 }, 'A marcação não foi alterada.'],
    ['réseau coupé', false, { data: null, error: { message: 'fetch failed' }, status: 0 }, 'Connexion au serveur impossible. Vérifiez votre réseau et réessayez.'],
  ])('%s : rien ne change à l’écran, et c’est dit', async (_cas, estPt, reponse, message) => {
    h.reponse.mockResolvedValue(reponse)
    const result = agenda(estPt)
    const enregistre = await act(() => result.current.updateBookingStatus('rdv-1', 'confirmed'))
    expect(enregistre).toBe(false)
    expect(result.current.bookings).toEqual([RDV])
    expect(result.current.showBookingDetail).toBe(true)
    expect(clientsAjoutes()).toEqual([])
    expect(h.toastError.mock.calls).toEqual([[message]])
  })
})

describe('rendez-vous créé depuis l’agenda', () => {
  const remplir = (result: ReturnType<typeof agenda>) => act(() => {
    result.current.setShowNewRdv(true)
    result.current.setNewRdv({ client_name: 'Cliente Exemplo', service_id: 'service-1', date: '2026-12-28', time: '09:00', address: '', notes: '', phone: '', duration: '' })
  })

  it.each([[false, "Le rendez-vous n'a pas été créé."], [true, 'A marcação não foi criada.']])(
    'échec : la fenêtre garde la saisie, et c’est dit (portugais : %s)', async (estPt, message) => {
      h.reponse.mockResolvedValue({ data: null, error: { message: 'interdit' }, status: 403 })
      const result = agenda(estPt)
      remplir(result)
      await act(() => result.current.createRdvManual())
      expect(result.current.showNewRdv).toBe(true)
      expect(result.current.newRdv.client_name).toBe('Cliente Exemplo')
      expect(h.toastError.mock.calls).toEqual([[message]])
    })

  it('enregistré : il apparaît, la fenêtre se ferme, sans message', async () => {
    h.reponse.mockResolvedValue({ data: { id: 'rdv-2', status: 'confirmed' }, error: null, status: 201 })
    const result = agenda()
    remplir(result)
    await act(() => result.current.createRdvManual())
    expect(result.current.bookings.map((b) => b.id)).toEqual(['rdv-2', 'rdv-1'])
    expect(result.current.showNewRdv).toBe(false)
    expect(h.toastError).not.toHaveBeenCalled()
  })
})
