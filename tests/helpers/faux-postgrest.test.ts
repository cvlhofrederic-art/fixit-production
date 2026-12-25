// @vitest-environment node
// tests/helpers/faux-postgrest.test.ts — le faux PostgREST des tests de routes suit les règles de PostgREST que les
// tests du cloisonnement des ordres du module judiciaire utilisent (décision du 18/12/2026) : or(), tri, fenêtre,
// suppression, chemins JSON. Sans ces règles, un test « la ligne reste intacte » serait vrai même sans filtre.

import { describe, it, expect, beforeEach } from 'vitest'
import type { FauxPostgrest } from './faux-postgrest'
import { creerFauxPostgrest } from './faux-postgrest'

const MARQUE = 'administrateur_judiciaire'
const FILTRE = `demandeur_role.is.null,demandeur_role.neq.${MARQUE}`

type Ligne = Record<string, unknown>
type Reponse = { data: unknown; error: { code: string; message: string } | null }
interface Requete extends PromiseLike<Reponse> {
  select: (colonnes?: string, options?: unknown) => Requete
  delete: () => Requete
  eq: (c: string, v: unknown) => Requete
  neq: (c: string, v: unknown) => Requete
  is: (c: string, v: unknown) => Requete
  in: (c: string, v: unknown[]) => Requete
  ilike: (c: string, motif: string) => Requete
  or: (expression: string) => Requete
  order: (c: string, options?: { ascending?: boolean; nullsFirst?: boolean }) => Requete
  limit: (n: number) => Requete
  range: (de: number, a: number) => Requete
}

let base: FauxPostgrest
const table = (nom: string) => base.from(nom) as Requete
const ids = (r: Reponse) => (r.data as Ligne[]).map((l) => l.id)

beforeEach(() => {
  base = creerFauxPostgrest({
    missions: new Set(['id', 'cabinet_id', 'demandeur_role', 'description', 'rang']),
    messages: new Set(['id', 'metadata', 'created_at']),
  })
  base.tables.missions.push(
    { id: 'm-nulle', cabinet_id: 'cab-1', demandeur_role: null, description: 'Fuite en toiture', rang: 3 },
    { id: 'm-copro', cabinet_id: 'cab-1', demandeur_role: 'coproprio', description: 'Porte du hall', rang: 1 },
    { id: 'm-module', cabinet_id: 'cab-1', demandeur_role: MARQUE, description: 'Minuterie du hall', rang: 2 },
    { id: 'm-autre', cabinet_id: 'cab-2', demandeur_role: MARQUE, description: 'Autre cabinet', rang: null },
  )
  base.tables.messages.push(
    { id: 'msg-1', metadata: null, created_at: '2026-12-01T08:00:00Z' },
    { id: 'msg-2', metadata: { origine: MARQUE, rang: 2 }, created_at: '2026-12-02T08:00:00Z' },
    { id: 'msg-3', metadata: { cote: 'donneur_ordre' }, created_at: '2026-12-03T08:00:00Z' },
  )
})

describe('faux PostgREST — or()', () => {
  it('neq seul écarte les lignes à valeur NULL (règle SQL)', async () => {
    const r = await table('missions').select('id').eq('cabinet_id', 'cab-1').neq('demandeur_role', MARQUE)
    expect(ids(r)).toEqual(['m-copro'])
  })

  it('or(is.null, neq) garde NULL et un autre rôle, écarte la marque', async () => {
    const r = await table('missions').select('id').eq('cabinet_id', 'cab-1').or(FILTRE)
    expect(ids(r)).toEqual(['m-nulle', 'm-copro'])
    expect(base.requetes.at(-1)?.ou).toEqual([FILTRE])
  })

  it('or() lit eq et ilike, et deux or() se combinent en ET', async () => {
    const r = await table('missions').select('id').or('description.ilike.%HALL%,demandeur_role.eq.coproprio').or(FILTRE)
    expect(ids(r)).toEqual(['m-copro'])
  })

  it('une expression or() illisible rend une erreur au lieu d’être ignorée', async () => {
    for (const expression of ['demandeur_role.contient.x', 'and(a.eq.1,b.eq.2)', 'demandeur_role', '']) {
      const r = await table('missions').select('id').or(expression)
      expect(r.data, expression).toBeNull()
      expect(r.error?.code, expression).toBe('PGRST100')
    }
  })

  it('une colonne inconnue dans or() fait échouer la requête', async () => {
    const r = await table('missions').select('id').or('inconnue.is.null')
    expect(r.error?.code).toBe('42703')
  })
})

