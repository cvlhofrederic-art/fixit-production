// @vitest-environment node
// tests/api/pro-permissions-lecture-panne.test.ts — GET /api/pro/team/permissions quand une lecture échoue (28/11/2026).
//
// La route ignorait les erreurs de ses lectures : ligne d'équipe ou dérogations illisibles, `?self=true` répondait
// 200 et une liste vide, et le menu du salarié retombait sur les défauts de son rôle (rapports ouverts par le gérant
// disparus, modules fermés revenus) ; `?member_id=` répondait 404 « Membre introuvable » au gérant, ou 200 et une liste
// vide qu'il pouvait prendre pour « aucune dérogation ». Désormais 503 `perimetre_illisible`, à réessayer. Deux
// rattachements actifs (PGRST116, état durable) gardent la réponse d'avant : 200 et aucune dérogation.
// Comptes et identifiants fictifs.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxBase } from '../helpers/faux-supabase-btp'

const h = vi.hoisted(() => ({
  base: null as unknown as FauxBase,
  user: null as null | { id: string; email?: string; app_metadata?: Record<string, unknown>; user_metadata?: Record<string, unknown> },
}))

vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => h.user))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', async () => {
  const { fauxSupabase } = await import('../helpers/faux-supabase-btp')
  return { supabaseAdmin: { from: (t: string) => fauxSupabase(h.base).from(t) } }
})

const { nouvelleBase, requetes } = await import('../helpers/faux-supabase-btp')
const { GET } = await import('@/app/api/pro/team/permissions/route')

const SOCIETE = '550e8400-e29b-41d4-a716-446655440010'
const AUTRE_SOCIETE = '550e8400-e29b-41d4-a716-446655440020'
const EQUIPE = 'pro_team_members'
const DEROGATIONS = 'pro_role_permissions'
const PANNE = { code: '57014', message: 'canceling statement due to statement timeout' }
let compteur = 0

/**
 * Compte invité de la société sous un identifiant neuf (resolveCompanyId garde 60 s une société lue), sa ligne
 * d'équipe active et la ligne du titulaire. Rend l'identifiant de sa ligne d'équipe.
 */
function invite(role: 'OUVRIER' | 'GERANT'): string {
  const id = `99999999-0000-4000-8000-${String((compteur += 1)).padStart(12, '0')}`
  h.user = { id, email: 'equipa@exemple.test', user_metadata: {}, app_metadata: { role: 'pro_societe', pro_team_role: role, company_id: SOCIETE } }
  h.base.lignes[EQUIPE] = [
    { id: 'ligne-titulaire', company_id: SOCIETE, user_id: SOCIETE, email: 'titulaire@exemple.test', role: 'GERANT', is_active: true },
    { id: `ligne-${id}`, company_id: SOCIETE, user_id: id, email: 'equipa@exemple.test', role, is_active: true },
  ]
  return `ligne-${id}`
}

/** Le gérant titulaire de la société, et un ouvrier de son équipe (rend la ligne de l'ouvrier). */
function gerantTitulaire(): string {
  h.user = { id: SOCIETE, email: 'titulaire@exemple.test', user_metadata: {}, app_metadata: { role: 'pro_societe' } }
  h.base.lignes[EQUIPE] = [
    { id: 'ligne-titulaire', company_id: SOCIETE, user_id: SOCIETE, email: 'titulaire@exemple.test', role: 'GERANT', is_active: true },
    { id: 'ligne-ouvrier', company_id: SOCIETE, user_id: 'compte-ouvrier', email: 'operario@exemple.test', role: 'OUVRIER', is_active: true },
  ]
  return 'ligne-ouvrier'
}

const lire = async (requete: string) => {
  const res = await GET(new NextRequest(`https://vitfix.io/api/pro/team/permissions?${requete}`, { headers: { Authorization: 'Bearer tok' } }))
  return { status: res.status, reessai: res.headers.get('Retry-After'), json: await res.json() as Record<string, unknown> }
}
const PANNE_ATTENDUE = {
  status: 503, reessai: '5', json: { error: expect.stringMatching(/pas pu être vérifié/i), code: 'perimetre_illisible' },
}

// Droits d’un MEMBRE illisibles pour le gérant qui les consulte : ce n’est pas son accès à lui qui est en cause.
const DROITS_ILLISIBLES_ATTENDUS = {
  status: 503, reessai: '5', json: { error: expect.stringMatching(/droits de l.équipe n.ont pas pu être lus/i), code: 'droits_equipe_illisibles' },
}

beforeEach(() => { h.base = nouvelleBase() })

