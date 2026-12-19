/**
 * Fiche publique (app/fr/artisan/[id]/page.tsx, servie aussi sous /pt/empresa/ et /pt/profissional/) : le jour choisi
 * dans le calendrier est une date locale à 0 h. Converti par toISOString, il devenait la veille dès que le fuseau du
 * navigateur est en avance sur UTC (France toute l'année, Portugal l'été) : la réservation partait à la veille du jour
 * choisi, et les créneaux déjà pris se cherchaient sur la veille (relevé le 19/12/2026, présent depuis février 2026).
 *
 * Fuseau fixé à Europe/Paris ; date du jour figée au lundi 21 décembre 2026, 8 h.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import ArtisanProfilePage from '@/app/fr/artisan/[id]/page'

const etat = vi.hoisted(() => {
  const ficheId = 'c0a8e2f4-1b3d-4c5e-8f70-9a1b2c3d4e5f'
  return {
    reservations: [] as Record<string, unknown>[],
    envois: [] as Record<string, unknown>[],
    session: {
      access_token: 'jeton',
      user: { id: 'client-1', email: 'marie@exemple.fr', user_metadata: { full_name: 'Marie Dupont', phone: '0612345678' } },
    },
    fiche: {
      id: ficheId, slug: 'plomberie-durand', company_name: 'Plomberie Durand', company_city: 'Marseille',
      categories: ['Plomberie'], rating_avg: 4.8, rating_count: 12, verified: true,
    },
    prestations: [{
      id: 's-facade', artisan_id: ficheId, name: 'Peinture de façade', description: 'Peinture extérieure [unit:m2|min:10|max:20]',
      price_ht: 0, price_ttc: 0, duration_minutes: 60, active: true,
    }],
  }
})

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useParams: () => ({ slug: 'plomberie-durand' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/fr/artisan/plomberie-durand/',
}))

vi.mock('@/lib/i18n/context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/i18n/context')>()),
  useLocale: () => 'fr',
}))

vi.mock('@/lib/supabase', () => {
  const requete = (table: string) => {
    const chaine = {
      select: () => chaine,
      eq: () => chaine,
      in: () => chaine,
      single: async () => ({ data: etat.fiche, error: null }),
      then: (suite: (reponse: unknown) => unknown) =>
        Promise.resolve({ data: table === 'services' ? etat.prestations : [], error: null }).then(suite),
    }
    return chaine
  }
  return {
    supabase: { from: requete, auth: { getSession: async () => ({ data: { session: etat.session } }) } },
  }
})

const json = (corps: unknown) => Promise.resolve({ ok: true, json: async () => corps })
const DISPONIBILITES = [0, 1, 2, 3, 4, 5, 6].flatMap((jour) => ['rdv', 'visite'].map((slot_type) => ({
  day_of_week: jour, is_available: true, start_time: '09:00:00', end_time: '12:00:00', slot_type,
})))

const fuseauInitial = process.env.TZ

beforeEach(() => {
  process.env.TZ = 'Europe/Paris'
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 21, 8, 0)) // lundi 21 décembre 2026, 8 h à Paris
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      etat.envois.push(JSON.parse(String(init.body)))
      return new Promise(() => {})
    }
    if (url.startsWith('/api/availability-services')) return json({ data: {} })
    if (url.startsWith('/api/availability')) return json({ data: DISPONIBILITES })
    if (url.startsWith('/api/bookings')) return json({ data: etat.reservations })
    if (url.startsWith('/api/reviews')) return json({ reviews: [] })
    if (url.startsWith('/api/favorites')) return json({ favorites: [] })
    return new Promise(() => {})
  }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  etat.reservations = []
  etat.envois = []
  if (fuseauInitial === undefined) delete process.env.TZ
  else process.env.TZ = fuseauInitial
})

async function ouvrirLeCalendrier() {
  render(<ArtisanProfilePage />)
  await screen.findByRole('heading', { level: 1, name: 'Plomberie Durand' })
  await screen.findByText("Pas encore d'avis")
  fireEvent.click(screen.getByRole('heading', { name: 'Peinture de façade' }))
  fireEvent.click(screen.getByText('Prendre RDV 📅'))
  fireEvent.click(screen.getByText('✅ Oui, je prends rendez-vous'))
  fireEvent.click(screen.getByRole('button', { name: '22' })) // mardi 22 décembre 2026
}

describe('fiche publique, jour de la réservation dans un fuseau en avance sur UTC (Paris)', () => {
  it('la réservation part au jour choisi, pas à la veille', async () => {
    await ouvrirLeCalendrier()
    fireEvent.click(screen.getByRole('button', { name: '10:00' }))
    fireEvent.change(screen.getByPlaceholderText('Ex: Marie Dupont'), { target: { value: 'Marie Dupont' } })
    fireEvent.change(screen.getByPlaceholderText('06 12 34 56 78'), { target: { value: '0612345678' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByText('Confirmer la réservation'))

    await waitFor(() => expect(etat.envois).toHaveLength(1))
    expect(etat.envois[0]).toMatchObject({ booking_date: '2026-12-22', booking_time: '10:00' })
  })

  it('un créneau déjà réservé ce jour-là est indisponible, et celui de la veille ne déborde pas sur lui', async () => {
    etat.reservations = [
      { booking_date: '2026-12-22', booking_time: '10:00:00', duration_minutes: 60, status: 'confirmed' },
      { booking_date: '2026-12-21', booking_time: '11:00:00', duration_minutes: 60, status: 'confirmed' },
    ]
    await ouvrirLeCalendrier()

    expect(screen.getByRole('button', { name: '10:00' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '11:00' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '09:00' })).toBeEnabled()
  })
})
