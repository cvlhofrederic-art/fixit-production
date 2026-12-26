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

interface Requete {
  table: string; colonnes?: string; filtres: Array<[string, string, unknown]>; tri?: string; limite?: number; plage?: [number, number]
}

/** Faux client : rend `donnees[table]` (ou l'erreur de `erreurs[table]`) et garde chaque requête faite. */
function fauxSupabase(donnees: Record<string, unknown[]>, erreurs: Record<string, { code: string }> = {}) {
  const requetes: Requete[] = []
  const client = {
    from(table: string) {
      const requete: Requete = { table, filtres: [] }
      requetes.push(requete)
      const lignes = () => (requete.plage ? (donnees[table] ?? []).slice(requete.plage[0], requete.plage[1] + 1) : donnees[table] ?? [])
      const resultat = () => (erreurs[table] ? { data: null, error: erreurs[table] } : { data: lignes(), error: null })
      const constructeur = {
        select(colonnes: string) { requete.colonnes = colonnes; return constructeur },
        eq(colonne: string, valeur: unknown) { requete.filtres.push(['eq', colonne, valeur]); return constructeur },
        gte(colonne: string, valeur: unknown) { requete.filtres.push(['gte', colonne, valeur]); return constructeur },
        not(colonne: string, operateur: string, valeur: unknown) { requete.filtres.push(['not', colonne, `${operateur}.${String(valeur)}`]); return constructeur },
        range(de: number, a: number) { requete.plage = [de, a]; return constructeur },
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

const titulaire: PerimetreBtp = { societeId: 'societe-1', titulaire: true, roleEquipe: null, permissions: {}, email: 'g@example.com' }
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
      societeId: 'societe-1', titulaire: false, roleEquipe: 'COMPTABLE', email: 'c@example.com',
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
      societeId: 'societe-1', titulaire: false, roleEquipe: 'GERANT', email: 'h@example.com',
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

  it('dépenses : les contas d’obra s’y ajoutent, hors IVA, sans détail hors module Contas ; illisibles : « indisponible »', async () => {
    const donnees = {
      profiles_artisan: [{ company_name: 'BTP Test', language: 'pt' }],
      chantiers_btp: [{ id: 'c1', titre: 'Villa', statut: 'En cours' }],
      depenses_btp: [{ id: 'd1', chantier_id: 'c1', category: 'materiaux', amount: 200, label: 'Cimento', date: '2026-11-20' }],
      contas_btp: [{
        id: 'k1', categorie: 'materiaux', valeur: 123, date_depense: '2026-11-25', fournisseur: 'Leroy Merlin', description: null,
        nom_employe: 'João Silva', chantier_id: 'c1', created_at: '2026-11-25T10:00:00Z',
      }],
    }
    const { admin, requetes } = fauxSupabase(donnees)
    const ctx = await lireContexteAgentBtp({ admin, perimetre: titulaire, agent: 'lea', aujourdhui: AUJOURDHUI, contas: { detail: false } })
    const resume = ctx.depenses?.etat === 'ok' ? ctx.depenses.lignes[0] : null
    // 200 € saisis + 123 € payés à 23 % d'IVA récupérable (100 € HT) ; la conta sans employé ni fournisseur.
    expect(resume).toMatchObject({ nombre: 2, total: 300 })
    expect(resume?.dernieres.map((d) => [d.libelle, d.montant])).toEqual([['Materiais', 100], ['Cimento', 200]])
    expect(JSON.stringify(ctx)).not.toMatch(/João|Leroy/)
    expect(requetes.find((r) => r.table === 'contas_btp')?.filtres).toEqual([['eq', 'owner_id', 'societe-1'], ['not', 'chantier_id', 'is.null']])

    // Avec le détail, le fournisseur part à l'IA, jamais le nom de l'employé (registre RGPD, traitement BTP-2).
    const detaille = JSON.stringify(await lireContexteAgentBtp({
      admin: fauxSupabase(donnees).admin, perimetre: titulaire, agent: 'lea', aujourdhui: AUJOURDHUI, contas: { detail: true },
    }))
    expect(detaille).toContain('Leroy Merlin')
    expect(detaille).not.toContain('João')

    // Compte qui n'est pas une société BTP (`contas` absent) : les contas ne sont pas lues.
    const sans = fauxSupabase(donnees)
    await lireContexteAgentBtp({ admin: sans.admin, perimetre: titulaire, agent: 'lea', aujourdhui: AUJOURDHUI })
    expect(sans.requetes.some((r) => r.table === 'contas_btp')).toBe(false)

    // Contas illisibles (panne) : la liste des dépenses est dite indisponible, jamais rendue amputée.
    const panne = fauxSupabase(donnees, { contas_btp: { code: '57014' } })
    const enPanne = await lireContexteAgentBtp({ admin: panne.admin, perimetre: titulaire, agent: 'lea', aujourdhui: AUJOURDHUI, contas: { detail: true } })
    expect(enPanne.depenses).toEqual({ etat: 'indisponible' })
  })

  it('liste plus longue que le plafond : marquée coupée, plafond respecté', async () => {
    const rapports = Array.from({ length: 13 }, (_, i) => ({ id: `r${i}`, titre: `Rapport ${i}` }))
    const { admin } = fauxSupabase({ rapports_btp: rapports })
    const ctx = await lireContexteAgentBtp({ admin, perimetre: titulaire, agent: 'fixy', aujourdhui: AUJOURDHUI })
    expect(ctx.rapports).toMatchObject({ etat: 'ok', coupee: true })
    expect(ctx.rapports?.etat === 'ok' && ctx.rapports.lignes).toHaveLength(12)
  })
})
