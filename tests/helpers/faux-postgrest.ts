// Faux client supabase-js (PostgREST) pour les tests de routes : tables en mémoire, colonnes réelles de production.
// Comme PostgREST, une colonne inconnue fait échouer la requête entière, et rien n'est écrit : lue (select) ou filtrée,
// erreur 42703 de PostgreSQL ; écrite (update, insert), erreur PGRST204 du cache de schéma de PostgREST.
// Couvre : select, update, insert, delete, filtres eq / neq / lt / lte / gt / gte / in / is / ilike, or() (conditions
// is.null, eq, neq, ilike séparées par des virgules ; toute autre forme rend l'erreur PGRST100), chemins JSON a->b et
// a->>b dans les colonnes filtrées, order, limit, range, single, maybeSingle et l'attente directe.

import { COLONNES_PROFILES_ARTISAN_PRODUCTION } from './colonnes-profiles-artisan'

type Ligne = Record<string, unknown>
export type ErreurPostgrest = { code: string; message: string }
type Resultat = { data: unknown; error: ErreurPostgrest | null }
type Operation = 'select' | 'update' | 'insert' | 'delete'
type Operateur = 'eq' | 'neq' | 'lt' | 'lte' | 'gt' | 'gte' | 'in' | 'is' | 'ilike'
type Condition = [string, Operateur, unknown]

/**
 * Colonnes de public.profiles_artisan en production (liste partagée, tests/helpers/colonnes-profiles-artisan.ts),
 * recomptées le 17/11/2026 : 90, ni first_name ni last_name.
 */
export const COLONNES_PROFILES_ARTISAN: ReadonlySet<string> = new Set(COLONNES_PROFILES_ARTISAN_PRODUCTION)

/** Requête reçue par le faux client, gardée pour les assertions (colonnes null : select('*') ou pas de relecture). */
export interface RequeteRecue {
  table: string
  operation: Operation
  colonnes: string[] | null
  filtres: string[]
  /** Expressions reçues par or(), mot pour mot. */
  ou: string[]
  valeurs: Ligne | Ligne[] | null
  erreur: ErreurPostgrest | null
}

export interface FauxPostgrest {
  from: (table: string) => unknown
  /** Lignes de chaque table, modifiées en place par update et insert. */
  tables: Record<string, Ligne[]>
  requetes: RequeteRecue[]
  /** Panne simulée par opération : la requête échoue avec cette erreur, sans rien écrire. */
  pannes: Partial<Record<Operation, ErreurPostgrest>>
  /** Panne ciblée : la requête pour laquelle la fonction rend une erreur échoue, sans rien écrire. */
  panneSi?: (requete: { table: string; operation: Operation; filtres: string[] }) => ErreurPostgrest | null
}

const vide = (v: unknown) => v === null || v === undefined

const correspondIlike = (valeur: unknown, motif: string) =>
  new RegExp('^' + motif.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'is').test(String(valeur))

function comparer(operateur: Operateur, a: unknown, b: unknown): boolean {
  if (operateur === 'is') return b === null ? vide(a) : a === b
  // SQL : une comparaison avec NULL n'est jamais vraie (NULL <> 'x' compris).
  if (operateur === 'eq') return !vide(a) && a === b
  if (vide(a)) return false
  if (operateur === 'neq') return a !== b
  if (operateur === 'in') return (b as unknown[]).includes(a)
  if (operateur === 'ilike') return correspondIlike(a, String(b))
  const [x, y] = [a as string | number, b as string | number]
  if (operateur === 'lt') return x < y
  if (operateur === 'lte') return x <= y
  if (operateur === 'gt') return x > y
  return x >= y
}

/** Colonne racine d'un chemin JSON (metadata->>origine → metadata). */
const racine = (colonne: string) => colonne.split('->')[0]

/** Valeur d'une colonne ou d'un chemin JSON : a->b rend la valeur JSON, a->>b son texte. */
function valeurDe(ligne: Ligne, colonne: string): unknown {
  const morceaux = colonne.split(/->>?/)
  if (morceaux.length === 1) return ligne[colonne]
  let v: unknown = ligne[morceaux[0]]
  for (const cle of morceaux.slice(1)) {
    v = typeof v === 'object' && v !== null ? (v as Ligne)[cle] : undefined
  }
  if (vide(v)) return null
  if (!/->>[^>]*$/.test(colonne)) return v
  return typeof v === 'string' ? v : JSON.stringify(v)
}

