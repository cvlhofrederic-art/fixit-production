/**
 * Écran mobile du pro (app/(commun)/pro/mobile/page.tsx), suivi GPS partagé avec le client (constat F23 du test
 * d'intrusion simulé du 18/12/2026).
 *
 * Le jeton du lien public de suivi est tiré par crypto.getRandomValues (128 bits, lib/security/tracking-token.ts) : la
 * lecture publique GET /api/tracking/[token] rend pendant 24 h le nom de l'artisan, l'adresse et la position. Les
 * écritures de la session portent le jeton de session du compte (Authorization: Bearer) : sans lui,
 * /api/tracking/update et DELETE /api/tracking/[token] répondaient 401 et rien n'était enregistré. Page entière ; la
 * section Accueil, chargée à la demande, est remplacée par deux boutons simulés qui reçoivent les mêmes props.
 * Chaque test arrête le suivi qu'il démarre : la minuterie d'envoi (30 s) ne lui survit pas.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TRACKING_TOKEN_PATTERN } from '@/lib/security/tracking-token'

const m = vi.hoisted(() => ({
  fiche: { id: 'fiche-artisan', user_id: 'compte-artisan', company_name: 'Atelier Test' },
  rdv: { id: 'rdv-1', notes: 'Client: Jean Exemple', address: '1 rue de l’Exemple', services: { name: 'Dépannage' } },
}))

// Client Supabase : session du compte (jeton de session « jeton-de-session »), lecture de la fiche et des prestations.
vi.mock('@/lib/supabase', () => {
  const canal = { on: () => canal }
  const lecture = (table: string) => Object.assign(Promise.resolve({ data: [], error: null }), {
    single: async () => ({ data: table === 'profiles_artisan' ? { ...m.fiche } : null, error: null }),
  })
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { user: { id: m.fiche.user_id }, access_token: 'jeton-de-session' } } }) },
      channel: () => canal,
      removeChannel: () => undefined,
      from: (table: string) => ({ select: () => ({ eq: () => lecture(table) }) }),
    },
  }
})
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (cle: string) => cle, locale: 'fr' }) }))
vi.mock('@/lib/bookings-fetch', () => ({ fetchAllBookings: async () => ({ data: [] }) }))
vi.mock('@/lib/realtime-reconnect', () => ({ subscribeWithReconnect: () => undefined }))
// Sections chargées à la demande : seule l'Accueil (qui reçoit startTracking et stopTracking) est rendue, réduite à
// deux boutons pour le rendez-vous m.rdv et au jeton du suivi en cours.
vi.mock('next/dynamic', async () => {
  const { createElement, Fragment } = await import('react')
  type Props = { startTracking?: (rdv: unknown) => void; stopTracking?: (id: string) => void; activeTrackings?: Record<string, string> }
  return {
    default: () => function SectionReduite(props: Props) {
      const { startTracking, stopTracking } = props
      if (!startTracking || !stopTracking) return null
      return createElement(Fragment, null,
        createElement('button', { type: 'button', onClick: () => startTracking(m.rdv) }, 'Démarrer le suivi'),
        createElement('button', { type: 'button', onClick: () => stopTracking(m.rdv.id) }, 'Arrêter le suivi'),
        createElement('output', { 'data-testid': 'jeton-suivi' }, props.activeTrackings?.[m.rdv.id] ?? ''),
      )
    },
  }
})

import MobileDashboard from '@/app/(commun)/pro/mobile/page'

/** Préfixe des routes, lu comme la page (NEXT_PUBLIC_API_URL, vide sur le web). */
const API = process.env.NEXT_PUBLIC_API_URL ?? ''

/** Requêtes de la page (disponibilités, notifications, suivi) : réponses vides, réussies. */
const requetes = vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>(async () => ({
  ok: true, status: 200, json: async () => ({ data: [] }),
}))
const appelsSuivi = () => requetes.mock.calls.filter(([url]) => String(url).includes('/api/tracking/'))
const corpsDe = (init?: RequestInit) => JSON.parse(String(init?.body)) as Record<string, unknown>

