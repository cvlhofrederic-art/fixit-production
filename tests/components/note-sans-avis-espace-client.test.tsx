/**
 * Professionnel sans aucun avis, écrans vus par le client (26/12/2026) : la page de confirmation et la comparaison de devis
 * lui prêtaient « 5.0 », le simulateur écrivait un « 0 » isolé à la place de la note, et les réservations du tableau de bord
 * affichaient une note que personne n'a donnée. Avec des avis, rien ne change. Données fictives.
 */
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const etat = vi.hoisted(() => ({ artisan: {} as object }))
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('id=reservation-1'),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/',
}))
vi.mock('@/lib/realtime-reconnect', () => ({ subscribeWithReconnect: vi.fn() }))
vi.mock('@/lib/supabase', () => {
  const requete = { select: () => requete, eq: () => requete, single: async () => ({ data: etat.artisan, error: null }) }
  return {
    supabase: {
      auth: { getUser: async () => ({ data: { user: null } }) },
      from: () => requete,
      channel: () => ({ on: () => ({}) }),
      removeChannel: vi.fn(),
    },
  }
})

import PageConfirmation from '@/app/(commun)/confirmation/page'
import SimulateurDevisClient from '@/app/fr/simulateur-devis/SimulateurDevisClient'
import ClientBookingsSection from '@/components/client-dashboard/pages/ClientBookingsSection'
import ClientDocumentsSection from '@/components/client-dashboard/pages/ClientDocumentsSection'
import { LanguageProvider } from '@/lib/i18n/context'

const LOCALES = ['fr', 'pt'] as const
const VIDE = { fr: "Pas encore d'avis", pt: 'Ainda sem avaliações' }
const NOTE = { company_name: 'Atelier Noté', categories: ['Peinture'], rating_avg: 4.8, rating_count: 12 }
const SANS_AVIS: Array<[string, object]> = [
  ['valeurs par défaut de la base', { rating_avg: 0, rating_count: 0 }],
  ['une note sans aucun avis', { rating_avg: 4.9, rating_count: 0 }],
]
const texte = () => document.body.textContent ?? ''
const etoiles = () => document.querySelectorAll('.lucide-star').length

afterEach(() => vi.unstubAllGlobals())

describe.each(LOCALES)('page de confirmation sous la locale %s', (locale) => {
  async function afficher(artisan: object) {
    etat.artisan = artisan
    const reservation = { id: 'reservation-1', status: 'pending', booking_date: '2026-12-23', booking_time: '10:00:00', artisan_id: 'artisan-1' }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ json: async () => ({ data: url.startsWith('/api/booking-detail') ? reservation : [] }) })))
    render(<LanguageProvider initialLocale={locale}><PageConfirmation /></LanguageProvider>)
    await screen.findByRole('heading', { level: 3, name: 'Atelier Noté' }, { timeout: 5000 })
  }

  it.each(SANS_AVIS)('sans avis (%s) : le texte, ni note ni étoile', async (_cas, note) => {
    await afficher({ ...NOTE, ...note })
    expect(screen.getByText(VIDE[locale])).toBeInTheDocument()
    expect(etoiles()).toBe(0)
    expect(texte()).not.toMatch(/[0-5]\.\d/)
  })

  it('avec des avis : inchangé', async () => {
    await afficher(NOTE)
    expect(texte()).toContain(`4.8(12 ${locale === 'pt' ? 'avaliações' : 'avis'})`)
    expect(etoiles()).toBe(1)
    expect(screen.queryByText(VIDE[locale])).toBeNull()
  })
})

const reservation = (artisan: object) => ({
  id: 'reservation-1', booking_date: '2026-12-20', booking_time: '10:00', status: 'completed', address: '', notes: '', price_ttc: 0,
  duration_minutes: 60, artisan_id: 'artisan-1', services: { name: 'Peinture' }, profiles_artisan: { ...NOTE, ...artisan },
})
const cle = (valeur: string) => valeur

