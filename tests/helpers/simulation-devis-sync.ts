// tests/helpers/simulation-devis-sync.ts — base simulée fidèle pour les tests de POST /api/devis/sync.
//
// Chaque filtre (eq, neq, in, limit) est appliqué, et l'upsert respecte la clé de conflit et la contrainte UNIQUE
// (numero, artisan_user_id) des tables devis et factures (migration 087). Mise en commun le 02/12/2026 entre le filet
// « numéro en double » (devis-sync-numero-en-double) et le jour de paiement (devis-sync-jour-paiement). Depuis le
// 09/12/2026, la table `factures` applique aussi ses contraintes de production sur les avoirs (contraintesFactures).
//
// Usage, l'état étant créé par vi.hoisted pour être lu par la simulation :
//   const simu = vi.hoisted(() => ({ tables: {}, ecritures: [], lectures: [], utilisateur: null, avantEcriture: null }) as SimulationDevisSync)
//   vi.mock('@/lib/supabase-server', async () => (await import('../helpers/simulation-devis-sync')).supabaseServeurSimule(simu))
// Aucune donnée réelle.

import { randomUUID } from 'node:crypto'

export type Ligne = Record<string, unknown>

export interface SimulationDevisSync {
  tables: Record<string, Ligne[]>
  /** Lignes écrites par un upsert réussi, dans l'ordre. */
  ecritures: Array<{ table: string; ligne: Ligne }>
  /** Colonnes demandées par chaque select, dans l'ordre. */
  lectures: Array<{ table: string; colonnes: string }>
  utilisateur: null | { id: string; app_metadata: Record<string, unknown> }
  /** Course : écriture d'un autre envoi, faite entre le contrôle du numéro et l'enregistrement (une seule fois). */
  avantEcriture: null | (() => void)
}

type Resultat = { data: { id: unknown } | null; error: { code: string; message: string } | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Contraintes de la table `factures` en production (relevées le 09/12/2026) : colonne `avoir_de_facture_id` de type
 * uuid, clé étrangère vers `factures.id`, et CHECK factures_montants_non_negatifs_sauf_avoir — montants négatifs
 * refusés sauf si `avoir_de_facture_id` est renseigné.
 */
function contraintesFactures(lignes: Ligne[], ligne: Ligne): { code: string; message: string } | null {
  const lien = ligne.avoir_de_facture_id
  if (lien != null) {
    if (typeof lien !== 'string' || !UUID.test(lien)) {
      return { code: '22P02', message: `invalid input syntax for type uuid: "${String(lien)}"` }
    }
    if (!lignes.some((l) => l.id === lien)) {
      return { code: '23503', message: 'insert or update on table "factures" violates foreign key constraint "factures_avoir_de_facture_id_fkey"' }
    }
    return null
  }
  const negatif = ['total_ht_cents', 'total_tax_cents', 'total_ttc_cents'].some((c) => typeof ligne[c] === 'number' && (ligne[c] as number) < 0)
  return negatif
    ? { code: '23514', message: 'new row for relation "factures" violates check constraint "factures_montants_non_negatifs_sauf_avoir"' }
    : null
}

function upsert(simu: SimulationDevisSync, table: string, ligne: Ligne, onConflict: string): Resultat {
  simu.avantEcriture?.()
  simu.avantEcriture = null
  const lignes = (simu.tables[table] ??= [])
  const cles = onConflict.split(',')
  const existante = lignes.find((l) => cles.every((c) => ligne[c] !== undefined && l[c] === ligne[c]))
  const resultat: Ligne = existante ? { ...existante, ...ligne } : { id: ligne.id ?? randomUUID(), ...ligne }
  const doublon = resultat.numero != null && lignes.some((l) =>
    l !== existante && l.numero === resultat.numero && l.artisan_user_id === resultat.artisan_user_id)
  if (doublon) {
    return { data: null, error: { code: '23505', message: `duplicate key value violates unique constraint "${table}_numero_artisan_user_unique"` } }
  }
  const refus = table === 'factures' ? contraintesFactures(lignes, resultat) : null
  if (refus) return { data: null, error: refus }
  if (existante) Object.assign(existante, ligne)
  else lignes.push(resultat)
  simu.ecritures.push({ table, ligne })
  return { data: { id: resultat.id }, error: null }
}

function requete(simu: SimulationDevisSync, table: string) {
  const filtres: Array<(l: Ligne) => boolean> = []
  let borne = Number.POSITIVE_INFINITY
  const lignes = () => (simu.tables[table] ?? []).filter((l) => filtres.every((f) => f(l))).slice(0, borne)
  // Requête attendue telle quelle (`await from(t).select().eq()…limit(n)`) : une vraie promesse, lue au tour suivant,
  // une fois la chaîne de filtres posée.
  const attendue = Promise.resolve().then(() => ({ data: lignes(), error: null }))
  const q = Object.assign(attendue, {
    select: (colonnes = '*') => { simu.lectures.push({ table, colonnes }); return q },
    eq: (c: string, v: unknown) => { filtres.push((l) => l[c] === v); return q },
    neq: (c: string, v: unknown) => { filtres.push((l) => l[c] !== v); return q },
    in: (c: string, vs: unknown[]) => { filtres.push((l) => vs.includes(l[c])); return q },
    limit: (n: number) => { borne = n; return q },
    maybeSingle: () => {
      const r = lignes()
      return Promise.resolve(r.length > 1
        ? { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned' } }
        : { data: r[0] ?? null, error: null })
    },
    upsert: (ligne: Ligne, opts: { onConflict: string }) =>
      ({ select: () => ({ single: () => Promise.resolve(upsert(simu, table, ligne, opts.onConflict)) }) }),
  })
  return q
}

/** Module `@/lib/supabase-server` simulé : `supabaseAdmin.from(table)` branché sur l'état `simu`. */
export const supabaseServeurSimule = (simu: SimulationDevisSync) => ({
  supabaseAdmin: { from: (table: string) => requete(simu, table) },
})
