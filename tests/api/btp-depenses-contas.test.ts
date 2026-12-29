// @vitest-environment node
// tests/api/btp-depenses-contas.test.ts — GET /api/btp : les contas rattachées à une obra comptent dans ses dépenses
// (décision du 06/12/2026, lib/btp/contas-obra.ts). Une conta n'est jamais recopiée dans depenses_btp : la lecture des
// dépenses l'ajoute, marquée `origine: 'conta'`, hors IVA récupérable selon le pays de la fiche de la société. Obras,
// Rentabilidade, Contabilidade IA et Contabilidade › Despesas lisent cette même liste. Faux Supabase, données inventées.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxBase, Ligne } from '../helpers/faux-supabase-btp'

const h = vi.hoisted(() => ({
  base: null as unknown as FauxBase,
  user: null as null | { id: string; email?: string; app_metadata?: Record<string, unknown> },
}))

vi.mock('@/lib/auth-helpers', async (io) => (await import('../helpers/mocks-routes-api')).authHelpersReels(io, () => h.user))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/mocks-routes-api')).rateLimitPermissif())
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/supabase-server', async () => {
  const { fauxSupabase } = await import('../helpers/faux-supabase-btp')
  return { supabaseAdmin: { from: (t: string) => fauxSupabase(h.base).from(t) } }
})

const { GET } = await import('@/app/api/btp/route')
const { nouvelleBase, requetes } = await import('../helpers/faux-supabase-btp')

const SOCIETE = '550e8400-e29b-41d4-a716-446655440000'
const AUTRE = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const OBRA = 'aaaaaaaa-0000-4000-8000-000000000001'
const OBRA_2 = 'aaaaaaaa-0000-4000-8000-000000000002'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>
const lire = async (query: string) => {
  const res = await GET(new NextRequest(`https://vitfix.io/api/btp${query}`, { headers: { Authorization: 'Bearer tok' } }))
  return { status: res.status, json: await res.json() as Json }
}

let rang = 0
/** Conta en base ; le faux Supabase ne trie pas : chaque test les pose dans l'ordre de la base (date la plus récente d'abord). */
const conta = (champs: Ligne = {}): Ligne => {
  rang += 1
  return {
    id: `c0ffee00-0000-4000-8000-${String(rang).padStart(12, '0')}`, owner_id: SOCIETE, auteur_id: SOCIETE, membre_id: null,
    nom_employe: 'João Silva', date_depense: '2026-12-03', categorie: 'materiaux', valeur: 123, fournisseur: 'Leroy Merlin',
    description: null, chantier_id: OBRA, paye_par: 'societe', rembourse_le: null, created_at: '2026-12-03T10:00:00Z', ...champs,
  }
}

const gerant = () => { h.user = { id: SOCIETE, email: 'patrao@exemple.test', app_metadata: { role: 'pro_societe' } } }

beforeEach(() => {
  gerant()
  h.base = nouvelleBase({
    profiles_artisan: [{ user_id: SOCIETE, language: 'pt', company_name: 'Construções Teste' }],
    depenses_btp: [
      { id: 'd1', owner_id: SOCIETE, chantier_id: OBRA, category: 'materiaux', amount: 200, label: 'Cimento', date: '2026-12-05' },
      { id: 'd2', owner_id: SOCIETE, chantier_id: OBRA, category: 'location', amount: 80, label: 'Andaime', date: '2026-11-20' },
    ],
    contas_btp: [],
    pro_team_members: [],
    pro_role_permissions: [],
  })
})