describe('GET /api/pro/team/permissions?self=true — droits du compte connecté', () => {
  it('sa ligne d’équipe illisible : 503 à réessayer, jamais « aucune dérogation » (200, liste vide)', async () => {
    invite('OUVRIER')
    h.base.erreurs.push({ table: EQUIPE, operation: 'select', erreur: PANNE, siFiltre: 'user_id' })

    expect(await lire('self=true')).toEqual(PANNE_ATTENDUE)
    expect(requetes(h.base, DEROGATIONS)).toHaveLength(0)
  })

  it('ses dérogations illisibles : 503, pas les défauts du rôle', async () => {
    const saLigne = invite('OUVRIER')
    h.base.lignes[DEROGATIONS] = [{ member_id: saLigne, company_id: SOCIETE, module_id: 'rapports', access_level: 'READ' }]
    h.base.erreurs.push({ table: DEROGATIONS, operation: 'select', erreur: PANNE })

    expect(await lire('self=true')).toEqual(PANNE_ATTENDUE)
  })

  it('deux rattachements actifs (PGRST116) : la réponse d’avant, 200 et aucune dérogation', async () => {
    const saLigne = invite('OUVRIER')
    h.base.lignes[EQUIPE].push({ id: 'ligne-doublon', company_id: AUTRE_SOCIETE, user_id: h.user?.id, email: 'equipa@exemple.test', role: 'OUVRIER', is_active: true })
    h.base.lignes[DEROGATIONS] = [{ member_id: saLigne, company_id: SOCIETE, module_id: 'rapports', access_level: 'READ' }]

    expect(await lire('self=true')).toEqual({ status: 200, reessai: null, json: { overrides: [] } })
    expect(requetes(h.base, DEROGATIONS)).toHaveLength(0)
  })

  it('sans panne : ses dérogations, bornées à sa société (inchangé)', async () => {
    const saLigne = invite('OUVRIER')
    h.base.lignes[DEROGATIONS] = [
      { member_id: saLigne, company_id: SOCIETE, module_id: 'rapports', access_level: 'READ' },
      { member_id: saLigne, company_id: AUTRE_SOCIETE, module_id: 'devis', access_level: 'FULL' },
    ]

    const { status, json } = await lire('self=true')
    expect(status).toBe(200)
    expect(json.overrides).toEqual([expect.objectContaining({ module_id: 'rapports', access_level: 'READ' })])
  })

  it('sans ligne d’équipe active : 200 et aucune dérogation (inchangé)', async () => {
    invite('OUVRIER')
    h.base.lignes[EQUIPE] = h.base.lignes[EQUIPE].map(l => ({ ...l, is_active: false }))

    expect(await lire('self=true')).toEqual({ status: 200, reessai: null, json: { overrides: [] } })
  })
})

describe('GET /api/pro/team/permissions?member_id= — dérogations d’un membre de l’équipe', () => {
  it('co-gérant invité, sa propre ligne illisible : 503, pas « Membre introuvable » (404)', async () => {
    invite('GERANT')
    h.base.erreurs.push({ table: EQUIPE, operation: 'select', erreur: PANNE, siFiltre: 'user_id' })

    expect(await lire('member_id=ligne-titulaire')).toEqual(PANNE_ATTENDUE)
    expect(requetes(h.base, DEROGATIONS)).toHaveLength(0)
  })

  it('co-gérant invité, panne passagère : la relecture retrouve la société, les dérogations du membre', async () => {
    invite('GERANT')
    h.base.lignes[DEROGATIONS] = [{ member_id: 'ligne-titulaire', company_id: SOCIETE, module_id: 'rapports', access_level: 'READ' }]
    h.base.erreurs.push({ table: EQUIPE, operation: 'select', erreur: PANNE, siFiltre: 'user_id', fois: 1 })

    const { status, json } = await lire('member_id=ligne-titulaire')
    expect(status).toBe(200)
    expect(json.overrides).toEqual([expect.objectContaining({ module_id: 'rapports', access_level: 'READ' })])
  })

  it('gérant, ligne du membre illisible : 503 « droits de l’équipe illisibles », pas « Membre introuvable » (404)', async () => {
    const membre = gerantTitulaire()
    h.base.erreurs.push({ table: EQUIPE, operation: 'select', erreur: PANNE, siFiltre: 'id' })

    expect(await lire(`member_id=${membre}`)).toEqual(DROITS_ILLISIBLES_ATTENDUS)
    expect(requetes(h.base, DEROGATIONS)).toHaveLength(0)
  })

  it('gérant, dérogations du membre illisibles : 503 « droits de l’équipe illisibles », pas une liste vide prise pour « aucune dérogation »', async () => {
    const membre = gerantTitulaire()
    h.base.lignes[DEROGATIONS] = [{ member_id: membre, company_id: SOCIETE, module_id: 'rapports', access_level: 'READ' }]
    h.base.erreurs.push({ table: DEROGATIONS, operation: 'select', erreur: PANNE })

    expect(await lire(`member_id=${membre}`)).toEqual(DROITS_ILLISIBLES_ATTENDUS)
  })

  it('sans panne : les dérogations du membre ; membre d’une autre société : 404 (inchangé)', async () => {
    const membre = gerantTitulaire()
    h.base.lignes[EQUIPE].push({ id: 'ligne-ailleurs', company_id: AUTRE_SOCIETE, user_id: 'compte-ailleurs', email: 'outro@exemple.test', role: 'OUVRIER', is_active: true })
    h.base.lignes[DEROGATIONS] = [
      { member_id: membre, company_id: SOCIETE, module_id: 'rapports', access_level: 'READ' },
      { member_id: 'ligne-ailleurs', company_id: AUTRE_SOCIETE, module_id: 'devis', access_level: 'FULL' },
    ]

    const { status, json } = await lire(`member_id=${membre}`)
    expect(status).toBe(200)
    expect(json.overrides).toEqual([expect.objectContaining({ module_id: 'rapports', access_level: 'READ' })])
    expect(await lire('member_id=ligne-ailleurs')).toEqual({ status: 404, reessai: null, json: { error: 'Membre introuvable' } })
  })
})
