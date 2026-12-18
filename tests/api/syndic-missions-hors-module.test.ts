// @vitest-environment node
// tests/api/syndic-missions-hors-module.test.ts — /api/syndic/missions ne lit, ne crée, ne modifie ni ne supprime un
// ordre de service du module judiciaire (décision du 18/12/2026). Faux PostgREST : les filtres sont réellement
// appliqués et chaque écriture se vérifie par l'état des lignes après l'appel, pas par la réponse.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxPostgrest } from '../helpers/faux-postgrest'
import { creerFauxPostgrest } from '../helpers/faux-postgrest'
import { CABINET, COLONNES_SYNDIC_MISSIONS, MARQUE, missionsDuJeu } from '../helpers/jeu-ordres-module'

const h = vi.hoisted(() => ({ base: null as FauxPostgrest | null }))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => true),
  getClientIP: vi.fn(() => '127.0.0.1'),
  rateLimitResponse: vi.fn(() => Response.json({ error: 'rate' }, { status: 429 })),
}))
vi.mock('@/lib/auth-helpers', () => ({
  getAuthUser: vi.fn(async () => ({ id: CABINET, email: 'gestionnaire@exemple.fr', app_metadata: { role: 'syndic' }, user_metadata: {} })),
  isSyndicRole: vi.fn(() => true),
  resolveCabinetId: vi.fn(async () => CABINET),
}))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: (table: string) => h.base?.from(table) } }))

const { POST } = await import('@/app/api/syndic/missions/route')

const URL_ROUTE = 'https://vitfix.test/api/syndic/missions'
const base = () => h.base as FauxPostgrest
const missions = () => base().tables.syndic_missions

const requete = (methode: string, corps?: unknown, suffixe = '') =>
  new NextRequest(URL_ROUTE + suffixe, {
    method: methode,
    headers: { Authorization: 'Bearer jeton', 'Content-Type': 'application/json' },
    ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
  })

beforeEach(() => {
  h.base = creerFauxPostgrest({ syndic_missions: COLONNES_SYNDIC_MISSIONS })
  missions().push(...missionsDuJeu())
})

describe('POST /api/syndic/missions — la marque du module est réservée', () => {
  it('400 avec la marque, aucune ligne ajoutée', async () => {
    for (const demandeurRole of [MARQUE, ` ${MARQUE} `, 'Administrateur_Judiciaire']) {
      const res = await POST(requete('POST', { immeuble: 'Résidence Les Tilleuls', description: 'Essai', demandeurRole }))
      expect(res.status, demandeurRole).toBe(400)
      expect((await res.json()).error).toBe('Données invalides')
    }
    expect(missions()).toHaveLength(4)
    expect(base().requetes.filter((r) => r.operation === 'insert')).toEqual([])
  })

  it('200 avec un autre rôle : la mission est créée avec ce rôle', async () => {
    const res = await POST(requete('POST', { immeuble: 'Résidence Les Tilleuls', description: 'Essai', demandeurRole: 'coproprio' }))
    expect(res.status).toBe(200)
    expect(missions()).toHaveLength(5)
    expect(missions()[4]).toMatchObject({ cabinet_id: CABINET, description: 'Essai', demandeur_role: 'coproprio' })
  })
})
