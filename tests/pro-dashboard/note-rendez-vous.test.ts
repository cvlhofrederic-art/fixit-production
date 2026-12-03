// Note d'un devis BTP créé depuis un rendez-vous (hooks/dashboard/useBookings.ts, noteDuRendezVous), 03/12/2026 : la
// note est visible par le client sur le PDF ; elle suit la langue des documents de la société, avec une date lisible.
// Avant : « Demande du 2026-12-16 à 09:30 » en français, même sur un orçamento portugais. Données fictives.
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }))

import { noteDuRendezVous, useBookings } from '@/hooks/dashboard/useBookings'

describe('note du rendez-vous', () => {
  it('français et portugais, date jj/mm/aaaa, heure sans secondes', () => {
    expect(noteDuRendezVous({ booking_date: '2026-12-16', booking_time: '09:30:00' }, 'fr')).toBe('Demande du 16/12/2026 à 09:30')
    expect(noteDuRendezVous({ booking_date: '2026-12-16', booking_time: '09:30:00' }, 'pt')).toBe('Pedido de 16/12/2026 às 09:30')
  })

  it('sans heure : la date seule', () => {
    expect(noteDuRendezVous({ booking_date: '2026-12-16' }, 'pt')).toBe('Pedido de 16/12/2026')
    expect(noteDuRendezVous({ booking_date: '2026-12-16' }, 'fr')).toBe('Demande du 16/12/2026')
  })

  it('devis prérempli : société BTP en portugais → note portugaise ; sans langue (artisan) → note d\'avant', () => {
    const rdv = { id: 'b1', booking_date: '2026-12-16', booking_time: '09:30:00', status: 'confirmed', notes: 'Client: Cliente Exemplo', services: { name: 'Visita técnica' } } as never
    const { result } = renderHook(() => useBookings({ id: 'fiche-1' }, [], true))
    let devis: Record<string, unknown> = {}
    act(() => { devis = result.current.transformBookingToDevis(rdv, { dateDuRendezVous: false, langueNote: 'pt' }) as Record<string, unknown> })
    expect(devis.notes).toBe('Pedido de 16/12/2026 às 09:30')
    expect(devis.prestationDate).toBe('')
    act(() => { devis = result.current.transformBookingToDevis(rdv, { dateDuRendezVous: true }) as Record<string, unknown> })
    expect(devis.notes).toBe('Demande du 2026-12-16 à 09:30')
  })
})
