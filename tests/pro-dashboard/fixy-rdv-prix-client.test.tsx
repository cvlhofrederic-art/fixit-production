/**
 * Rendez-vous créé par Fixy dans le tableau de bord (app/(commun)/pro/dashboard/page.tsx, rappel onCreateRdv) : il porte le
 * prix que paie le client, comme une demande de la fiche publique (décision de Frédéric du 23/12/2026, lib/prix-client.ts).
 * Il recopiait le catalogue, saisi hors taxe. Banc de la page entière : tests/helpers/tableau-de-bord-pro-simule.ts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { moduleSupabaseSimule, simulerLocation } from '../helpers/simulations-dashboard'
import { creerBancPage, fromSimule, proprietesRecues, reinitialiserBancPage, simulationsDeLaPage } from '../helpers/tableau-de-bord-pro-simule'

const FIXY = 'chat/AiChatBot'
const PRESTATION = { id: 's1', name: 'Pose de prise', description: '[unit:forfait|min:100|max:150]', price_ht: 100, price_ttc: 150, duration_minutes: 60, active: true }
const DEMANDE = { client_name: 'Mme Exemple', date: '2026-12-28', time: '15:00', service_id: 's1', address: '', notes: '' }

const banc = creerBancPage()
const insertions: unknown[] = []
const simulations = simulationsDeLaPage(banc)
const lecture = fromSimule(banc.etat)
simulations['@/lib/supabase'] = () => moduleSupabaseSimule({
  auth: { getSession: banc.getSession, signOut: vi.fn() },
  rappels: banc.rappels,
  from: (table: string) => ({
    ...lecture(table),
    insert: (ligne: unknown) => {
      insertions.push(ligne)
      return { select: () => ({ single: async () => ({ data: null, error: null }) }) }
    },
  }),
})
for (const [chemin, fabrique] of Object.entries(simulations)) vi.doMock(chemin, fabrique)

afterEach(() => {
  cleanup()
  insertions.length = 0
})

describe('rendez-vous créé par Fixy : le prix que lit le client', () => {
  it.each([
    ['artisan sans TVA', 'artisan', { legal_form: 'EI', language: 'fr' }, 100, 150],
    ['artisan en société', 'artisan', { legal_form: 'SARL', language: 'fr' }, 120, 180],
    ['société BTP au Portugal', 'pro_societe', { legal_form: 'Lda', language: 'pt' }, 123, 184.5],
  ])('%s', async (_cas, role, forme, price_ht, price_ttc) => {
    reinitialiserBancPage(banc, { id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', ...forme })
    const lieu = simulerLocation('/fr/pro/dashboard/')
    const { default: TableauDeBord } = await import('@/app/(commun)/pro/dashboard/page')
    const { useServices } = await import('@/hooks/dashboard')
    const { services } = (useServices as unknown as () => { services: unknown[] })()
    services.splice(0, services.length, PRESTATION)
    banc.etat.recherche = 'p=home'
    banc.getSession.mockResolvedValue({ data: { session: { user: { id: 'compte-1', email: 'gerant@example.com', app_metadata: { role }, user_metadata: {} }, access_token: 'jeton' } }, error: null })
    render(<TableauDeBord />)
    await waitFor(() => expect(proprietesRecues(banc.etat, FIXY)).toBeDefined())
    const creerRdv = proprietesRecues(banc.etat, FIXY)!.onCreateRdv as (demande: typeof DEMANDE) => Promise<void>
    await act(() => creerRdv(DEMANDE))
    expect(insertions).toEqual([expect.objectContaining({ service_id: 's1', price_ht, price_ttc })])
    lieu.restaurer()
  }, 60_000)
})
