// Lecture publique des conditions d'intervention (lib/conditions-intervention.ts) pour la recherche et la fiche, avec
// la clé publique du site, à part de la lecture de la fiche : SELECT_RECHERCHE_PUBLIQUE et SELECT_FICHE_PUBLIQUE ne
// nomment que des colonnes présentes en production, et une colonne absente ferait échouer toute leur lecture (42703).
//
// - Colonne pas encore créée (migration 20261128q non lancée, code 42703) : aucune condition, sans bruit (ni Sentry
//   ni message au visiteur), la liste et la fiche s'affichent comme avant.
// - Autre erreur (droit de lecture manquant, réseau) : signalée une fois par affichage, comme les autres lectures de la
//   recherche (journal + Sentry) ; rien n'est affiché à la place, jamais de valeur devinée.
// - La recherche affiche sa liste sans attendre cette lecture, puis y ajoute les conditions (avecConditionsIntervention).
// - Identifiants envoyés par lots courts (même plafond d'URL que les créneaux de la recherche).

import type { SupabaseClient } from '@supabase/supabase-js'
import { SELECT_CONDITIONS_PUBLIQUES } from '@/lib/fiche-publique'
import { conditionsSansContenu, normaliserConditionsIntervention, type ConditionsIntervention } from '@/lib/conditions-intervention'
import { decouperEnLots, signalerErreurRecherche, type ErreurRequete } from '@/lib/recherche/creneaux-par-lots'

/** Code PostgreSQL « colonne inconnue » : la migration qui crée la colonne n'est pas encore lancée. */
const COLONNE_ABSENTE = '42703'

interface LigneConditions {
  id: string
  conditions_intervention: unknown
}

function versErreur(raison: unknown): ErreurRequete {
  return { message: raison instanceof Error ? raison.message : String(raison) }
}

async function lireLot(client: SupabaseClient, lot: string[]): Promise<{ data: LigneConditions[] | null; error: ErreurRequete | null }> {
  try {
    const { data, error } = await client
      .from('profiles_artisan')
      .select(SELECT_CONDITIONS_PUBLIQUES)
      .in('id', lot)
    return { data: (data as LigneConditions[] | null) ?? null, error: error ?? null }
  } catch (raison) {
    return { data: null, error: versErreur(raison) }
  }
}

/**
 * Conditions d'intervention des fiches `ids`, par identifiant de fiche. Seules les fiches qui ont quelque chose à
 * afficher sont dans le résultat. Ne lève jamais.
 */
export async function lireConditionsIntervention(
  client: SupabaseClient,
  ids: readonly string[],
  contexte: Record<string, unknown> = {},
): Promise<Map<string, ConditionsIntervention>> {
  const resultat = new Map<string, ConditionsIntervention>()
  const uniques = [...new Set(ids.filter((id) => typeof id === 'string' && id !== ''))]
  if (uniques.length === 0) return resultat

  const reponses = await Promise.all(decouperEnLots(uniques).map((lot) => lireLot(client, lot)))
  const erreurs: ErreurRequete[] = []
  for (const reponse of reponses) {
    if (reponse.error) {
      if (reponse.error.code !== COLONNE_ABSENTE) erreurs.push(reponse.error)
      continue
    }
    for (const ligne of reponse.data ?? []) {
      const conditions = normaliserConditionsIntervention(ligne.conditions_intervention)
      if (conditions && !conditionsSansContenu(conditions)) resultat.set(ligne.id, conditions)
    }
  }
  // Un seul signalement par affichage, même si tous les lots échouent (un droit manquant les ferait tous échouer).
  if (erreurs.length > 0) {
    signalerErreurRecherche('profiles_artisan.conditions_intervention', erreurs[0], {
      ...contexte, lotsEnEchec: erreurs.length, lots: reponses.length,
    })
  }
  return resultat
}

/**
 * Liste de résultats avec les conditions d'intervention de chaque fiche lue (rapprochées par identifiant de fiche).
 * Rend la même liste, sans copie, s'il n'y a rien à ajouter.
 */
export function avecConditionsIntervention<T extends { id: string; conditions_intervention?: ConditionsIntervention | null }>(
  liste: T[],
  conditionsParFiche: ReadonlyMap<string, ConditionsIntervention>,
): T[] {
  if (conditionsParFiche.size === 0 || !liste.some((fiche) => conditionsParFiche.has(fiche.id))) return liste
  return liste.map((fiche) => {
    const conditions = conditionsParFiche.get(fiche.id)
    return conditions ? { ...fiche, conditions_intervention: conditions } : fiche
  })
}
