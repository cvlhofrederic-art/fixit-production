// Devis créé depuis un rendez-vous (hooks/dashboard/useBookings.ts) : note, intitulé par défaut de la ligne et taux par
// défaut dans la langue du DOCUMENT, avec une date lisible (03/12/2026). Société BTP : langue de ses documents (option
// `langueDocument`, passée par la page) ; artisan : langue de l'écran, celle de son formulaire et de ses taux.
// Avant : « Demande du 2026-12-16 à 09:30 » en français même sur /pt, et « Prestation » + TVA 10 % pour une société
// portugaise ouverte sur /fr. Depuis le 23/12/2026, taux normal en France aussi (20 %) : celui du prix que le client a lu
// (lib/prix-client.ts) ; un taux réduit se choisit ensuite sur le devis. Données fictives.
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }))

import { noteDuRendezVous, useBookings } from '@/hooks/dashboard/useBookings'

/** Rendez-vous sans prestation du catalogue : l'intitulé par défaut de la ligne s'applique. */
const RDV = { id: 'b1', booking_date: '2026-12-16', booking_time: '09:30:00', status: 'confirmed', notes: 'Client: Cliente Exemplo', price_ht: 100 } as never

function devisDepuis(ecranPt: boolean, options?: { dateDuRendezVous?: boolean; langueDocument?: 'fr' | 'pt' }) {
  const { result } = renderHook(() => useBookings({ id: 'fiche-1' }, [], ecranPt))
  let devis: Record<string, unknown> = {}
  act(() => { devis = result.current.transformBookingToDevis(RDV, options) as Record<string, unknown> })
  const [ligne] = devis.lines as Array<{ description: string; tvaRate: number }>
  return { notes: devis.notes, titre: devis.docTitle, ligne: ligne.description, taux: ligne.tvaRate, debut: devis.prestationDate }
}

describe('note du rendez-vous', () => {
  it('français et portugais, date jj/mm/aaaa, heure sans secondes', () => {
    expect(noteDuRendezVous({ booking_date: '2026-12-16', booking_time: '09:30:00' }, 'fr')).toBe('Demande du 16/12/2026 à 09:30')
    expect(noteDuRendezVous({ booking_date: '2026-12-16', booking_time: '09:30:00' }, 'pt')).toBe('Pedido de 16/12/2026 às 09:30')
  })

  it('sans heure : la date seule', () => {
    expect(noteDuRendezVous({ booking_date: '2026-12-16' }, 'pt')).toBe('Pedido de 16/12/2026')
    expect(noteDuRendezVous({ booking_date: '2026-12-16' }, 'fr')).toBe('Demande du 16/12/2026')
  })
})

describe('devis prérempli depuis un rendez-vous : langue du document', () => {
  it('artisan sur /pt : note, intitulé et IVA portugais ; date du rendez-vous reprise', () => {
    expect(devisDepuis(true, { dateDuRendezVous: true })).toEqual({
      notes: 'Pedido de 16/12/2026 às 09:30', titre: 'Serviço', ligne: 'Serviço', taux: 23, debut: '2026-12-16',
    })
  })

  it('artisan sur /fr : note, intitulé et TVA français ; date du rendez-vous reprise', () => {
    expect(devisDepuis(false, { dateDuRendezVous: true })).toEqual({
      notes: 'Demande du 16/12/2026 à 09:30', titre: 'Prestation', ligne: 'Prestation', taux: 20, debut: '2026-12-16',
    })
  })

  it('société BTP portugaise sur /fr : la langue de ses documents l\'emporte sur l\'écran ; pas de début du chantier', () => {
    expect(devisDepuis(false, { dateDuRendezVous: false, langueDocument: 'pt' })).toEqual({
      notes: 'Pedido de 16/12/2026 às 09:30', titre: 'Serviço', ligne: 'Serviço', taux: 23, debut: '',
    })
  })

  it('société BTP française sur /pt : documents en français', () => {
    expect(devisDepuis(true, { dateDuRendezVous: false, langueDocument: 'fr' })).toEqual({
      notes: 'Demande du 16/12/2026 à 09:30', titre: 'Prestation', ligne: 'Prestation', taux: 20, debut: '',
    })
  })
})
