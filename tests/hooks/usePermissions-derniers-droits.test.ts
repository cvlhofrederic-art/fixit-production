// tests/hooks/usePermissions-derniers-droits.test.ts — menu d'un compte invité BTP quand ses droits ne se relisent pas
// (hooks/usePermissions.ts, 28/11/2026).
//
// Sur un échec de /api/pro/team/permissions?self=true (503 `perimetre_illisible`, coupure réseau), le menu retombait
// sur les défauts du rôle : les rapports que le gérant avait ouverts à un ouvrier disparaissaient, et un écran qu'il
// avait fermé revenait. Il garde désormais les derniers droits connus de CE compte sur ce navigateur
// (localStorage `vitfix_derogations_v1:<userId>`), mémorisés à chaque lecture réussie. Le serveur, lui, applique
// toujours les vrais droits. Comptes et identifiants fictifs.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { Artisan } from '@/lib/types'
import { ALL_PRO_MODULES, getDefaultPermissionsForRole } from '@/lib/permissions'

const h = vi.hoisted(() => ({
  session: null as null | { user: { id: string }; access_token: string },
}))

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: h.session } })) } },
}))

import { derogationsConnues, derogationsValides, usePermissions } from '@/hooks/usePermissions'

const COMPTE = 'aaaaaaaa-0000-4000-8000-000000000001'
const AUTRE_COMPTE = 'aaaaaaaa-0000-4000-8000-000000000002'
const SOCIETE = 'bbbbbbbb-0000-4000-8000-000000000001'
const CLE = `vitfix_derogations_v1:${COMPTE}`
const artisan = { id: 'fiche-societe' } as unknown as Artisan

/** Droits posés par le gérant : les rapports ouverts en lecture, la météo fermée (l'ouvrier a l'inverse par défaut). */
const DEROGATIONS_DU_GERANT = [
  { module_id: 'rapports', access_level: 'READ' },
  { module_id: 'meteo', access_level: 'NONE' },
]
const DEFAUTS_OUVRIER = getDefaultPermissionsForRole('OUVRIER')

let reponse: () => Promise<Response>

/** Ouvrier invité dans la société : rôle et société posés à la connexion, session ouverte. */
function ouvrierConnecte() {
  localStorage.setItem('fixit_pro_team_role', 'OUVRIER')
  localStorage.setItem('fixit_pro_company_id', SOCIETE)
  h.session = { user: { id: COMPTE }, access_token: 'jeton-de-test' }
}

async function menu() {
  const rendu = renderHook(() => usePermissions('pro_societe', artisan))
  await waitFor(() => expect(rendu.result.current.loading).toBe(false))
  return rendu.result.current
}

beforeEach(() => {
  localStorage.clear()
  h.session = null
  reponse = async () => new Response(JSON.stringify({ overrides: [] }), { status: 200 })
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => reponse())
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => { vi.restoreAllMocks() })

