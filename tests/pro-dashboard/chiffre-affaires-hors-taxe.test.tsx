/**
 * Chiffre d'affaires des demandes, hors taxe : tableau de bord (hooks/dashboard/useBookings.ts,
 * components/dashboard/StatsRevenusSection.tsx) et écran mobile. Ces écrans comptent hors taxe, comme les factures qu'ils
 * additionnent (lib/documents/encaissements.ts). Depuis le 23/12/2026, une demande enregistre le montant que le client a lu,
 * TVA comprise (lib/prix-client.ts) : additionné tel quel, il ajoutait 20 % (23 % au Portugal) au chiffre d'affaires et à la
 * marge d'une société. Relevé par la relecture de l'ensemble, avant sa mise en ligne. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }))
vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/components/stats/ResumeActivite', () => ({ default: () => null }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: () => ({ items: [] }) }))

import { useBookings } from '@/hooks/dashboard/useBookings'
import MobileHomeSection from '@/components/pro-mobile/pages/MobileHomeSection'
import StatsRevenusSection from '@/components/dashboard/StatsRevenusSection'

const FICHES: Array<[string, { legal_form: string; language: string }, number]> = [
  ['société en France, 120 € lus par le client', { legal_form: 'SARL', language: 'fr' }, 120],
  ['société au Portugal, 123 €', { legal_form: 'Sociedade por Quotas (Lda.)', language: 'pt' }, 123],
  ['sans TVA, 100 €', { legal_form: 'EI', language: 'fr' }, 100],
]
const demandes = (montant: number) => ['completed', 'pending'].map((status) => ({
  id: status, status, booking_date: '2026-12-10', price_ht: montant, price_ttc: montant, services: { name: 'Dépannage' },
}))
const lus = (elements: Iterable<Element>) => [...elements].map((e) => (e.textContent ?? '').replaceAll(/[\u00a0\u202f]/g, ' '))

/** Écran des statistiques ou des revenus : une demande terminée et une en attente, au même montant. */
function ecran(activePage: 'stats' | 'revenus', forme: object, montant: number, orgRole = 'artisan') {
  const [terminee, enAttente] = demandes(montant)
  const props = {
    artisan: { id: 'fiche-1', user_id: 'compte-1', ...forme }, services: [{ id: 's1', name: 'Dépannage', active: true }], activePage, orgRole,
    bookings: [terminee, enAttente], completedBookings: [terminee], pendingBookings: [enAttente], totalRevenue: 100,
  }
  return render(<StatsRevenusSection {...(props as unknown as ComponentProps<typeof StatsRevenusSection>)} />).container
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 15, 12) })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe.each(FICHES)('prestation saisie à 100 €, %s', (_cas, forme, montant) => {
  it('total des demandes terminées : statistiques et recouvrement', () => {
    const { result } = renderHook(() => useBookings({ id: 'fiche-1', ...forme }, [], false))
    act(() => result.current.setBookings(demandes(montant)))
    expect(result.current.totalRevenue).toBe(100)
  })

  it('statistiques : mois et répartition, sans la demande en attente', () => {
    const page = ecran('stats', forme, montant)
    expect(lus(page.querySelectorAll('.ch-bar-v')).at(-1)).toBe('100')
    expect(lus(page.querySelectorAll('.stats-legende span'))).toEqual(['Dépannage — 100 €'])
  })

  it('revenus : mois, attente, recouvrement et encaissements récents', () => {
    const page = ecran('revenus', forme, montant)
    expect(lus(page.querySelectorAll('.v5-kpi-v'))).toEqual(['100 €', '100 €', '100 €', '50%'])
    expect(lus(page.querySelectorAll('.v5-dt tbody td')).at(-1)).toBe('+100 €')
  })

  // Conciergerie et gestionnaire : cette page compte l'argent encaissé ; ses totaux tombent sur sa colonne « Montant TTC ».
  it('« Total encaissé » des autres comptes pros : TVA comprise', () => {
    const page = ecran('revenus', forme, montant, 'pro_conciergerie')
    expect(lus(page.querySelectorAll('.v22-stat-val'))).toEqual([`${montant} €`, `${montant} €`, `${2 * montant} €`])
    expect(lus(page.querySelectorAll('.v22-amount'))).toEqual([`+${montant} €`, `+${montant} €`])
  })

  it('écran mobile : revenus du mois', () => {
    const [terminee] = demandes(montant)
    const props = {
      artisan: { id: 'fiche-1', ...forme }, bookings: [terminee], completedBookings: [terminee], services: [], serviceRanges: {}, locale: 'fr', t: (cle: string) => cle,
      todayBookings: [], tomorrowBookings: [], pendingBookings: [], confirmedBookings: [], artisanNotifs: [], activeTrackings: {}, totalRevenue: 0,
      isModuleEnabled: (module: string) => module === 'revenus', BookingCard: () => null, QuickBtn: () => null,
    }
    render(<MobileHomeSection {...(props as unknown as ComponentProps<typeof MobileHomeSection>)} />)
    expect(lus([screen.getByText('mob.thisMonth').nextElementSibling!])).toEqual(['100 €'])
  })
})

// 29,50 € saisis font 36,29 € au Portugal : la TVA retirée demande par demande, le total retombe sur les prix saisis.
it('trois demandes dont la TVA tombe sur un demi-centime', () => {
  const { result } = renderHook(() => useBookings({ id: 'fiche-1', legal_form: 'Lda', language: 'pt' }, [], true))
  act(() => result.current.setBookings([1, 2, 3].map((id) => ({ id, status: 'completed', price_ttc: 36.29 }))))
  expect(result.current.totalRevenue).toBe(88.5)
})
