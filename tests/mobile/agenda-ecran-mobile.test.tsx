/**
 * Écran mobile du pro (app/(commun)/pro/mobile/page.tsx, que l'appli Vitfix Pro affiche aussi), agenda en France. La grille
 * du mois, construite à 0 h locale, était lue en UTC : toucher « 22 » choisissait le 21 et montrait les rendez-vous de la
 * veille, et le jour en cours était marqué un jour trop tard (relevé du 19/12/2026). Mêmes dates décalées avec les flèches
 * au passage à l'heure d'été et, entre 0 h et 1 h, pour les rendez-vous du jour et du lendemain.
 * Page entière ; l'accueil, chargé à la demande, est réduit aux deux listes qu'il reçoit. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { creerBancEcranMobile, simulationsEcranMobile } from '../helpers/ecran-mobile-simule'
import { dansLeFuseau } from '../helpers/fuseau'

type Rdv = { id: string }

function AccueilReduit({ todayBookings, tomorrowBookings }: { todayBookings?: Rdv[]; tomorrowBookings?: Rdv[] }) {
  if (!todayBookings || !tomorrowBookings) return null
  return <p>Aujourd’hui : {todayBookings.map((r) => r.id).join()} ; demain : {tomorrowBookings.map((r) => r.id).join()}</p>
}

const rdv = (jour: string) => ({ id: jour, booking_date: jour, booking_time: '10:00:00', status: 'confirmed', notes: `Client: Client du ${jour.slice(8)}` })
const simulations = {
  ...simulationsEcranMobile(creerBancEcranMobile(), AccueilReduit),
  '@/lib/bookings-fetch': () => ({ fetchAllBookings: async () => ({ data: ['2026-12-21', '2026-12-22', '2026-12-23'].map(rdv) }) }),
}
for (const [chemin, fabrique] of Object.entries(simulations)) vi.doMock(chemin, fabrique)

const toucher = (nom: string) => fireEvent.click(screen.getByRole('button', { name: nom }))

/** Ouvre l'écran à l'instant donné, puis l'agenda ; rend le texte de l'accueil. */
async function ouvrirAgenda(maintenant: string): Promise<string | null> {
  vi.setSystemTime(new Date(maintenant))
  const { default: MobileDashboard } = await import('@/app/(commun)/pro/mobile/page')
  render(<MobileDashboard />)
  const accueil = (await screen.findByText(/^Aujourd’hui/, {}, { timeout: 10_000 })).textContent
  toucher('📅mob.nav.agenda')
  return accueil
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  // Disponibilités, prestations par jour, notifications : réponses vides.
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ data: [] })))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('agenda de l’écran mobile, heure de Paris', () => {
  dansLeFuseau('Europe/Paris')

  it('toucher « 22 » montre le 22 et ses rendez-vous ; le jour en cours est marqué sur sa propre case', async () => {
    await ouvrirAgenda('2026-12-15T12:00:00Z')
    toucher('22')
    expect(screen.getByText('mardi 22 décembre')).toBeInTheDocument()
    expect(screen.getByText('Client du 22')).toBeInTheDocument()
    expect(screen.queryByText('Client du 21')).toBeNull()
    expect(screen.getByRole('button', { name: '15' })).toHaveClass('bg-amber-50')
    expect(screen.getByRole('button', { name: '16' })).not.toHaveClass('bg-amber-50')
  })

  it('flèches du mois au passage à l’heure d’été : du 1er mars au 1er avril, et retour', async () => {
    await ouvrirAgenda('2026-03-01T12:00:00Z')
    toucher('▶')
    expect(screen.getByText('avril 2026')).toBeInTheDocument()
    expect(screen.getByText('mercredi 1 avril')).toBeInTheDocument()
    toucher('◀')
    expect(screen.getByText('dimanche 1 mars')).toBeInTheDocument()
  })

  it('le 22 à 0 h 30 : rendez-vous du 22 et du 23 à l’accueil, agenda ouvert sur le 22, marqué jour en cours', async () => {
    expect(await ouvrirAgenda('2026-12-21T23:30:00Z')).toBe('Aujourd’hui : 2026-12-22 ; demain : 2026-12-23')
    expect(screen.getByText('mardi 22 décembre')).toBeInTheDocument()
    toucher('23')
    expect(screen.getByRole('button', { name: '22' })).toHaveClass('bg-amber-50')
  })
})

// À l'ouest de Greenwich, c'est la relecture d'une date en UTC qui donne la veille.
describe('agenda de l’écran mobile, aux Açores (UTC-1)', () => {
  dansLeFuseau('Atlantic/Azores')

  it('ouvert le 1er décembre : le bon jour, le bon mois, les flèches gardent le 1er, et la carte d’un rendez-vous dit sa date', async () => {
    await ouvrirAgenda('2026-12-01T12:00:00Z')
    expect(screen.getByText('décembre 2026')).toBeInTheDocument()
    expect(screen.getByText('mardi 1 décembre')).toBeInTheDocument()
    toucher('▶')
    expect(screen.getByText('vendredi 1 janvier')).toBeInTheDocument()
    toucher('◀')
    expect(screen.getByText('mardi 1 décembre')).toBeInTheDocument()
    toucher('22')
    expect(screen.getByText('mar. 22 déc. · 10:00')).toBeInTheDocument()
  })
})
