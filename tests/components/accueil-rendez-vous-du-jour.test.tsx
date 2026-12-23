/**
 * Accueil du tableau de bord pro (components/dashboard/HomeSection.tsx) : les rendez-vous du jour sont ceux du jour du
 * poste (23/12/2026). Le jour passait par l'heure UTC : en France, entre minuit et 1 h (2 h l'été), l'écran affichait
 * « Aujourd'hui » avec les rendez-vous de la veille. La société BTP a un planning des sept jours, déjà en heure locale.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { dansLeFuseau } from '../helpers/fuseau'

const donnees = vi.hoisted(() => ({ aucune: [] as unknown[] }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: () => ({ items: donnees.aucune }) }))
vi.mock('@/components/dashboard/btp/seguros/useSegurosAccueil', () => ({ useSegurosAccueil: () => null }))
vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())

import HomeSection from '@/components/dashboard/HomeSection'

type Proprietes = ComponentProps<typeof HomeSection>

const rendezVous = (id: string, jour: string, prestation: string) => ({
  id, status: 'confirmed', booking_date: jour, booking_time: '09:00', notes: 'Client: M. Exemple', services: { name: prestation },
})
const RENDEZ_VOUS = [
  rendezVous('b1', '2027-07-14', 'Peinture de la veille'),
  rendezVous('b2', '2027-07-15', 'Dépannage du jour'),
  rendezVous('b3', '2027-07-16', 'Pose du lendemain'),
]

const accueil = (orgRole: Proprietes['orgRole']) => render(
  <HomeSection {...({
    artisan: { id: 'art-1', user_id: 'usr-1', company_name: 'Entreprise Exemple' }, orgRole, bookings: RENDEZ_VOUS, services: [],
    pendingBookings: [], completedBookings: [], totalRevenue: 0, firstName: 'Essai', navigateTo: vi.fn(), setActivePage: vi.fn(),
    setShowNewRdv: vi.fn(), setShowDevisForm: vi.fn(), setShowFactureForm: vi.fn(), openDevisForm: vi.fn(), openFactureForm: vi.fn(),
    setSidebarOpen: vi.fn(), openNewMotif: vi.fn(),
  } as unknown as Proprietes)} />,
).container.textContent ?? ''

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('rendez-vous du jour sur l’accueil, en France à 1 h 30 l’été', () => {
  dansLeFuseau('Europe/Paris')
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-07-14T23:30:00Z') })
  })

  // Deux mises en page lisent la même liste : celle de l'artisan et celle des autres comptes pros (conciergerie, gestionnaire).
  for (const role of ['artisan', 'pro_conciergerie'] as const) {
    it(`${role} : ceux du 15, ni la veille ni le lendemain`, () => {
      const ecran = accueil(role)
      expect(ecran).toContain('Dépannage du jour')
      expect(ecran).not.toContain('Peinture de la veille')
      expect(ecran).not.toContain('Pose du lendemain')
    })
  }

  it('société BTP : planning des sept jours, à partir du 15', () => {
    const ecran = accueil('pro_societe')
    expect(ecran).toContain('Dépannage du jour')
    expect(ecran).toContain('Pose du lendemain')
    expect(ecran).not.toContain('Peinture de la veille')
  })
})
