/**
 * Espace client, interventions terminées (/{locale}/client/dashboard/) : vraie page, vraies sections, vrais textes.
 * Relevé du 22/12/2026 :
 * - une demande sans montant (« Sur devis », ou quantité non donnée) s'affichait « 0 € » dans le carnet du logement, et
 *   son avis restait fermé pour toujours (« Avis disponible après facturation ») : facturer n'écrit pas ce montant ;
 * - terminée le jour du rendez-vous, elle restait « À venir » jusqu'au lendemain : « Annuler », et aucun avis possible ;
 * - l'avis commencé pour une intervention, puis annulé, se retrouvait dans celui de la suivante ;
 * - un « 0 » isolé suivait le nom d'un pro sans avis et, sur téléphone, l'onglet Messages ;
 * - sous /pt, « Historique » et « Voir tout » restaient en français.
 * Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { RappelAuth } from '../helpers/simulations-dashboard'

const mocks = vi.hoisted(() => ({ rappels: [] as RappelAuth[], order: vi.fn() }))

vi.mock('@/lib/supabase', async () => (await import('../helpers/simulations-dashboard')).moduleSupabaseSimule({
  auth: { getUser: async () => ({ data: { user: { id: 'client-1', email: 'client@example.com', app_metadata: { role: 'client' }, user_metadata: {} } }, error: null }) },
  rappels: mocks.rappels,
  from: () => ({ select: () => ({ eq: () => ({ order: mocks.order }) }) }),
}))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: vi.fn(async () => 'jeton') }))
vi.mock('next/navigation', async () => (await import('../helpers/simulations-dashboard')).moduleNavigationSimule('/fr/client/dashboard/'))
vi.mock('@/components/chat/FixyChatGeneric', () => ({ default: () => null }))

import ClientDashboardPage from '@/app/(commun)/client/dashboard/page'
import { LanguageProvider } from '@/lib/i18n/context'
import { dansLeFuseau } from '../helpers/fuseau'

const intervention = (id: string, prestation: string, montant: number) => ({
  id, booking_date: '2026-09-01', booking_time: '10:00:00', status: 'completed', address: '1 rue du Test', notes: '', duration_minutes: 60,
  price_ht: montant, price_ttc: montant, artisan_id: `pro-${id}`, services: { name: prestation },
  profiles_artisan: { company_name: `Pro ${id}`, rating_avg: 0, rating_count: 0 },
})

// Date figée ; la page puis chaque section se chargent au premier affichage, parfois en plus d'une seconde.
const [HIER, AUJOURDHUI, DEMAIN] = ['2026-12-21', '2026-12-22', '2026-12-23']
const ATTENTE = { timeout: 10_000 }

/** Ouvre la page puis l'historique, et rend la carte de chaque intervention. Un rendez-vous confirmé ce jour reste à venir. */
async function ouvrirHistorique(...interventions: ReturnType<typeof intervention>[]): Promise<HTMLElement[]> {
  const aVenir = { ...intervention('r0', 'Visite', 0), booking_date: AUJOURDHUI, status: 'confirmed' }
  mocks.order.mockResolvedValue({ data: [aVenir, ...interventions], error: null })
  render(<LanguageProvider initialLocale="fr"><ClientDashboardPage /></LanguageProvider>)
  fireEvent.click(await screen.findByRole('button', { name: `Historique (${interventions.length})` }, ATTENTE))
  expect(screen.getByRole('button', { name: 'À venir (1)' })).toBeInTheDocument()
  fireEvent.click(screen.getByText(interventions[0].services.name))
  const titres = await Promise.all(interventions.map((i) => screen.findByRole('heading', { level: 3, name: i.services.name }, ATTENTE)))
  return titres.map((titre) => titre.closest('.rounded-2xl') as HTMLElement)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${AUJOURDHUI}T12:00:00Z`) })
  mocks.rappels.length = 0
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ data: [] })))
  vi.stubGlobal('scrollTo', vi.fn())
})
afterEach(() => { vi.useRealTimers() })

describe('intervention terminée sans montant', () => {
  it('« Sur devis », et l’avis est ouvert comme pour les autres', async () => {
    const [carte] = await ouvrirHistorique(intervention('r1', 'Peinture murs', 0))
    expect(within(carte).getByText('Sur devis')).toBeInTheDocument()
    expect(within(carte).getByRole('button', { name: 'Laisser un avis' })).toBeInTheDocument()
  })

  it.each([
    ['terminée le jour même', 'completed', AUJOURDHUI, 1],
    ['terminée avant sa date', 'completed', DEMAIN, 1],
    ['annulée avant sa date', 'cancelled', DEMAIN, 0],
    ['confirmée, dont le jour est passé', 'confirmed', HIER, 0],
  ])('%s : dans l’historique, sans « Annuler », l’avis ouvert si elle est terminée', async (_cas, status, booking_date, avis) => {
    const [carte] = await ouvrirHistorique({ ...intervention('r1', 'Peinture murs', 0), booking_date, status })
    expect(within(carte).queryAllByRole('button', { name: 'Laisser un avis' })).toHaveLength(avis)
    expect(within(carte).queryByRole('button', { name: 'Annuler' })).toBeNull()
  })

  it('carnet du logement et son export : « Sur devis », un montant connu reste affiché', async () => {
    const copier = vi.fn(async (_texte: string) => {})
    vi.stubGlobal('alert', vi.fn())
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copier } })
    await ouvrirHistorique(intervention('r1', 'Peinture murs', 0), intervention('r2', 'Pose de parquet', 250))
    fireEvent.click(screen.getAllByRole('button', { name: 'Logement' })[0])
    const ligne = async (nom: string) => (await screen.findByRole('heading', { level: 4, name: nom }, ATTENTE)).parentElement
    expect(await ligne('Peinture murs')).toHaveTextContent(/Sur devis$/)
    expect(await ligne('Pose de parquet')).toHaveTextContent(/250 €$/)
    fireEvent.click(screen.getByRole('button', { name: 'Exporter le CIL' }))
    expect(copier.mock.calls[0][0].match(/Montant TTC : .*/g)?.map((l) => l.replaceAll(/\s/g, ' '))).toEqual(['Montant TTC : Sur devis', 'Montant TTC : 250 €'])
  })
})

// La date du jour, lue en UTC, était encore celle de la veille en France entre 0 h et 1 h (2 h l'été) : un rendez-vous de la
// veille restait « À venir » (relevé du 19/12/2026).
describe('à 0 h 30, heure de Paris', () => {
  dansLeFuseau('Europe/Paris')

  it('le rendez-vous de la veille est dans l’historique, sans « Annuler »', async () => {
    vi.setSystemTime(new Date(`${HIER}T23:30:00Z`))
    const [carte] = await ouvrirHistorique({ ...intervention('r1', 'Peinture murs', 0), booking_date: HIER, status: 'confirmed' })
    expect(within(carte).queryByRole('button', { name: 'Annuler' })).toBeNull()
  })
})

it('avis annulé : la fenêtre de l’intervention suivante s’ouvre vide', async () => {
  const [premiere, seconde] = await ouvrirHistorique(intervention('r1', 'Peinture murs', 100), intervention('r2', 'Pose de parquet', 250))
  fireEvent.click(within(premiere).getByRole('button', { name: 'Laisser un avis' }))
  fireEvent.click(screen.getAllByRole('button', { name: '⭐' })[0])
  fireEvent.change(screen.getByPlaceholderText('Décrivez votre expérience...'), { target: { value: 'Jamais venu' } })
  expect(screen.getByText('Très insatisfait')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))

  fireEvent.click(within(seconde).getByRole('button', { name: 'Laisser un avis' }))
  expect(screen.getByPlaceholderText('Décrivez votre expérience...')).toHaveValue('')
  expect(screen.getByText('Très satisfait')).toBeInTheDocument()
})

it('sous /pt, l’accueil nomme l’historique et son lien en portugais', async () => {
  mocks.order.mockResolvedValue({ data: ['r1', 'r2', 'r3', 'r4'].map((id) => intervention(id, `Trabalho ${id}`, 0)), error: null })
  render(<LanguageProvider initialLocale="pt"><ClientDashboardPage /></LanguageProvider>)
  fireEvent.click(await screen.findByRole('button', { name: 'Histórico (4)' }, ATTENTE))
  expect(screen.getByRole('button', { name: 'Ver tudo (4)' })).toBeInTheDocument()
})

it('pro sans avis, aucun message non lu : aucun « 0 » isolé', async () => {
  await ouvrirHistorique(intervention('r1', 'Peinture murs', 100))
  expect(screen.getByText('Pro r1').parentElement).toHaveTextContent(/^Pro r1$/)
  const barre = screen.getByRole('navigation', { name: 'Navigation mobile' })
  expect(within(barre).getByRole('button', { name: 'Messages' })).toHaveTextContent(/^Messages$/)
})
