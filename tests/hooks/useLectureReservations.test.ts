/** Lecture des réservations des clients suivie par la page du tableau de bord (hooks/dashboard/useLectureReservations). */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { Booking } from '@/lib/types'

const mocks = vi.hoisted(() => ({ fetchAllBookings: vi.fn() }))
vi.mock('@/lib/bookings-fetch', () => ({ fetchAllBookings: mocks.fetchAllBookings }))
vi.mock('@/lib/supabase', () => ({ supabase: 'client' }))

import { useLectureReservations } from '@/hooks/dashboard/useLectureReservations'

const reservation = (id: string, status = 'pending') => ({ id, status }) as unknown as Booking
const ECHEC = { data: [], truncated: true }

const suivre = () => {
  const setBookings = vi.fn()
  const { result } = renderHook(() => useLectureReservations(setBookings))
  return {
    setBookings,
    etat: () => result.current.lectureReservations,
    noter: (...lecture: Parameters<typeof result.current.noterReservations>) => act(() => { result.current.noterReservations(...lecture) }),
    relire: () => act(async () => { result.current.relireReservations() }),
  }
}
beforeEach(() => { mocks.fetchAllBookings.mockReset() })

describe('lecture des réservations des clients', () => {
  it('compte sans réservation à lire : rien à attendre, rien à relire', async () => {
    const lecture = suivre()
    await lecture.relire()
    expect(lecture.etat()).toBe('faite')
    expect(mocks.fetchAllBookings).not.toHaveBeenCalled()
  })

  it.each([
    ['aucune réservation', { data: [], truncated: false }, 'faite'],
    ['coupée en route, les plus récentes sont là', { data: [reservation('r1')], truncated: true }, 'faite'],
    ['rien n’a pu être lu', ECHEC, 'en échec'],
  ])('%s', (_cas, lues, etat) => {
    const lecture = suivre()
    lecture.noter('fiche-1')
    expect(lecture.etat()).toBe('en cours')
    lecture.noter('fiche-1', lues)
    expect(lecture.etat()).toBe(etat)
  })

  it('en échec : redemandées une fois à la fois ; lues, ce qui a été créé ici entre-temps reste', async () => {
    const lecture = suivre()
    lecture.noter('fiche-1', ECHEC)
    let repondre: (lues: unknown) => void = () => {}
    mocks.fetchAllBookings.mockReturnValueOnce(new Promise((resoudre) => { repondre = resoudre }))
    await lecture.relire()
    await lecture.relire()
    expect([lecture.etat(), mocks.fetchAllBookings.mock.calls]).toEqual(['en cours', [['client', 'fiche-1']]])
    await act(async () => { repondre(ECHEC) })
    expect(lecture.etat()).toBe('en échec')
    mocks.fetchAllBookings.mockResolvedValueOnce({ data: [reservation('r1', 'confirmed')], truncated: false })
    await lecture.relire()
    await lecture.relire()
    expect([lecture.etat(), mocks.fetchAllBookings.mock.calls.length]).toEqual(['faite', 2])
    expect(lecture.setBookings.mock.lastCall?.[0]([reservation('creee-ici'), reservation('r1')]))
      .toEqual([reservation('creee-ici'), reservation('r1', 'confirmed')])
  })

  it('relues entre-temps après une action de Fixy : la réponse plus ancienne est ignorée', async () => {
    const lecture = suivre()
    lecture.noter('fiche-1', ECHEC)
    let repondre: (lues: unknown) => void = () => {}
    mocks.fetchAllBookings.mockReturnValueOnce(new Promise((resoudre) => { repondre = resoudre }))
    await lecture.relire()
    lecture.noter('fiche-1', { data: [reservation('r1', 'confirmed')], truncated: false })
    await act(async () => { repondre(ECHEC) })
    expect(lecture.etat()).toBe('faite')
    expect(lecture.setBookings).not.toHaveBeenCalled()
  })
})
