// Devis prérempli depuis un rendez-vous (hooks/dashboard/useBookings.ts, transformBookingToDevis), hook partagé par
// l'artisan et la société BTP. Décision de Frédéric du 02/12/2026 : sur le devis d'une société BTP, la date est le début
// du chantier (« Início da obra ») ; la date d'un rendez-vous (souvent une visite) n'en est pas un. La page passe
// `dateDuRendezVous: false` pour une société (tests/pro-dashboard/coquille-btp.test.tsx). Données fictives.
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }))

import { useBookings } from '@/hooks/dashboard/useBookings'

const RENDEZ_VOUS = {
  id: 'b1', booking_date: '2026-12-16', booking_time: '09:30:00', status: 'confirmed', address: 'Rua do Exemplo 10, Porto',
  notes: 'Client: Cliente Exemplo | Tél: 900000000', services: { name: 'Visita técnica' }, price_ht: 0,
} as never

describe('devis prérempli depuis un rendez-vous', () => {
  it('artisan (dateDuRendezVous: true, valeur passée par la page) et sans option : date du rendez-vous reprise, comme avant', () => {
    const { result } = renderHook(() => useBookings({ id: 'fiche-1' }, [], false))
    let devis: Record<string, unknown> = {}
    act(() => { devis = result.current.transformBookingToDevis(RENDEZ_VOUS, { dateDuRendezVous: true }) as Record<string, unknown> })
    expect(devis.prestationDate).toBe('2026-12-16')
    expect(result.current.convertingDevis.prestationDate).toBe('2026-12-16')
    act(() => { devis = result.current.transformBookingToDevis(RENDEZ_VOUS) as Record<string, unknown> })
    expect(devis.prestationDate).toBe('2026-12-16')
  })

  it('dateDuRendezVous: false : aucun début du chantier, la date du rendez-vous reste dans la note (langue de l\'écran sans langueDocument)', () => {
    const { result } = renderHook(() => useBookings({ id: 'fiche-1' }, [], true))
    let devis: Record<string, unknown> = {}
    act(() => { devis = result.current.transformBookingToDevis(RENDEZ_VOUS, { dateDuRendezVous: false }) as Record<string, unknown> })
    expect(devis.prestationDate).toBe('')
    expect(result.current.convertingDevis.prestationDate).toBe('')
    expect(devis.notes).toContain('Pedido de 16/12/2026 às 09:30')
    expect(devis).toMatchObject({ docType: 'devis', clientName: 'Cliente Exemplo', interventionAddress: 'Rua do Exemplo 10, Porto' })
    expect(result.current.showDevisForm).toBe(true)
  })
})
