/**
 * Page de réservation (/fr/reserver/) : première date du calendrier, « maintenant + délai minimum ». Elle était écrite en
 * UTC : en France, quand cet instant tombe entre 0 h et 1 h (2 h l'été), le calendrier s'ouvrait un jour trop tôt, sur un
 * jour sans une seule heure à choisir, ou sur la veille sans délai (relevé du 19/12/2026). Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { dansLeFuseau } from '../helpers/fuseau'

const prestation = vi.hoisted(() => ({ name: 'Pose de carrelage', duration_minutes: 60, price_ttc: 0, delai_minimum_heures: 0 }))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: table === 'services' ? prestation : { company_name: 'Atelier Test' } }) }) }),
    }),
    auth: { getUser: async () => ({ data: { user: null } }) },
  },
}))
vi.mock('next/navigation', async () => ({
  ...(await import('../helpers/simulations-dashboard')).moduleNavigationSimule('/fr/reserver/'),
  useSearchParams: () => new URLSearchParams('artisan=fiche-1&service=prestation-1'),
}))
vi.mock('@/lib/i18n/context', async () => (await import('../helpers/simulations-dashboard')).moduleI18nSimule())

import ReserverPage from '@/app/fr/reserver/page'

describe('page de réservation, « maintenant + délai » juste après minuit à Paris', () => {
  dansLeFuseau('Europe/Paris')
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }) })
  afterEach(() => { vi.useRealTimers() })

  it.each([
    ['le 22 décembre à 0 h 30, délai de 24 h', '2026-12-21T23:30:00Z', 24, '2026-12-23'],
    ['le 7 juillet à 1 h 30, délai de 24 h', '2026-07-06T23:30:00Z', 24, '2026-07-08'],
    ['le 22 décembre à 12 h 30, délai de 12 h', '2026-12-22T11:30:00Z', 12, '2026-12-23'],
    ['le 22 décembre à 0 h 30, sans délai', '2026-12-21T23:30:00Z', 0, '2026-12-22'],
  ])('%s : le premier jour proposé a des heures', async (_cas, maintenant, delai, premierJour) => {
    vi.setSystemTime(new Date(maintenant))
    prestation.delai_minimum_heures = delai
    render(<ReserverPage />)
    await screen.findByText('Pose de carrelage')

    const date = document.querySelector<HTMLInputElement>('input[type="date"]')!
    expect(date.min).toBe(premierJour)
    fireEvent.change(date, { target: { value: date.min } })
    expect(screen.getByRole('option', { name: '08:00' })).toBeInTheDocument()
  })
})
