// @vitest-environment node
// tests/api/syndic-missions-hors-module.test.ts — /api/syndic/missions ne lit, ne crée, ne modifie ni ne supprime un
// ordre de service du module judiciaire (décision du 18/12/2026). Faux PostgREST : les filtres sont réellement
// appliqués et chaque écriture se vérifie par l'état des lignes après l'appel, pas par la réponse.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxPostgrest } from '../helpers/faux-postgrest'
import { creerFauxPostgrest } from '../helpers/faux-postgrest'
import {
  AUTRE_CABINET, CABINET, COLONNES_SYNDIC_MISSIONS, DESCRIPTION_MODULE, ID_AUTRE_CABINET, ID_COPRO, ID_MODULE, ID_NULLE, MARQUE, missionsDuJeu,
} from '../helpers/jeu-ordres-module'

const h = vi.hoisted(() => ({ base: null as FauxPostgrest | null }))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => true),
  getClientIP: vi.fn(() => '127.0.0.1'),
  rateLimitResponse: vi.fn(() => Response.json({ error: 'rate' }, { status: 429 })),
}))
vi.mock('@/lib/auth-helpers', () => ({
  getAuthUser: vi.fn(async () => ({ id: CABINET, email: 'gestionnaire@example.com', app_metadata: { role: 'syndic' }, user_metadata: {} })),
  isSyndicRole: vi.fn(() => true),
  resolveCabinetId: vi.fn(async () => CABINET),
}))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: (table: string) => h.base?.from(table) } }))

const { GET, POST, PATCH, DELETE } = await import('@/app/api/syndic/missions/route')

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

const ligne = (id: string) => missions().find((m) => m.id === id)
const ID_INCONNU = 'a0000000-0000-4000-8000-00000000ffff'

describe('GET /api/syndic/missions — sans les ordres du module', () => {
  it('rend les missions sans rôle et celles d’un autre rôle, pas l’ordre du module', async () => {
    const res = await GET(requete('GET'))
    expect(res.status).toBe(200)
    const { missions: rendues } = await res.json() as { missions: Array<{ id: string; description: string }> }
    expect(rendues.map((m) => m.id)).toEqual([ID_COPRO, ID_NULLE])
    expect(JSON.stringify(rendues)).not.toContain(DESCRIPTION_MODULE)
  })

  it('l’ordre du module n’apparaît dans aucune page, et ne prend la place d’aucune mission', async () => {
    const pages: string[][] = []
    for (const page of [1, 2, 3]) {
      const res = await GET(requete('GET', undefined, `?per_page=1&page=${page}`))
      pages.push(((await res.json()) as { missions: Array<{ id: string }> }).missions.map((m) => m.id))
    }
    expect(pages).toEqual([[ID_COPRO], [ID_NULLE], []])
  })

  it('le filtre est la constante, mot pour mot', async () => {
    await GET(requete('GET'))
    expect(base().requetes.at(-1)?.ou).toEqual([`demandeur_role.is.null,demandeur_role.neq.${MARQUE}`])
  })
})

describe('PATCH /api/syndic/missions — un ordre du module ne se modifie pas d’ici', () => {
  it('404 sur l’ordre du module, ligne identique champ par champ', async () => {
    const avant = { ...ligne(ID_MODULE) }
    const res = await PATCH(requete('PATCH', { id: ID_MODULE, statut: 'annulee', description: 'Modifiée', artisan: 'Autre' }))
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'Mission introuvable' })
    expect(ligne(ID_MODULE)).toEqual(avant)
  })

  it('200 sur une mission sans rôle : la ligne est modifiée', async () => {
    const res = await PATCH(requete('PATCH', { id: ID_NULLE, statut: 'en_cours' }))
    expect(res.status).toBe(200)
    expect((await res.json()).mission).toMatchObject({ id: ID_NULLE, statut: 'en_cours' })
    expect(ligne(ID_NULLE)?.statut).toBe('en_cours')
  })

  it('404 sur un identifiant inconnu ou sur la mission d’un autre cabinet, rien n’est modifié', async () => {
    const avant = JSON.stringify(missions())
    for (const id of [ID_INCONNU, ID_AUTRE_CABINET]) {
      const res = await PATCH(requete('PATCH', { id, statut: 'annulee' }))
      expect(res.status, id).toBe(404)
    }
    expect(JSON.stringify(missions())).toBe(avant)
    expect(ligne(ID_AUTRE_CABINET)?.cabinet_id).toBe(AUTRE_CABINET)
  })
})

describe('DELETE /api/syndic/missions — un ordre du module ne se supprime pas d’ici', () => {
  it('404 sur l’ordre du module, ligne toujours présente', async () => {
    const res = await DELETE(requete('DELETE', undefined, `?id=${ID_MODULE}`))
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'Mission introuvable' })
    expect(missions()).toHaveLength(4)
    expect(ligne(ID_MODULE)?.description).toBe(DESCRIPTION_MODULE)
  })

  it('200 sur une mission sans rôle : la ligne est absente', async () => {
    const res = await DELETE(requete('DELETE', undefined, `?id=${ID_NULLE}`))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true })
    expect(missions().map((m) => m.id)).toEqual([ID_COPRO, ID_MODULE, ID_AUTRE_CABINET])
  })

  it('404 sur un identifiant inconnu', async () => {
    const res = await DELETE(requete('DELETE', undefined, `?id=${ID_INCONNU}`))
    expect(res.status).toBe(404)
    expect(missions()).toHaveLength(4)
  })
})