describe('faux PostgREST — chemins JSON', () => {
  it('filtre sur a->>b : égalité de texte, NULL quand la clé manque', async () => {
    expect(ids(await table('messages').select('id').eq('metadata->>origine', MARQUE))).toEqual(['msg-2'])
    expect(ids(await table('messages').select('id').neq('metadata->>origine', MARQUE))).toEqual([])
    const garde = await table('messages').select('id').or(`metadata->>origine.is.null,metadata->>origine.neq.${MARQUE}`)
    expect(ids(garde)).toEqual(['msg-1', 'msg-3'])
  })

  it('a->>b rend du texte, a->b la valeur JSON', async () => {
    expect(ids(await table('messages').select('id').eq('metadata->>rang', '2'))).toEqual(['msg-2'])
    expect(ids(await table('messages').select('id').eq('metadata->rang', 2))).toEqual(['msg-2'])
  })

  it('la colonne racine d’un chemin est contrôlée contre le schéma', async () => {
    const r = await table('messages').select('id').eq('inconnue->>origine', MARQUE)
    expect(r.error?.code).toBe('42703')
  })
})

describe('faux PostgREST — in, is, ilike', () => {
  it('in garde les valeurs listées, is.null les valeurs NULL, ilike ignore la casse', async () => {
    expect(ids(await table('missions').select('id').in('id', ['m-copro', 'm-autre', 'absente']))).toEqual(['m-copro', 'm-autre'])
    expect(ids(await table('missions').select('id').is('demandeur_role', null))).toEqual(['m-nulle'])
    expect(ids(await table('missions').select('id').ilike('description', '%hall'))).toEqual(['m-copro', 'm-module'])
  })
})

describe('faux PostgREST — tri, limite, plage', () => {
  it('order trie dans les deux sens ; NULL en dernier en ordre croissant, en premier en ordre décroissant', async () => {
    expect(ids(await table('missions').select('id').order('rang'))).toEqual(['m-copro', 'm-module', 'm-nulle', 'm-autre'])
    expect(ids(await table('missions').select('id').order('rang', { ascending: false })))
      .toEqual(['m-autre', 'm-nulle', 'm-module', 'm-copro'])
    expect(ids(await table('missions').select('id').order('rang', { ascending: false, nullsFirst: false })))
      .toEqual(['m-nulle', 'm-module', 'm-copro', 'm-autre'])
  })

  it('limit et range s’appliquent après le filtre et le tri', async () => {
    expect(ids(await table('missions').select('id').or(FILTRE).order('rang', { ascending: false }).limit(1))).toEqual(['m-nulle'])
    expect(ids(await table('missions').select('id').order('rang').range(1, 2))).toEqual(['m-module', 'm-nulle'])
    expect(ids(await table('missions').select('id').order('rang').range(4, 9))).toEqual([])
  })

  it('le second argument de select est ignoré', async () => {
    const r = await table('missions').select('id', { count: 'exact' }).eq('id', 'm-copro')
    expect(ids(r)).toEqual(['m-copro'])
  })
})

describe('faux PostgREST — delete', () => {
  it('ne retire que les lignes visées, et les rend quand select suit', async () => {
    const r = await table('missions').delete().eq('cabinet_id', 'cab-1').or(FILTRE).select('id')
    expect(ids(r)).toEqual(['m-nulle', 'm-copro'])
    expect(base.tables.missions.map((l) => l.id)).toEqual(['m-module', 'm-autre'])
    expect(base.requetes.at(-1)?.operation).toBe('delete')
  })

  it('sans ligne visée, rien n’est retiré', async () => {
    const r = await table('missions').delete().eq('id', 'm-module').eq('cabinet_id', 'cab-1').or(FILTRE).select('id')
    expect(r).toEqual({ data: [], error: null })
    expect(base.tables.missions).toHaveLength(4)
  })

  it('sans select, la suppression ne rend pas de lignes', async () => {
    const r = await table('missions').delete().eq('id', 'm-autre')
    expect(r).toEqual({ data: null, error: null })
    expect(base.tables.missions.map((l) => l.id)).not.toContain('m-autre')
  })

  it('une panne simulée ne supprime rien', async () => {
    base.pannes.delete = { code: '57014', message: 'canceling statement due to statement timeout' }
    const r = await table('missions').delete().eq('id', 'm-autre')
    expect(r.error?.code).toBe('57014')
    expect(base.tables.missions).toHaveLength(4)
  })
})

describe('faux PostgREST — panne ciblée', () => {
  it('panneSi fait échouer la seule requête désignée', async () => {
    base.panneSi = (r) => (r.table === 'messages' && r.filtres.includes('metadata->>origine')
      ? { code: '57014', message: 'canceling statement due to statement timeout' } : null)
    expect((await table('messages').select('id').eq('metadata->>origine', MARQUE)).error?.code).toBe('57014')
    expect(ids(await table('messages').select('id'))).toHaveLength(3)
  })
})
