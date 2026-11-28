// ═══════════════════════════════════════════════════════════════════════════════
// OUTILLAGE BTP — où se trouve un outil ou un véhicule (28/11/2026). Règles pures, partagées par /api/btp/outillage et
// par l'écran ; aucun accès au réseau ni à la base ici.
//
// Demande de Frédéric du 28/11/2026 : les viaturas séparées des ferramentas, chaque viatura peut contenir des
// ferramentas ; des points nommés (« ponto de obra », armazém…) au nom et à l'adresse libres, supprimables à tout
// moment ; déplacer des ferramentas, vers l'armazém par exemple.
//
// Un élément est à UN seul endroit (contrainte outillage_btp_un_seul_emplacement, migration 20261128e) :
//   - le dépôt (armazém) : aucune des trois colonnes, comme avant ;
//   - un chantier (chantier_id) ;
//   - un point nommé de la société (point_id, table outillage_points_btp) ;
//   - un véhicule (viatura_id), pour un outil seulement : il suit le véhicule. Sur le chantier où se trouve le véhicule,
//     il est vérifié le vendredi avec lui, arrivé sur place à la plus tardive des deux dates (rangé dans le véhicule,
//     véhicule arrivé sur le chantier).
// ═══════════════════════════════════════════════════════════════════════════════

import { z } from 'zod'

/** Bornes reprises des contraintes de la migration 20261128e. */
export const LIMITES_POINT = { nom: 120, adresse: 300, parSociete: 100 } as const
/** Éléments déplacés d'un coup (sélection de l'écran). */
export const MAX_DEPLACES = 500
/**
 * Identifiants par requête `.in('id', …)` : l'URL PostgREST grandit d'environ 40 caractères par identifiant (4 048
 * pour 100, 19 648 pour 500 ; Supabase refuse vers 30 Ko). 80, comme lib/recherche/creneaux-par-lots.ts.
 */
export const TAILLE_LOT = 80

/** `valeurs` en lots consécutifs de TAILLE_LOT au plus, dans l'ordre. */
export function enLots<T>(valeurs: readonly T[], taille = TAILLE_LOT): T[][] {
  const lots: T[][] = []
  for (let debut = 0; debut < valeurs.length; debut += taille) lots.push(valeurs.slice(debut, debut + taille))
  return lots
}

const texteFacultatif = (max: number) => z.string().trim().max(max).nullish().transform(v => v || null)

export const pointSchema = z.object({
  nom: z.string().trim().min(1).max(LIMITES_POINT.nom),
  adresse: texteFacultatif(LIMITES_POINT.adresse),
})
export type PointSaisi = z.infer<typeof pointSchema>

/** Point nommé tel que l'écran le reçoit (gestion seulement). */
export interface PointOutillage {
  id: string
  nom: string
  adresse: string | null
}

export type Emplacement =
  | { type: 'depot' }
  | { type: 'chantier'; id: string }
  | { type: 'point'; id: string }
  | { type: 'viatura'; id: string }

/** Les trois champs d'emplacement d'un élément (null = pas là). */
export interface ChampsEmplacement {
  chantierId: string | null
  pointId: string | null
  viaturaId: string | null
}

export const DEPOT: Emplacement = { type: 'depot' }

/** Emplacement d'un élément lu en base. La contrainte n'en laisse qu'un ; par prudence, le véhicule puis le point priment. */
export function emplacementDe(c: Readonly<ChampsEmplacement>): Emplacement {
  if (c.viaturaId) return { type: 'viatura', id: c.viaturaId }
  if (c.pointId) return { type: 'point', id: c.pointId }
  if (c.chantierId) return { type: 'chantier', id: c.chantierId }
  return DEPOT
}

export function champsDe(e: Emplacement): ChampsEmplacement {
  return {
    chantierId: e.type === 'chantier' ? e.id : null,
    pointId: e.type === 'point' ? e.id : null,
    viaturaId: e.type === 'viatura' ? e.id : null,
  }
}

/** Colonnes d'outillage_btp qui portent l'emplacement. */
export function colonnesDe(e: Emplacement): { chantier_id: string | null; point_id: string | null; viatura_id: string | null } {
  const c = champsDe(e)
  return { chantier_id: c.chantierId, point_id: c.pointId, viatura_id: c.viaturaId }
}

export const memeEmplacement = (a: Emplacement, b: Emplacement): boolean =>
  a.type === b.type && (a.type === 'depot' || (b.type !== 'depot' && a.id === b.id))

/**
 * Champs reçus d'un formulaire → emplacement ; « plusieurs » si plus d'un est rempli (refusé : un élément est à un seul
 * endroit). Un champ absent vaut vide.
 */
export function emplacementDesChamps(champs: Readonly<Partial<ChampsEmplacement>>): Emplacement | 'plusieurs' {
  const remplis = [champs.chantierId, champs.pointId, champs.viaturaId].filter(Boolean).length
  if (remplis > 1) return 'plusieurs'
  return emplacementDe({ chantierId: champs.chantierId ?? null, pointId: champs.pointId ?? null, viaturaId: champs.viaturaId ?? null })
}

