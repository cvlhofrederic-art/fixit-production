// tests/lib/btp-agents-lecture-contexte.test.ts
//
// Lecture en base du contexte des agents IA BTP (lib/btp/agents/lecture-contexte.ts), sur un faux Supabase qui
// enregistre chaque requête : toutes filtrées sur la société du compte (owner_id), aucune pour une liste que les
// droits du compte ne montrent pas en entier, une erreur de la base lue comme « indisponible » (jamais comme vide),
// la fiche de la société illisible sans bloquer la réponse, et le co-gérant invité traité comme le gérant.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PerimetreBtp } from '@/lib/btp/perimetre-compte'
import { getEffectivePermissions } from '@/lib/permissions'

vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }))

import { lireContexteAgentBtp } from '@/lib/btp/agents/lecture-contexte'
import { logger } from '@/lib/logger'

interface Requete { table: string; colonnes?: string; filtres: Array<[string, string, unknown]>; tri?: string; limite?: number }

/** Faux client : rend `donnees[table]` (ou l'erreur de `erreurs[table]`) et garde chaque requête faite. */
function fauxSupabase(donnees: Record<string, unknown[]>, erreurs: Record<string, { code: string }> = {}) {
  const requetes: Requete[] = []
  const client = {
    from(table: string) {
      const requete: Requete = { table, filtres: [] }
      requetes.push(requete)
      const resultat = () => (erreurs[table] ? { data: null, error: erreurs[table] } : { data: donnees[table] ?? [], error: null })
      const constructeur = {
        select(colonnes: string) { requete.colonnes = colonnes; return constructeur },
        eq(colonne: string, valeur: unknown) { requete.filtres.push(['eq', colonne, valeur]); return constructeur },
        gte(colonne: string, valeur: unknown) { requete.filtres.push(['gte', colonne, valeur]); return constructeur },
        order(colonne: string) { requete.tri = colonne; return constructeur },
        limit(n: number) { requete.limite = n; return constructeur },
        maybeSingle: async () => {
          const r = resultat()
          return { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error }
        },
        then(resoudre: (r: unknown) => unknown, rejeter?: (e: unknown) => unknown) {
          return Promise.resolve(resultat()).then(resoudre, rejeter)
        },
      }
      return constructeur
    },
  }
  return { admin: client as unknown as SupabaseClient, requetes }
}

const titulaire: PerimetreBtp = { societeId: 'societe-1', titulaire: true, roleEquipe: null, permissions: {}, email: 'g@exemple.fr' }
const AUJOURDHUI = '2026-11-28'

beforeEach(() => vi.mocked(logger.warn).mockClear())

describe('lecture du contexte d’un agent BTP', () => {
  it('chaque liste de l’agent est lue sur la société du compte, et elle seule', async () => {
    const { admin, requetes } = fauxSupabase({
      profiles_artisan: [{ company_name: 'BTP Test', legal_form: 'SARL' }],
      chantiers_btp: [{ id: 'c1', titre: 'Villa', statut: 'En cours' }],
    })
    const ctx = await lireContexteAgentBtp({ admin, perimetre: titulaire, agent: 'fixy', aujourdhui: AUJOURDHUI })
    const tables = requetes.map((r) => r.table).sort((a, b) => a.localeCompare(b))
    expect(tables).toEqual(['chantiers_btp', 'depenses_btp', 'equipes_btp', 'membres_btp', 'pointages_btp', 'profiles_artisan', 'rapports_btp'])
    for (const r of requetes.filter((q) => q.table !== 'profiles_artisan')) {
      expect(r.filtres, r.table).toContainEqual(['eq', 'owner_id', 'societe-1'])
    }
    expect(requetes.find((r) => r.table === 'profiles_artisan')?.filtres).toEqual([['eq', 'user_id', 'societe-1']])
    // Pointages : les 30 derniers jours seulement.
    expect(requetes.find((r) => r.table === 'pointages_btp')?.filtres).toContainEqual(['gte', 'date', '2026-10-29'])
    // Une ligne de plus que le plafond (200 chantiers, comme GET /api/btp) pour savoir si la liste est coupée.
    expect(requetes.find((r) => r.table === 'chantiers_btp')?.limite).toBe(201)
    expect(ctx.societe).toEqual({ nom: 'BTP Test', formeJuridique: 'SARL' })
    expect(ctx.chantiers).toMatchObject({ etat: 'ok', coupee: false })
    expect(ctx.sousCompte).toBe(false)
    expect(ctx.peutCreerChantier).toBe(true)
  })

  it('comptable (droits par défaut) : chantiers et équipes non lus en base, dépenses lues ; pas de création', async () => {
    const comptable: PerimetreBtp = {
      societeId: 'societe-1', titulaire: false, roleEquipe: 'COMPTABLE', email: 'c@exemple.fr',
      permissions: getEffectivePermissions('COMPTABLE', []),
    }
    const { admin, requetes } = fauxSupabase({})
    const ctx = await lireContexteAgentBtp({ admin, perimetre: comptable, agent: 'lea', aujourdhui: AUJOURDHUI })
    const tables = new Set(requetes.map((r) => r.table))
    expect(tables.has('chantiers_btp')).toBe(false)
    expect(tables.has('depenses_btp')).toBe(true)
    expect(ctx.chantiers).toEqual({ etat: 'inaccessible' })
    expect(ctx.depenses?.etat).toBe('ok')
    expect(ctx.sousCompte).toBe(true)
    expect(ctx.peutCreerChantier).toBe(false)
  })

  it('co-gérant invité (rôle GERANT) : tout est lu, et il n’est pas présenté comme un compte limité', async () => {
    const coGerant: PerimetreBtp = {
      societeId: 'societe-1', titulaire: false, roleEquipe: 'GERANT', email: 'h@exemple.fr',
      permissions: getEffectivePermissions('GERANT', []),
    }
    const { admin, requetes } = fauxSupabase({})
    const ctx = await lireContexteAgentBtp({ admin, perimetre: coGerant, agent: 'fixy', aujourdhui: AUJOURDHUI })
    expect(requetes.map((r) => r.table)).toContain('chantiers_btp')
    expect(ctx.sousCompte).toBe(false)
    expect(ctx.peutCreerChantier).toBe(true)
  })

  it('erreur de la base : liste « indisponible », jamais vide ; fiche de la société illisible : réponse sans le nom', async () => {
    const { admin } = fauxSupabase({}, { chantiers_btp: { code: '57014' }, profiles_artisan: { code: '42703' } })
    const ctx = await lireContexteAgentBtp({ admin, perimetre: titulaire, agent: 'tempo', aujourdhui: AUJOURDHUI })
    expect(ctx.chantiers).toEqual({ etat: 'indisponible' })
    expect(ctx.membres?.etat).toBe('ok')
    expect(ctx.societe).toEqual({})
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith('[btp-agent] fiche de la société illisible', { code: '42703' })
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith('[btp-agent] lecture du contexte en échec', { source: 'chantiers_btp', code: '57014' })
  })

  it('liste plus longue que le plafond : marquée coupée, plafond respecté', async () => {
    const rapports = Array.from({ length: 13 }, (_, i) => ({ id: `r${i}`, titre: `Rapport ${i}` }))
    const { admin } = fauxSupabase({ rapports_btp: rapports })
    const ctx = await lireContexteAgentBtp({ admin, perimetre: titulaire, agent: 'fixy', aujourdhui: AUJOURDHUI })
    expect(ctx.rapports).toMatchObject({ etat: 'ok', coupee: true })
    expect(ctx.rapports?.etat === 'ok' && ctx.rapports.lignes).toHaveLength(12)
  })
})
