// Absences d'une fiche, lues par le tableau de bord pro (artisan et société).
//
// La lecture publique de /api/artisan-absences ne renvoie que les dates (la prise de rendez-vous n'a besoin de rien
// d'autre). Le motif et le libellé affichés dans l'agenda ne sont rendus qu'au propriétaire de la fiche, avec sa
// session : le tableau de bord lit donc ses absences avec le jeton du compte connecté.

import { jetonAcces } from '@/lib/auth/jeton-acces'
import type { Absence } from '@/lib/types'

/**
 * Lit les absences d'une fiche avec la session courante. Le jeton vient du cache partagé des tableaux de bord
 * (lecture bornée dans le temps). Sans jeton lisible, rien n'est demandé : la lecture publique ne rend que les absences
 * à venir, et une liste vide effacerait de l'agenda celles qu'il affiche. La réponse sans liste est écartée par
 * absencesDetaillees.
 */
export async function lireAbsencesArtisan(artisanId: string): Promise<Response> {
  const jeton = await jetonAcces()
  if (!jeton) return new Response('{"data":null}')
  return fetch(
    `/api/artisan-absences?artisan_id=${encodeURIComponent(artisanId)}`,
    { headers: { Authorization: `Bearer ${jeton}` } },
  )
}

/**
 * Absences que l'agenda peut afficher à la place de celles qu'il montre déjà, d'après le champ `data` de la réponse :
 * la liste reçue quand chaque ligne porte le détail du propriétaire (motif présent, même vide) ou qu'elle est vide ;
 * null sinon. Une réponse « dates seules » (session non reconnue) ne remplace donc jamais des absences
 * détaillées : l'appelant garde ce qu'il affiche, et le détail revient à la prochaine lecture reconnue.
 */
export function absencesDetaillees(donnees: unknown): Absence[] | null {
  if (!Array.isArray(donnees)) return null
  const avecDetail = donnees.every((ligne) => typeof ligne === 'object' && ligne !== null && 'reason' in ligne)
  return avecDetail ? (donnees as Absence[]) : null
}

/**
 * Absence telle que l'agenda la tient, à l'écran et dans le cache du navigateur : `enBase` repère une ligne lue ou
 * enregistrée en base. Une absence sans ce repère est une saisie gardée dans le navigateur seul.
 */
export type AbsenceAffichee = Absence & { enBase?: boolean }

/** Repère les absences lues ou enregistrées en base. */
export function marquerEnBase(absences: Absence[]): AbsenceAffichee[] {
  return absences.map((a) => ({ ...a, enBase: true }))
}

/**
 * Absences à afficher après une lecture de la base : celles de la base, puis les saisies gardées dans le navigateur
 * seul (sans repère `enBase`) que la base n'a pas.
 *
 * Jusqu'au 28/11/2026, la création d'une absence échouait toujours (appel sans jeton) et l'écran la gardait dans le
 * navigateur seul (`fixit_absences_<id>`). Tant que la base n'en avait aucune, l'agenda affichait ces saisies ; la
 * première absence vraiment enregistrée les aurait fait disparaître de l'écran. Elles restent donc affichées, et
 * « Supprimer » les retire (la route répond 404, useAbsences les retire alors de l'écran et du cache).
 *
 * Une absence repérée `enBase` que la base n'a plus (supprimée par Fixy, sur un autre appareil, par un collègue) n'est
 * pas gardée : la base fait foi pour tout ce qui en vient.
 */
export function fusionnerAbsences(lues: Absence[], affichees: AbsenceAffichee[]): AbsenceAffichee[] {
  const idsEnBase = new Set(lues.map((a) => a.id))
  return [...marquerEnBase(lues), ...affichees.filter((a) => !a.enBase && !idsEnBase.has(a.id))]
}
