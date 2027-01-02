// tests/api/marches-alertes.test.ts — POST /api/marches : alerte « Nouveau marché » aux entreprises de la zone (26/12/2026).
// Elle portait l'identifiant de la fiche ; la cloche lit celui du compte (artisan_notifications.artisan_id = auth.uid()),
// personne ne la voyait, et elle ne visait que l'abonnement « artisan_pro », qu'aucun compte ne porte. Même défaut sur une offre de sous-traitance : tests/api/marches-sous-traitance.test.ts.

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxSupabase } from '../helpers/faux-supabase-marches'

const h = vi.hoisted(() => ({ base: null as null | FauxSupabase }))
vi.mock('@/lib/supabase-server', async () => {
  const { creerFauxSupabase } = await import('../helpers/faux-supabase-marches')
  h.base = creerFauxSupabase()
  return { supabaseAdmin: h.base.client }
})
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())

const { POST } = await import('@/app/api/marches/route')
const { logger } = await import('@/lib/logger')
const { checkRateLimit } = await import('@/lib/rate-limit')

let refusDesAlertes: { message: string } | null = null
beforeEach(() => {
  const base = h.base as FauxSupabase
  base.vider()
  refusDesAlertes = null
  vi.mocked(logger.error).mockClear()
  vi.mocked(checkRateLimit).mockClear()
  const voisine = { latitude: 43.3, longitude: 5.4, zone_radius_km: 30, marches_categories: null }
  base.repondre = ({ table, operation }) => {
    if (table === 'marches') return { data: { id: 'marche-1' }, error: null }
    if (table === 'profiles_artisan' && operation === 'select') {
      return { data: [{ ...voisine, id: 'fiche-1', user_id: 'compte-1' }, { ...voisine, id: 'fiche-2', user_id: null }, { ...voisine, id: 'fiche-3', user_id: 'compte-3', language: 'pt', latitude: 43.4 }], error: null }
    }
    return { data: null, error: table === 'artisan_notifications' ? refusDesAlertes : null }
  }
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ features: [{ geometry: { coordinates: [5.37, 43.29] } }] }))))
})
afterEach(() => { vi.unstubAllGlobals() })

const publier = (surcharge: Record<string, string> = {}) =>
  POST(new NextRequest('https://vitfix.io/api/marches', {
    method: 'POST',
    body: JSON.stringify({
      publisher_name: 'Cliente Exemplo', publisher_email: 'cliente@example.com', title: 'Peinture de deux chambres',
      description: 'Deux chambres à repeindre, murs et plafonds.', category: 'pintura', location_city: 'Marseille', deadline: '2099-12-31', ...surcharge,
    }),
  }))

it('un marché publié prévient les entreprises de la zone sous leur compte, dans la langue de leur fiche', async () => {
  const base = h.base as FauxSupabase
  expect((await publier()).status).toBe(201)
  const alerte = { type: 'marche_new', read: false }
  expect(base.sur('artisan_notifications', 'insert').map(({ donnees }) => donnees)).toEqual([[
    { ...alerte, artisan_id: 'compte-1', title: 'Nouveau marché dans votre zone', body: 'Un appel d\'offres (Peinture) à environ 3 km correspond à votre profil.' },
    { ...alerte, artisan_id: 'compte-3', title: 'Nova oportunidade na sua zona', body: 'Um pedido de orçamento (Pintura) a cerca de 12 km corresponde ao seu perfil.' },
  ]])
  expect(base.sur('marches', 'update').map(({ donnees }) => donnees)).toContainEqual({ matched_artisans: ['compte-1', 'compte-3'] })
})

// Publier ne demande pas de compte : ce texte s'afficherait dans la cloche de toutes les entreprises de la zone.
it('rien de ce que l’auteur a écrit ne passe dans l’alerte', async () => {
  await publier({ title: 'Appelez vite le 00 00', location_city: 'Ville inventée', publisher_name: 'Faux nom' })
  const [{ donnees }] = (h.base as FauxSupabase).sur('artisan_notifications', 'insert')
  expect(JSON.stringify(donnees)).not.toMatch(/Appelez|inventée|Faux nom|repeindre/)
})

it('au-delà de vingt annonces par heure sur tout le site, une annonce est publiée sans prévenir personne', async () => {
  vi.mocked(checkRateLimit).mockImplementation(async (cle) => cle !== 'marches_alertes')
  expect((await publier()).status).toBe(201)
  expect(checkRateLimit).toHaveBeenCalledWith('marches_alertes', 20, 3_600_000)
  expect((h.base as FauxSupabase).sur('artisan_notifications', 'insert')).toHaveLength(0)
  vi.mocked(checkRateLimit).mockImplementation(async () => true)
})

it('toute entreprise qui a activé ses alertes est visée, sans condition d’abonnement', async () => {
  await publier()
  const { filtres } = (h.base as FauxSupabase).sur('profiles_artisan', 'select')[0]
  expect(filtres).toEqual([['eq', 'marches_opt_in', true], ['not', 'latitude', 'is'], ['not', 'longitude', 'is']])
})

it('alertes refusées par la base : le marché reste publié, l’échec est journalisé', async () => {
  refusDesAlertes = { message: 'délai dépassé' }
  expect((await publier()).status).toBe(201)
  expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).toContain('délai dépassé')
})
