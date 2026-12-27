// tests/api/marketplace-btp-filtre-type.test.ts
//
// GET /api/marketplace-btp — filtre « type » de la liste publique (test d'intrusion simulé du 18/12/2026, constat F9).
// La valeur entrait telle quelle dans un filtre .or() de la requête faite avec la clé service, sur une route publique :
// une virgule y ajoutait ses propres conditions, une parenthèse cassait la requête. Seules les deux valeurs de l'écran
// passent (MarketplaceProBTPSection : « Vente », « Location ») ; toute autre valeur est refusée (400) avant toute lecture.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxSupabase } from '../helpers/faux-supabase-marches'

const h = vi.hoisted(() => ({ base: null as null | FauxSupabase }))

vi.mock('@supabase/supabase-js', async () => {
  const { creerFauxSupabase } = await import('../helpers/faux-supabase-marches')
  h.base = creerFauxSupabase()
  return { createClient: () => (h.base as FauxSupabase).client }
})
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())

const { GET } = await import('@/app/api/marketplace-btp/route')

const base = () => h.base as FauxSupabase
const lister = (parametres: string) => GET(new NextRequest(`https://vitfix.io/api/marketplace-btp${parametres}`))
/** Filtres .or() posés sur les lectures des annonces (le faux les journalise en ['or', filtre, undefined]). */
const filtresOr = () =>
  base().sur('marketplace_listings').flatMap(a => a.filtres.filter(([op]) => op === 'or').map(([, filtre]) => filtre))

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://projet.supabase.test')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'cle-publique-de-test')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'cle-service-de-test')
  base().vider()
  base().repondre = () => ({ data: [{ id: 'annonce-1', title: 'Mini-pelle 2,5 t', type_annonce: 'vente' }], error: null })
})
afterEach(() => { vi.unstubAllEnvs() })

describe('GET /api/marketplace-btp — filtre type de la liste publique', () => {
  it.each(['vente', 'location'])('type=%s : annonces de ce type et « vente ou location », comme avant', async (type) => {
    const res = await lister(`?type=${type}`)
    expect(res.status).toBe(200)
    expect((await res.json()).listings).toHaveLength(1)
    expect(filtresOr()).toEqual([`type_annonce.eq.${type},type_annonce.eq.vente_location`])
  })

  it('sans type, ou type vide : aucun filtre .or(), comme avant', async () => {
    expect((await lister('')).status).toBe(200)
    expect((await lister('?type=')).status).toBe(200)
    expect(base().sur('marketplace_listings')).toHaveLength(2)
    expect(filtresOr()).toEqual([])
  })

  it.each([
    'vente,id.not.is.null', // virgule : une condition de plus, toujours vraie
    'location)', // parenthèse : groupe fermé trop tôt
    'vente.or(id.not.is.null)',
    '"vente"',
    'vente%',
    'achat',
    'VENTE',
  ])('type=%s : 400 avant toute lecture, rien n’entre dans le filtre', async (type) => {
    const res = await lister(`?type=${encodeURIComponent(type)}`)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Données invalides' })
    expect(base().sur('marketplace_listings')).toHaveLength(0)
  })
})