describe.each(LOCALES)('comparaison de devis du tableau de bord client sous la locale %s', (locale) => {
  it('« Note artisan » : le texte sans avis, la note sinon', () => {
    const devis = (id: string, artisan: object) => ({ id, type: 'devis_sent', metadata: { docNumber: id }, booking: reservation(artisan) })
    const documents = [devis('D-1', SANS_AVIS[0][1]), devis('D-2', SANS_AVIS[1][1]), devis('D-3', {})]
    const props = { documents, documentsLoading: false, bookings: [], locale, t: cle, formatDateLocal: cle }
    render(<ClientDocumentsSection {...(props as unknown as ComponentProps<typeof ClientDocumentsSection>)} />)
    fireEvent.click(screen.getByRole('button', { name: /⚖️/ }))
    for (const carte of document.querySelectorAll('.border-l-4')) fireEvent.click(carte)

    const ligne = screen.getByRole('row', { name: /^(Note artisan|Nota artesão)/ })
    expect(Array.from(ligne.children, (cellule) => cellule.textContent).slice(1)).toEqual([VIDE[locale], VIDE[locale], '⭐ 4.8'])
  })
})

describe('réservations du tableau de bord client', () => {
  function afficher(artisan: object) {
    const props = {
      activeTab: 'past', upcomingBookings: [], pastBookings: [reservation(artisan)], ratings: {}, favoris: [], unreadCounts: {}, locale: 'fr',
      t: cle, getStatusBadge: () => null, formatPrice: String, formatDateLocal: cle, getPonctualiteScore: () => null,
    }
    render(<LanguageProvider initialLocale="fr"><ClientBookingsSection {...(props as unknown as ComponentProps<typeof ClientBookingsSection>)} /></LanguageProvider>)
    return screen.getByText('Atelier Noté').parentElement!
  }

  it.each(SANS_AVIS)('sans avis (%s) : aucune note', (_cas, note) => {
    expect(afficher(note).textContent).toBe('Atelier Noté')
  })

  it('avec des avis : inchangé', () => {
    const ligne = afficher({})
    expect(ligne).toHaveTextContent('Atelier Noté4.8')
    expect(ligne.querySelectorAll('.lucide-star')).toHaveLength(1)
  })
})

/** Recherche dans le simulateur de devis, jusqu'à l'affichage du professionnel que la route simulée renvoie. */
async function simuler(route: string, professionnel: object, nom: string) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => ({ artisans: url.startsWith(route) ? [professionnel] : [] }) })))
  const { container } = render(<SimulateurDevisClient />)
  fireEvent.change(container.querySelector('textarea')!, { target: { value: "J'ai une fuite d'eau" } })
  fireEvent.click(screen.getByRole('button', { name: /Trouver/ }))
  return screen.findByText(nom, {}, { timeout: 5000 })
}

describe('artisans proposés par le simulateur de devis', () => {
  async function ligneDeNote(note: object) {
    const artisan = { ...NOTE, ...note, id: 'a-1', slug: 'atelier-note', prices: [], city: 'Marseille', source: 'registered' }
    await simuler('/api/simulateur-artisans', artisan, 'Atelier Noté')
    return screen.getByText('📍 Marseille').parentElement!.textContent
  }

  it.each(SANS_AVIS)('sans avis (%s) : aucune note, pas même un « 0 » isolé', async (_cas, note) => {
    expect(await ligneDeNote(note)).toBe('📍 Marseille')
  })

  it('avec des avis : inchangé', async () => {
    expect(await ligneDeNote({})).toBe('★ 4.8(12)📍 Marseille')
  })
})

describe('professionnels du catalogue, montrés quand aucun artisan inscrit ne répond', () => {
  async function carte(google_note: number | null) {
    const professionnel = { id: 'c-1', nom_entreprise: 'Atelier Catalogue', metier: 'Plombier', ville: 'Marseille', google_note, google_avis: 12 }
    return (await simuler('/api/artisans-catalogue', professionnel, 'Atelier Catalogue')).parentElement!.textContent
  }

  it.each([0, null])('note Google %s : aucune note, pas même un « 0 » isolé', async (note) => {
    expect(await carte(note)).toBe('Atelier CataloguePlombier · Marseille')
  })

  it('avec une note Google : inchangé', async () => {
    expect(await carte(4.7)).toBe('Atelier CataloguePlombier · Marseille★ 4.7 (12)')
  })
})