describe('GET /api/btp?table=depenses — les contas d’obra s’ajoutent, hors IVA récupérable', () => {
  it('société portugaise : materiais à 23 %, gasóleo à 50 %, portagens en entier ; sans obra ou d’une autre société : rien', async () => {
    h.base.lignes.contas_btp = [
      conta({ date_depense: '2026-12-04', categorie: 'carburant', fournisseur: 'Galp' }),
      conta({ date_depense: '2026-12-03' }),
      conta({ date_depense: '2026-12-03', categorie: 'peage', valeur: 2.35, fournisseur: null }),
      conta({ date_depense: '2026-12-02', chantier_id: null, categorie: 'repas' }),
      conta({ owner_id: AUTRE, date_depense: '2026-12-01' }),
    ]
    const { status, json } = await lire('?table=depenses')
    expect(status).toBe(200)
    const liste = json.depenses as Json[]
    expect(liste.map(d => [d.id.startsWith('conta:') ? 'conta' : d.id, d.category, d.amount, d.date])).toEqual([
      ['d1', 'materiaux', 200, '2026-12-05'],
      ['conta', 'carburant', 111.5, '2026-12-04'],
      ['conta', 'materiaux', 100, '2026-12-03'],
      ['conta', 'peage', 2.35, '2026-12-03'],
      ['d2', 'location', 80, '2026-11-20'],
    ])
    expect(liste[1]).toMatchObject({ origine: 'conta', employe: 'João Silva', valeur_paga: 123, label: 'Galp', chantier_id: OBRA, notes: null })
    expect(liste[3].label).toBe('Portagens')
    // Seules les contas rattachées à une obra sont lues, et seulement celles de la société.
    expect(requetes(h.base, 'contas_btp', 'select')[0]).toMatchObject({ filtres: { owner_id: SOCIETE }, nonNul: ['chantier_id'] })
    expect(json.plafondsAtteints).toBeUndefined()
    // Rien n'est écrit : la conta n'est jamais recopiée dans depenses_btp.
    expect(h.base.journal.filter(e => e.operation !== 'select')).toEqual([])
  })

  it('société française : carburant à 80 % de 20 %, matériaux à 20 %', async () => {
    h.base.lignes.profiles_artisan = [{ user_id: SOCIETE, language: 'fr' }]
    h.base.lignes.contas_btp = [conta({ categorie: 'carburant', valeur: 120 }), conta({ valeur: 120 })]
    const { json } = await lire('?table=depenses')
    expect((json.depenses as Json[]).filter(d => d.origine === 'conta').map(d => d.amount)).toEqual([104, 100])
  })

  it('fiche de la société absente ou en double : valeur payée en entier (prudence)', async () => {
    h.base.lignes.contas_btp = [conta()]
    h.base.lignes.profiles_artisan = []
    expect(((await lire('?table=depenses')).json.depenses as Json[]).find(d => d.origine === 'conta')!.amount).toBe(123)
    h.base.lignes.profiles_artisan = [{ user_id: SOCIETE, language: 'pt' }, { user_id: SOCIETE, language: 'pt' }]
    expect(((await lire('?table=depenses')).json.depenses as Json[]).find(d => d.origine === 'conta')!.amount).toBe(123)
  })

  it('une obra demandée (chantier_id) : ses contas seulement', async () => {
    h.base.lignes.contas_btp = [conta({ chantier_id: OBRA_2 }), conta()]
    const { json } = await lire(`?table=depenses&chantier_id=${OBRA}`)
    expect((json.depenses as Json[]).filter(d => d.origine === 'conta').map(d => d.chantier_id)).toEqual([OBRA])
    expect(requetes(h.base, 'contas_btp', 'select')[0].filtres).toMatchObject({ owner_id: SOCIETE, chantier_id: OBRA })
  })

  it('table=all : les contas d’obra sont dans les dépenses', async () => {
    h.base.lignes.contas_btp = [conta()]
    const { status, json } = await lire('?table=all')
    expect(status).toBe(200)
    expect((json.depenses as Json[]).map(d => d.origine ?? 'saisie')).toEqual(['saisie', 'conta', 'saisie'])
  })

  it('migration des contas non appliquée : les dépenses seules, sans erreur', async () => {
    h.base.erreurs.push({ table: 'contas_btp', operation: 'select', erreur: { code: 'PGRST205', message: 'Could not find the table' } })
    const { status, json } = await lire('?table=depenses')
    expect(status).toBe(200)
    expect((json.depenses as Json[]).map(d => d.id)).toEqual(['d1', 'd2'])
  })

  it('contas illisibles (panne) : 500, jamais une liste de dépenses amputée sans le dire', async () => {
    h.base.erreurs.push({ table: 'contas_btp', operation: 'select', erreur: { code: '57014', message: 'canceling statement due to statement timeout' } })
    expect((await lire('?table=depenses')).status).toBe(500)
  })

  it('plus de 1000 contas d’obra : lues par pages de 1000 (PostgREST n’en rend pas plus), toutes comptées', async () => {
    h.base.maxLignes = 1000
    h.base.lignes.contas_btp = Array.from({ length: 1500 }, () => conta({ valeur: 1, categorie: 'peage' }))
    const { json } = await lire('?table=depenses')
    expect((json.depenses as Json[]).filter(d => d.origine === 'conta')).toHaveLength(1500)
    expect(json.plafondsAtteints).toBeUndefined()
    expect(requetes(h.base, 'contas_btp', 'select').map(r => r.plage)).toEqual([[0, 999], [1000, 1999]])
  })

  it('conta reprise par la page suivante (une écriture a décalé la liste) : comptée une seule fois', async () => {
    h.base.maxLignes = 1000
    const lignes = Array.from({ length: 1200 }, () => conta({ valeur: 1, categorie: 'peage' }))
    lignes[1000] = { ...lignes[999] }
    h.base.lignes.contas_btp = lignes
    const { json } = await lire('?table=depenses')
    expect((json.depenses as Json[]).filter(d => d.origine === 'conta')).toHaveLength(1199)
  })

  it('dépenses coupées à 500 : aucune conta plus ancienne que la 500e dépense (la liste reste « les plus récentes »)', async () => {
    h.base.lignes.depenses_btp = Array.from({ length: 501 }, (_, i) => ({
      id: `d${i}`, owner_id: SOCIETE, chantier_id: OBRA, category: 'materiaux', amount: 1, date: i < 500 ? '2026-12-01' : '2026-01-01',
    }))
    h.base.lignes.contas_btp = [conta({ date_depense: '2026-12-02' }), conta({ date_depense: '2026-06-01' })]
    const { json } = await lire('?table=depenses')
    expect((json.depenses as Json[]).filter(d => d.origine === 'conta').map(d => d.date)).toEqual(['2026-12-02'])
    expect(json.plafondsAtteints).toEqual({ depenses: 500 })
  })

  it('aucune conta d’obra : ni la fiche ni les réglages de la société ne sont lus', async () => {
    await lire('?table=depenses')
    expect(requetes(h.base, 'contas_btp')).toHaveLength(1)
    expect(requetes(h.base, 'profiles_artisan')).toEqual([])
    expect(requetes(h.base, 'settings_btp')).toEqual([])
  })

  it('au-delà de 5000 contas d’obra : la liste des dépenses est dite incomplète', async () => {
    h.base.maxLignes = 1000
    h.base.lignes.contas_btp = Array.from({ length: 5001 }, () => conta({ valeur: 1, categorie: 'peage' }))
    const { json } = await lire('?table=depenses')
    expect((json.depenses as Json[]).filter(d => d.origine === 'conta')).toHaveLength(5000)
    expect(json.plafondsAtteints).toEqual({ depenses: 5000 })
    expect(requetes(h.base, 'contas_btp', 'select').at(-1)!.plage).toEqual([5000, 5000])
  })

  it('société en franchise (isenção do art. 53.º) : aucune IVA récupérable, la valeur payée compte en entier', async () => {
    h.base.lignes.settings_btp = [{ owner_id: SOCIETE, regime_tva: 'franchise' }]
    h.base.lignes.contas_btp = [conta({ categorie: 'carburant' }), conta()]
    const { json } = await lire('?table=depenses')
    expect((json.depenses as Json[]).filter(d => d.origine === 'conta').map(d => d.amount)).toEqual([123, 123])
  })

  it('comptable à qui le gérant a fermé le détail des contas (Contas en Lecture) : montants seulement, sans nom', async () => {
    const userId = '99999999-0000-4000-8000-000000000003'
    const ligneEquipe = '99999999-0000-4000-8000-000000000004'
    h.user = { id: userId, email: 'contabilista@exemple.test', app_metadata: { role: 'pro_societe', pro_team_role: 'COMPTABLE', company_id: SOCIETE } }
    h.base.lignes.pro_team_members = [{ id: ligneEquipe, user_id: userId, company_id: SOCIETE, is_active: true }]
    h.base.lignes.pro_role_permissions = [{ member_id: ligneEquipe, company_id: SOCIETE, module_id: 'contas', access_level: 'READ' }]
    h.base.lignes.contas_btp = [conta({ description: 'Cimento cola' })]
    const { status, json } = await lire('?table=depenses')
    expect(status).toBe(200)
    const daConta = (json.depenses as Json[]).find(d => d.origine === 'conta')!
    expect(daConta).toMatchObject({ amount: 100, label: 'Materiais', employe: '' })
    expect(JSON.stringify(json)).not.toMatch(/João|Leroy|Cimento cola/)
    // Contas en Complet (défaut du comptable) : le détail revient.
    h.base.lignes.pro_role_permissions = []
    expect(((await lire('?table=depenses')).json.depenses as Json[]).find(d => d.origine === 'conta')).toMatchObject({ employe: 'João Silva', label: 'Leroy Merlin' })
  })

  it('compte artisan (pas de module Contas) : ses dépenses seules, aucune lecture des contas', async () => {
    h.user = { id: SOCIETE, email: 'artisan@exemple.test', app_metadata: { role: 'artisan' } }
    h.base.lignes.contas_btp = [conta()]
    const { status, json } = await lire('?table=depenses')
    expect(status).toBe(200)
    expect((json.depenses as Json[]).map(d => d.id)).toEqual(['d1', 'd2'])
    expect(requetes(h.base, 'contas_btp')).toEqual([])
  })

  it('compte sans accès aux dépenses (salarié de terrain) : ni dépenses ni contas lues', async () => {
    const userId = '99999999-0000-4000-8000-000000000001'
    const ligneEquipe = '99999999-0000-4000-8000-000000000002'
    h.user = { id: userId, email: 'joao@exemple.test', app_metadata: { role: 'pro_societe', pro_team_role: 'OUVRIER', company_id: SOCIETE } }
    h.base.lignes.pro_team_members = [{ id: ligneEquipe, user_id: userId, company_id: SOCIETE, is_active: true }]
    h.base.lignes.contas_btp = [conta()]
    const { status, json } = await lire('?table=depenses')
    expect(status).toBe(200)
    expect(json.depenses).toEqual([])
    expect(json.restreint).toBe(true)
    expect(requetes(h.base, 'contas_btp')).toEqual([])
  })
})