/**
 * Emplacement demandé par une modification. Un écran chargé avant le 28/11/2026 n'envoie ni pointId ni viaturaId, et
 * montre au dépôt (chantierId vide) ce qui est en fait à un point ou dans un véhicule : dans ce cas seulement, un
 * chantierId vide laisse l'élément où il est, au lieu de le ramener au dépôt par mégarde.
 */
export function emplacementDemande(recu: Readonly<Partial<ChampsEmplacement>>, actuel: Emplacement): Emplacement | 'plusieurs' {
  const ancienEcran = recu.pointId === undefined && recu.viaturaId === undefined
  if (ancienEcran && !recu.chantierId && (actuel.type === 'point' || actuel.type === 'viatura')) return actuel
  return emplacementDesChamps(recu)
}

/** Valeur d'un choix d'emplacement dans un <select> : « depot », « chantier:<id> », « point:<id> », « viatura:<id> ». */
export const valeurChoix = (e: Emplacement): string => (e.type === 'depot' ? 'depot' : `${e.type}:${e.id}`)

export function emplacementDuChoix(valeur: string): Emplacement | null {
  if (valeur === 'depot') return DEPOT
  const [type, id] = valeur.split(':')
  if (!id) return null
  if (type === 'chantier' || type === 'point' || type === 'viatura') return { type, id }
  return null
}

// ── Chantier réel d'un élément, contenu d'un véhicule ──────────────────────────

interface Element extends ChampsEmplacement {
  id: string
  type: 'outil' | 'vehicule'
  /** Date (AAAA-MM-JJ) d'arrivée à son emplacement actuel. */
  surPlaceDepuis: string
}

/** Outils rangés dans le véhicule donné. */
export const contenuDe = <T extends Element>(elements: readonly T[], vehiculeId: string): T[] =>
  elements.filter(e => e.type === 'outil' && e.viaturaId === vehiculeId)

/**
 * Véhicule qui porte l'outil, s'il est au répertoire ; null sinon (un outil dont le véhicule a disparu est traité comme
 * au dépôt, comme un outil dont le chantier a été supprimé).
 */
function vehiculeDe<T extends Element>(e: T, parId: ReadonlyMap<string, T>): T | null {
  if (!e.viaturaId) return null
  const v = parId.get(e.viaturaId)
  return v && v.type === 'vehicule' ? v : null
}

/** Chantier où se trouve réellement l'élément (celui de son véhicule s'il y est rangé), ou null. */
export function chantierReel<T extends Element>(e: T, parId: ReadonlyMap<string, T>): string | null {
  if (e.viaturaId) return vehiculeDe(e, parId)?.chantierId ?? null
  return e.chantierId
}

/**
 * Ce qui est sur le chantier : les éléments qui y sont, et les outils rangés dans un véhicule qui y est, avec pour
 * date d'arrivée la plus tardive des deux (un outil rangé dans le véhicule après le vendredi ne met pas la vérification
 * en retard). Ordre de la liste reçue.
 */
export function surLeChantier<T extends Element>(elements: readonly T[], chantierId: string): T[] {
  const parId = new Map(elements.map(e => [e.id, e]))
  return elements.flatMap(e => {
    if (chantierReel(e, parId) !== chantierId) return []
    const vehicule = vehiculeDe(e, parId)
    if (!vehicule || vehicule.surPlaceDepuis <= e.surPlaceDepuis) return [e]
    return [{ ...e, surPlaceDepuis: vehicule.surPlaceDepuis }]
  })
}

/**
 * Refus d'une destination pour des éléments donnés : un véhicule ne va pas dans un véhicule, un véhicule absent du
 * répertoire (ou qui n'en est pas un) n'en reçoit aucun. null = destination acceptable (le chantier et le point sont
 * contrôlés à part, en base).
 */
export function refusDestination<T extends Pick<Element, 'id' | 'type'>>(
  destination: Emplacement, deplaces: readonly T[], vehicule: Pick<Element, 'id' | 'type'> | null,
): 'viatura_dans_viatura' | 'viatura_introuvable' | null {
  if (destination.type !== 'viatura') return null
  if (!vehicule || vehicule.type !== 'vehicule' || vehicule.id !== destination.id) return 'viatura_introuvable'
  if (deplaces.some(d => d.type === 'vehicule')) return 'viatura_dans_viatura'
  return null
}

/** Point nommé lu en base, pour l'écran ; null si la ligne est illisible. */
export function pointPourEcran(ligne: Record<string, unknown>): PointOutillage | null {
  if (typeof ligne.id !== 'string' || typeof ligne.nom !== 'string') return null
  return { id: ligne.id, nom: ligne.nom, adresse: typeof ligne.adresse === 'string' && ligne.adresse ? ligne.adresse : null }
}