/** Position fournie par le navigateur, ou refus de la géolocalisation. */
function geolocalisation(position: { latitude: number; longitude: number } | null) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (ok: (p: unknown) => void, ko: (e: unknown) => void) =>
        position ? ok({ coords: position }) : ko({ code: 1, message: 'refusée' }),
    },
  })
}

/** Ouvre l'écran sur l'Accueil (module « GPS Tracking » activé), démarre le suivi du rendez-vous, attend l'envoi. */
async function demarrerSuivi(): Promise<void> {
  render(<MobileDashboard />)
  fireEvent.click(await screen.findByRole('button', { name: 'Démarrer le suivi' }, { timeout: 5000 }))
  await waitFor(() => expect(appelsSuivi()).toHaveLength(1))
}

/** Arrête le suivi (et sa minuterie), attend la requête de suppression : la n-ième requête de suivi. */
async function arreterSuivi(n: number) {
  fireEvent.click(screen.getByRole('button', { name: 'Arrêter le suivi' }))
  await waitFor(() => expect(appelsSuivi()).toHaveLength(n))
  return appelsSuivi()[n - 1]
}

beforeEach(() => {
  requetes.mockClear()
  vi.stubGlobal('fetch', requetes)
  localStorage.setItem(`fixit_modules_artisan_${m.fiche.id}`, JSON.stringify({ gps_tracking: true }))
  geolocalisation({ latitude: 48.85, longitude: 2.35 })
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  Reflect.deleteProperty(navigator, 'geolocation')
})

describe('écran mobile : suivi GPS, jeton du lien à 128 bits et écritures authentifiées', () => {
  it('démarrage : POST /api/tracking/update avec le jeton de session, jeton du lien au format émis', async () => {
    await demarrerSuivi()

    const [url, init] = appelsSuivi()[0]
    expect(url).toBe(`${API}/api/tracking/update`)
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jeton-de-session' },
    })
    const corps = corpsDe(init)
    expect(corps.token).toMatch(TRACKING_TOKEN_PATTERN)
    expect(corps).toMatchObject({ lat: 48.85, lng: 2.35, status: 'en_route', missionAdresse: m.rdv.address })
    expect(screen.getByTestId('jeton-suivi')).toHaveTextContent(String(corps.token))

    await arreterSuivi(2)
  })

  it('sans géolocalisation : la session est écrite sans coordonnées, avec le jeton de session', async () => {
    geolocalisation(null)
    await demarrerSuivi()

    const [url, init] = appelsSuivi()[0]
    expect(url).toBe(`${API}/api/tracking/update`)
    expect(init).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer jeton-de-session' } })
    expect(corpsDe(init)).toMatchObject({ lat: null, lng: null, status: 'en_route' })
    expect(corpsDe(init).token).toMatch(TRACKING_TOKEN_PATTERN)

    await arreterSuivi(2)
  })

  it('arrêt : DELETE /api/tracking/{jeton} avec le jeton de session ; un nouveau suivi tire un autre jeton', async () => {
    await demarrerSuivi()
    const premier = String(corpsDe(appelsSuivi()[0][1]).token)

    const [url, init] = await arreterSuivi(2)
    expect(url).toBe(`${API}/api/tracking/${premier}`)
    expect(init).toMatchObject({ method: 'DELETE', headers: { Authorization: 'Bearer jeton-de-session' } })
    await waitFor(() => expect(screen.getByTestId('jeton-suivi')).toHaveTextContent(''))

    fireEvent.click(screen.getByRole('button', { name: 'Démarrer le suivi' }))
    await waitFor(() => expect(appelsSuivi()).toHaveLength(3))
    const second = String(corpsDe(appelsSuivi()[2][1]).token)
    expect(second).toMatch(TRACKING_TOKEN_PATTERN)
    expect(second).not.toBe(premier)

    const [urlFin] = await arreterSuivi(4)
    expect(urlFin).toBe(`${API}/api/tracking/${second}`)
  })
})