/** Conditions d'une expression or() ; null si une condition n'a pas une forme connue du faux client. */
function lireOu(expression: string): Condition[] | null {
  const conditions: Condition[] = []
  for (const morceau of expression.split(',')) {
    const m = /^([A-Za-z_][\w>-]*)\.(is|eq|neq|ilike)\.(.+)$/.exec(morceau.trim())
    if (!m) return null
    const [, colonne, operateur, valeur] = m
    if (operateur === 'is' && valeur !== 'null') return null
    conditions.push([colonne, operateur as Operateur, operateur === 'is' ? null : valeur])
  }
  return conditions
}

function trier(lignes: Ligne[], colonne: string, croissant: boolean, nullsEnPremier: boolean): Ligne[] {
  return [...lignes].sort((x, y) => {
    const [a, b] = [valeurDe(x, colonne), valeurDe(y, colonne)]
    if (vide(a) || vide(b)) {
      if (vide(a) && vide(b)) return 0
      return vide(a) === nullsEnPremier ? -1 : 1
    }
    if (a === b) return 0
    return ((a as string | number) < (b as string | number) ? -1 : 1) * (croissant ? 1 : -1)
  })
}

export function creerFauxPostgrest(schema: Record<string, ReadonlySet<string>>): FauxPostgrest {
  const tables: Record<string, Ligne[]> = Object.fromEntries(Object.keys(schema).map((t) => [t, []]))
  const requetes: RequeteRecue[] = []
  const pannes: FauxPostgrest['pannes'] = {}

  function from(table: string) {
    const colonnesTable = schema[table]
    if (!colonnesTable) throw new Error(`table inattendue : ${table}`)
    let operation: Operation = 'select'
    let colonnes: string[] | null = null
    let relue = false
    let valeurs: Ligne | Ligne[] | null = null
    let mode: 'liste' | 'single' | 'maybeSingle' = 'liste'
    const filtres: Condition[] = []
    const ou: string[] = []
    const tris: Array<[string, boolean, boolean]> = []
    let plage: [number, number] | null = null

    const projeter = (ligne: Ligne): Ligne =>
      colonnes ? Object.fromEntries(colonnes.map((c) => [c, ligne[c] ?? null])) : { ...ligne }

    const executer = (): Resultat => {
      const echec = (erreur: ErreurPostgrest): Resultat => {
        requetes.push({ table, operation, colonnes, filtres: filtres.map(([c]) => c), ou: [...ou], valeurs, erreur })
        return { data: null, error: erreur }
      }
      const alternatives: Condition[][] = []
      for (const expression of ou) {
        const conditions = lireOu(expression)
        if (!conditions) return echec({ code: 'PGRST100', message: `failed to parse logic tree ((${expression}))` })
        alternatives.push(conditions)
      }
      let ecrites: Ligne[] = []
      if (Array.isArray(valeurs)) ecrites = valeurs
      else if (valeurs) ecrites = [valeurs]
      const inconnueEcrite = ecrites.flatMap((l) => Object.keys(l)).find((c) => !colonnesTable.has(c))
      if (inconnueEcrite) {
        return echec({ code: 'PGRST204', message: `Could not find the '${inconnueEcrite}' column of '${table}' in the schema cache` })
      }
      const inconnueLue = [...(colonnes ?? []), ...[...filtres, ...alternatives.flat()].map(([c]) => racine(c)), ...tris.map(([c]) => racine(c))]
        .find((c) => !colonnesTable.has(c))
      if (inconnueLue) return echec({ code: '42703', message: `column ${table}.${inconnueLue} does not exist` })
      const panne = pannes[operation] ?? base.panneSi?.({ table, operation, filtres: filtres.map(([c]) => c) })
      if (panne) return echec(panne)

      let lignes: Ligne[]
      if (operation === 'insert') {
        lignes = ecrites.map((l) => ({ ...l }))
        tables[table].push(...lignes)
      } else {
        const garde = (l: Ligne, [c, op, v]: Condition) => comparer(op, valeurDe(l, c), v)
        lignes = tables[table].filter((l) =>
          filtres.every((f) => garde(l, f)) && alternatives.every((conditions) => conditions.some((f) => garde(l, f))))
        if (operation === 'update' && mode === 'single' && lignes.length !== 1) {
          // PostgREST annule l'écriture quand l'objet unique demandé n'existe pas (ou n'est pas unique)
          return echec({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' })
        }
        if (operation === 'update') for (const l of lignes) Object.assign(l, valeurs)
        if (operation === 'delete') {
          const retirees = new Set(lignes)
          tables[table].splice(0, tables[table].length, ...tables[table].filter((l) => !retirees.has(l)))
        }
        if (operation === 'select') {
          for (const [c, croissant, nullsEnPremier] of [...tris].reverse()) lignes = trier(lignes, c, croissant, nullsEnPremier)
          if (plage) lignes = lignes.slice(plage[0], plage[1] + 1)
        }
      }
      requetes.push({ table, operation, colonnes, filtres: filtres.map(([c]) => c), ou: [...ou], valeurs, erreur: null })

      if (operation !== 'select' && !relue) return { data: null, error: null }
      const sortie = lignes.map(projeter)
      if (mode === 'liste') return { data: sortie, error: null }
      if (sortie.length === 1) return { data: sortie[0], error: null }
      if (sortie.length === 0 && mode === 'maybeSingle') return { data: null, error: null }
      return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } }
    }

    const constructeur = {
      // Le second argument de supabase-js (count, head) est ignoré.
      select(liste = '*', _options?: unknown) {
        colonnes = liste === '*' ? null : liste.split(',').map((c) => c.trim())
        if (operation !== 'select') relue = true
        return constructeur
      },
      update(v: Ligne) {
        operation = 'update'
        valeurs = v
        return constructeur
      },
      insert(v: Ligne | Ligne[]) {
        operation = 'insert'
        valeurs = v
        return constructeur
      },
      delete() {
        operation = 'delete'
        return constructeur
      },
      or(expression: string) { ou.push(expression); return constructeur },
      in: (c: string, v: unknown[]) => { filtres.push([c, 'in', v]); return constructeur },
      is: (c: string, v: unknown) => { filtres.push([c, 'is', v]); return constructeur },
      ilike: (c: string, motif: string) => { filtres.push([c, 'ilike', motif]); return constructeur },
      order(c: string, options?: { ascending?: boolean; nullsFirst?: boolean }) {
        const croissant = options?.ascending !== false
        // PostgreSQL : NULL en dernier en ordre croissant, en premier en ordre décroissant, sauf demande contraire.
        tris.push([c, croissant, options?.nullsFirst ?? !croissant])
        return constructeur
      },
      limit(n: number) { plage = [plage?.[0] ?? 0, (plage?.[0] ?? 0) + n - 1]; return constructeur },
      range(de: number, a: number) { plage = [de, a]; return constructeur },
      eq: (c: string, v: unknown) => { filtres.push([c, 'eq', v]); return constructeur },
      neq: (c: string, v: unknown) => { filtres.push([c, 'neq', v]); return constructeur },
      lt: (c: string, v: unknown) => { filtres.push([c, 'lt', v]); return constructeur },
      lte: (c: string, v: unknown) => { filtres.push([c, 'lte', v]); return constructeur },
      gt: (c: string, v: unknown) => { filtres.push([c, 'gt', v]); return constructeur },
      gte: (c: string, v: unknown) => { filtres.push([c, 'gte', v]); return constructeur },
      single() {
        mode = 'single'
        return Promise.resolve(executer())
      },
      maybeSingle() {
        mode = 'maybeSingle'
        return Promise.resolve(executer())
      },
      // Objet « thenable » voulu : supabase-js renvoie un constructeur de requête que l'on attend directement
      then<T1 = Resultat, T2 = never>(ok?: (r: Resultat) => T1 | PromiseLike<T1>, ko?: (e: unknown) => T2 | PromiseLike<T2>) { // NOSONAR typescript:S7739
        return Promise.resolve(executer()).then(ok, ko)
      },
    }
    return constructeur
  }

  const base: FauxPostgrest = { from, tables, requetes, pannes }
  return base
}
