// Message d'un enregistrement de l'agenda ou des horaires qui n'a pas eu lieu (absences, créneaux, prestations par
// jour), en français et en portugais européen.
//
// Avant le 28/11/2026, ces échecs passaient en silence : une absence « enregistrée » n'existait que dans le navigateur,
// un créneau refusé ne disait rien. L'écran dit maintenant pourquoi, dans sa langue :
//   - refus du serveur avec un code connu (rôle d'un compte invité, société non résolue…) → son texte traduit ;
//   - session expirée (401), limite de débit (429), serveur injoignable → le motif correspondant ;
//   - tout autre échec → le texte de repli de l'écran. Jamais le texte brut de la route, écrit en français.

import { messageRefusDocuments, type CodeRefusDocuments } from '@/lib/documents/messages-refus'

export interface TexteDeRepli {
  fr: string
  pt: string
}

/** Code de l'échec, d'après le statut HTTP (`null` : aucune réponse du serveur) et le corps rendu par la route. */
function codeDeLEchec(statut: number | null, corps: unknown): CodeRefusDocuments | string | undefined {
  if (statut === null) return 'reseau_indisponible'
  const code = typeof corps === 'object' && corps !== null ? (corps as { code?: unknown }).code : undefined
  if (typeof code === 'string' && code !== '') return code
  if (statut === 401) return 'session_expiree'
  if (statut === 429) return 'trop_de_requetes'
  return undefined
}

/**
 * Texte à afficher pour un enregistrement qui n'a pas eu lieu.
 * `statut` : statut HTTP de la réponse, `null` si le serveur n'a pas répondu (réseau).
 */
export function messageEchecEnregistrement(
  statut: number | null,
  corps: unknown,
  estPt: boolean,
  repli: TexteDeRepli,
): string {
  return messageRefusDocuments({ message: estPt ? repli.pt : repli.fr, code: codeDeLEchec(statut, corps) }, estPt)
}

/** Langue de l'écran, pour un hook qui ne la reçoit pas (le tableau de bord pose `lang` sur la page). */
export function ecranEnPortugais(): boolean {
  return typeof document !== 'undefined' && document.documentElement.lang.startsWith('pt')
}
