/**
 * Réservation directe (app/fr/reserver/page.tsx, servie aussi sous /pt) : « Total TTC » suivait le prix du catalogue, hors
 * taxe chez un professionnel qui facture la TVA, et la demande partait à ce montant. Le client lit et envoie maintenant
 * ce qu'il paiera (décision de Frédéric du 23/12/2026, lib/prix-client.ts). Comme PostgREST, le client Supabase simulé
 * ne rend que les colonnes demandées.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import PageReserver from '@/app/fr/reserver/page'

const etat = vi.hoisted(() => ({ locale: 'fr', fiche: {} as Record<string, unknown> }))
const PRESTATION = { id: 's1', name: 'Pose de parquet', description: '[unit:forfait|min:100|max:150]', price_ht: 100, price_ttc: 150, duration_minutes: 60 }

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('artisan=fiche-1&service=s1'),
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('@/lib/supabase', () => {
  const lire = (table: string, colonnes: string) => {
    if (table === 'services') return PRESTATION
    if (table !== 'profiles_artisan') return null
    return Object.fromEntries(colonnes.split(', ').map((colonne) => [colonne, etat.fiche[colonne]]))
  }
  return {
    supabase: {
      auth: {
        getUser: async () => ({ data: { user: { id: 'client-1', email: 'client@exemple.test' } } }),
        getSession: async () => ({ data: { session: { access_token: 'jeton' } } }),
      },
      from: (table: string) => ({
        select: (colonnes: string) => ({ eq: () => ({ single: async () => ({ data: lire(table, colonnes) }) }) }),
      }),
    },
  }
})

const envoi = vi.fn(async (_url: string, _requete: { body: string }) => ({ ok: true, json: async () => ({ data: { id: 'reservation-1' } }) }))

beforeEach(() => {
  envoi.mockClear()
  vi.stubGlobal('fetch', envoi)
})
afterEach(() => vi.unstubAllGlobals())

it.each([
  ['société en France', 'fr', { legal_form: 'SARL', language: 'fr' }, 'Total TTC180 €', 120, 180],
  ['société au Portugal', 'pt', { legal_form: 'Lda', language: 'pt' }, 'Total c/ IVA184,50 €', 123, 184.5],
  ['sans TVA', 'fr', { legal_form: 'EI', language: 'fr' }, 'Total TTC150 €', 100, 150],
])('réservation directe, professionnel : %s', async (_cas, locale, fiche, total, price_ht, price_ttc) => {
  etat.locale = locale
  etat.fiche = { id: 'fiche-1', company_name: 'Atelier Exemple', ...fiche }
  render(<PageReserver />)
  await screen.findByText('Pose de parquet')
  expect(document.body.textContent?.replaceAll('\u00a0', ' ')).toContain(total)
  fireEvent.submit(document.querySelector('form')!)
  await waitFor(() => expect(envoi).toHaveBeenCalledTimes(1))
  expect(JSON.parse(envoi.mock.calls[0][1].body)).toMatchObject({ service_id: 's1', price_ht, price_ttc })
})
