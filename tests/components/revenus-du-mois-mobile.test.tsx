// Carte « Revenus du mois » de l'onglet Accueil de l'écran mobile pro (components/pro-mobile/pages/MobileHomeSection.tsx),
// constat du 18/12/2026 : elle affichait toujours 0 €, pour le mois comme pour le mois précédent, donc « ↑ 0% ». Elle
// additionnait le prix de la prestation jointe (`services.price_ttc`), que l'écran ne charge pas : ses réservations sont
// lues avec `select('*, services(name)')` (lib/bookings-fetch.ts, création d'un RDV dans app/(commun)/pro/mobile/page.tsx).
// Elle additionne désormais le prix enregistré sur la réservation, comme « Encaissements du mois » du tableau de bord
// (RevenusV5 de components/dashboard/StatsRevenusSection.tsx) et le « Chiffre d'affaires » en tête du même écran.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'

import MobileHomeSection from '@/components/pro-mobile/pages/MobileHomeSection'
import type { Booking } from '@/lib/types'
import { dansLeFuseau } from '../helpers/fuseau'

// Réservations telles que l'écran les charge : prix recopiés de la prestation à la réservation (minimum en `price_ht`,
// maximum en `price_ttc` pour une fourchette), prestation jointe réduite à son nom.
const reservations: Booking[] = [
  { id: 'fourchette', status: 'completed', booking_date: '2026-12-03', price_ht: 80, price_ttc: 120 },
  { id: 'prix-unique', status: 'completed', booking_date: '2026-12-10', price_ht: 60, price_ttc: 60 },
  { id: 'sur-devis', status: 'completed', booking_date: '2026-12-12' },
  { id: 'confirmee', status: 'confirmed', booking_date: '2026-12-20', price_ht: 80, price_ttc: 100 },
  { id: 'annulee', status: 'cancelled', booking_date: '2026-12-05', price_ht: 200, price_ttc: 200 },
  { id: 'novembre', status: 'completed', booking_date: '2026-11-28', price_ht: 100, price_ttc: 150 },
  { id: 'novembre-annulee', status: 'cancelled', booking_date: '2026-11-20', price_ht: 90, price_ttc: 90 },
  { id: 'octobre', status: 'completed', booking_date: '2026-10-30', price_ht: 400, price_ttc: 400 },
  { id: 'decembre-2025', status: 'completed', booking_date: '2025-12-15', price_ht: 700, price_ttc: 700 },
].map(r => ({ ...r, artisan_id: 'artisan-revenus', service_id: 'prestation-1', services: { name: 'Débouchage' } }))

function afficherAccueil(surcharge: Partial<ComponentProps<typeof MobileHomeSection>> = {}) {
  const sansEffet = vi.fn()
  const props: ComponentProps<typeof MobileHomeSection> = {
    artisan: { id: 'artisan-revenus', user_id: 'compte-revenus', company_name: 'Atelier Test' },
    bookings: reservations, services: [], initials: 'AT', locale: 'fr', dateFmtLocale: 'fr-FR', t: (cle) => cle,
    todayBookings: [], tomorrowBookings: [], pendingBookings: [], confirmedBookings: [],
    completedBookings: reservations.filter(b => b.status === 'completed'), totalRevenue: 0,
    activeTrackings: {}, trackingCopied: null, artisanNotifs: [], serviceRanges: {},
    isModuleEnabled: (module) => module === 'revenus',
    setActiveTab: sansEffet, setShowNewRdv: sansEffet, setMotifModal: sansEffet, setShowDevisModal: sansEffet,
    setProofBooking: sansEffet, updateBookingStatus: sansEffet, openArtisanMessages: sansEffet,
    startTracking: sansEffet, stopTracking: sansEffet, copyTrackingLink: sansEffet, markNotifRead: sansEffet,
    BookingCard: () => null, QuickBtn: () => null,
  }
  render(<MobileHomeSection {...props} {...surcharge} />)
}

describe('écran mobile pro, carte « Revenus du mois »', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 15, 12)) // 15 décembre 2026, heure locale
  })
  afterEach(() => vi.useRealTimers())

  // Montants écrits avec une espace simple : Testing Library y ramène l'espace insécable de formatPrice.
  it('additionne le prix enregistré sur les réservations terminées du mois', () => {
    afficherAccueil()
    const ceMois = screen.getByText('mob.thisMonth').parentElement as HTMLElement
    expect(within(ceMois).getByText('180 €')).toBeInTheDocument()
    expect(within(ceMois).getByText('3 interv.')).toBeInTheDocument()
  })

  it('fait de même pour le mois précédent et compare les deux', () => {
    afficherAccueil()
    const moisPrecedent = screen.getByText('mob.prevMonth').parentElement as HTMLElement
    expect(within(moisPrecedent).getByText('150 €')).toBeInTheDocument()
    expect(within(moisPrecedent).getByText('1 interv.')).toBeInTheDocument()
    expect(screen.getByText('↑ 20% vs mob.prevMonth')).toBeInTheDocument()
  })
})

// Même onglet : la date d'une demande à valider, relue en UTC, était celle de la veille à l'ouest de Greenwich.
describe('écran mobile pro, demande à valider, aux Açores (UTC-1)', () => {
  dansLeFuseau('Atlantic/Azores')

  it('la carte dit la date du rendez-vous', () => {
    afficherAccueil({ pendingBookings: [{ ...reservations[0], status: 'pending', booking_date: '2026-12-22' }] })
    expect(screen.getByText('Débouchage · mar. 22 déc.')).toBeInTheDocument()
  })
})