describe('usePermissions — derniers droits connus du compte', () => {
  it('route en 503 (perimetre_illisible) : les derniers droits connus, pas les défauts du rôle', async () => {
    ouvrierConnecte()
    localStorage.setItem(CLE, JSON.stringify(DEROGATIONS_DU_GERANT))
    reponse = async () => new Response(JSON.stringify({ error: 'Votre accès…', code: 'perimetre_illisible' }), { status: 503 })

    const { permissions, canAccess } = await menu()

    expect(DEFAUTS_OUVRIER).toMatchObject({ rapports: 'NONE', meteo: 'READ' })
    expect(permissions).toMatchObject({ rapports: 'READ', meteo: 'NONE', pointage: 'READ' })
    expect(canAccess('rapports')).toBe(true)
    expect(canAccess('meteo')).toBe(false)
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/pro/team/permissions?self=true', expect.anything())
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('(503)'))
    // Rien de réécrit sur la foi d'une réponse en échec.
    expect(JSON.parse(localStorage.getItem(CLE) ?? 'null')).toEqual(DEROGATIONS_DU_GERANT)
  })

  it('requête qui lève (réseau coupé) : les derniers droits connus aussi', async () => {
    ouvrierConnecte()
    localStorage.setItem(CLE, JSON.stringify(DEROGATIONS_DU_GERANT))
    reponse = async () => { throw new TypeError('Failed to fetch') }

    const { permissions } = await menu()

    expect(permissions).toMatchObject({ rapports: 'READ', meteo: 'NONE' })
  })

  it('lecture réussie : droits appliqués et mémorisés ; à la panne suivante, ce sont eux qui restent', async () => {
    ouvrierConnecte()
    reponse = async () => new Response(JSON.stringify({ overrides: DEROGATIONS_DU_GERANT }), { status: 200 })

    expect(await menu()).toMatchObject({ permissions: expect.objectContaining({ rapports: 'READ', meteo: 'NONE' }) })
    expect(JSON.parse(localStorage.getItem(CLE) ?? 'null')).toEqual(DEROGATIONS_DU_GERANT)

    reponse = async () => new Response('{}', { status: 503 })
    expect((await menu()).permissions).toMatchObject({ rapports: 'READ', meteo: 'NONE' })
  })

  it('lecture réussie avec une ligne mal formée : elle seule est écartée, les autres droits du gérant restent', async () => {
    ouvrierConnecte()
    const reponseServeur = [...DEROGATIONS_DU_GERANT, { module_id: 'devis', access_level: 'TOUT' }]
    reponse = async () => new Response(JSON.stringify({ overrides: reponseServeur }), { status: 200 })

    expect((await menu()).permissions).toMatchObject({ rapports: 'READ', meteo: 'NONE' })
    expect(JSON.parse(localStorage.getItem(CLE) ?? 'null')).toEqual(DEROGATIONS_DU_GERANT)
  })

  it('lecture réussie sans dérogation (le gérant les a retirées) : défauts du rôle, et la mémoire suit', async () => {
    ouvrierConnecte()
    localStorage.setItem(CLE, JSON.stringify(DEROGATIONS_DU_GERANT))

    expect((await menu()).permissions).toEqual(DEFAUTS_OUVRIER)
    expect(localStorage.getItem(CLE)).toBe('[]')
  })

  it.each([
    ['JSON abîmé', '{pas du json'],
    ['niveau inconnu', JSON.stringify([{ module_id: 'rapports', access_level: 'TOUT' }])],
    ['autre forme', JSON.stringify({ rapports: 'READ' })],
  ])('mémoire abîmée (%s) et route en panne : ignorée, défauts du rôle', async (_cas, brut) => {
    ouvrierConnecte()
    localStorage.setItem(CLE, brut)
    reponse = async () => new Response('{}', { status: 503 })

    expect((await menu()).permissions).toEqual(DEFAUTS_OUVRIER)
  })

  it('droits connus d’un autre compte sur ce navigateur : jamais repris', async () => {
    ouvrierConnecte()
    localStorage.setItem(`vitfix_derogations_v1:${AUTRE_COMPTE}`, JSON.stringify([{ module_id: 'devis', access_level: 'FULL' }]))
    reponse = async () => new Response('{}', { status: 503 })

    expect((await menu()).permissions).toEqual(DEFAUTS_OUVRIER)
  })

  // 26/12/2026 : au rechargement de la page, le rôle arrive après un premier rendu comme artisan, qui déclarait déjà les
  // droits lus. Les défauts du rôle passaient alors pour définitifs, et l'écran ouvert par le gérant renvoyait à l'accueil.
  it('rechargement de la page (artisan, puis société) : jamais de défauts du rôle annoncés comme définitifs', async () => {
    ouvrierConnecte()
    reponse = async () => new Response(JSON.stringify({ overrides: DEROGATIONS_DU_GERANT }), { status: 200 })
    const rendus: Array<{ role: string | null; loading: boolean; rapports: boolean }> = []
    const { rerender, result } = renderHook(({ role }) => {
      const droits = usePermissions(role, artisan)
      rendus.push({ role: droits.proTeamRole, loading: droits.loading, rapports: droits.canAccess('rapports') })
      return droits
    }, { initialProps: { role: 'artisan' } })
    expect(result.current.loading).toBe(false)

    rerender({ role: 'pro_societe' })
    await waitFor(() => expect(result.current).toMatchObject({ loading: false, proTeamRole: 'OUVRIER' }))
    await waitFor(() => expect(result.current.canAccess('rapports')).toBe(true))
    expect(rendus.filter((r) => r.role === 'OUVRIER' && !r.loading && !r.rapports)).toEqual([])
    expect(rendus.some((r) => r.role === 'OUVRIER' && r.loading)).toBe(true)
  })

  it('gérant (aucun rôle d’équipe posé à la connexion) : tout FULL, sans lecture des droits (inchangé)', async () => {
    h.session = { user: { id: SOCIETE }, access_token: 'jeton-de-test' }
    localStorage.setItem(`vitfix_derogations_v1:${SOCIETE}`, JSON.stringify([{ module_id: 'devis', access_level: 'NONE' }]))

    const { permissions, proTeamRole } = await menu()

    expect(proTeamRole).toBe('GERANT')
    expect(permissions).toEqual(Object.fromEntries(ALL_PRO_MODULES.map(m => [m, 'FULL'])))
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })
})

describe('derogationsValides / derogationsConnues', () => {
  it('ne garde une liste que si chaque ligne est bien formée', () => {
    expect(derogationsValides(DEROGATIONS_DU_GERANT)).toEqual(DEROGATIONS_DU_GERANT)
    expect(derogationsValides([{ module_id: 'rapports', access_level: 'READ', autre: 1 }])).toEqual([{ module_id: 'rapports', access_level: 'READ' }])
    expect(derogationsValides([...DEROGATIONS_DU_GERANT, { module_id: 7, access_level: 'READ' }])).toBeNull()
    expect(derogationsValides(null)).toBeNull()
    expect(derogationsValides([])).toEqual([])
  })

  it('rien en mémoire : null ; JSON abîmé : null', () => {
    expect(derogationsConnues(COMPTE)).toBeNull()
    localStorage.setItem(CLE, '[{')
    expect(derogationsConnues(COMPTE)).toBeNull()
  })
})
