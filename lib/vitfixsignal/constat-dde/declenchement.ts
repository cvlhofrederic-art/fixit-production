// ── Vitfix Signal — constat amiable dégât des eaux : quand le proposer ───────────────────────────────────────────
//
// Décision du 07/12/2026 : après un signalement, l'écran de confirmation propose de préparer un constat amiable dégât
// des eaux quand QUATRE conditions sont réunies, toutes évaluées dans le navigateur (rien n'est enregistré ni compté
// côté serveur : ni « proposition affichée », ni « clic ») :
//   1. la page est en français (le constat est un usage français : jamais sur une page en portugais) ;
//   2. le signalement porte sur le LOGEMENT, pas sur les parties communes ;
//   3. son type est « plomberie » ou « dégât des eaux » (libellés exacts de la liste française du formulaire) ;
//   4. le cabinet a activé la proposition (réglage inactif par défaut, lib/vitfixsignal/constat-dde/reglage.ts).
// Demande du 09/12/2026 : la liste sépare le dégât des eaux des autres sinistres (« Incendie ou autre sinistre »), pour qui
// le constat ne convient pas : ce type ne déclenche rien.

import { TYPES_PROBLEME } from '@/lib/coproprietaire/textes'

// Ce module est importé par la page publique du QR code : il ne lève JAMAIS d'erreur à son chargement (correction du
// 08/12/2026). Un libellé qui ne se trouve plus dans la liste ne déclenche simplement plus rien — au pire, aucune
// proposition — et c'est le test de garde (libellés exacts attendus) qui signale le changement, pas une page cassée.
const DEBUTS_CONSTAT_DDE = ['Plomberie (', 'Dégât des eaux ('] as const

/** Types de problème du formulaire (liste française) qui déclenchent la proposition ; vide si aucun n'est trouvé. */
export const TYPES_CONSTAT_DDE: readonly string[] = DEBUTS_CONSTAT_DDE.flatMap((debut) => {
  const trouve = TYPES_PROBLEME.fr.find((t) => t.startsWith(debut))
  return trouve ? [trouve] : []
})

export interface ContexteConstatDde {
  /** Langue de la page du QR code (celle du cabinet). */
  langue: string
  /** Lieu choisi dans le formulaire : « logement » ou « communes » ('' : non renseigné). */
  lieu: string
  /** Type de problème choisi (libellé de la liste). */
  type: string
  /** Réglage du cabinet : proposition activée. */
  active: boolean
}

/** Les quatre conditions sont-elles réunies ? */
export function proposerConstatDde({ langue, lieu, type, active }: Readonly<ContexteConstatDde>): boolean {
  return active === true && langue === 'fr' && lieu === 'logement' && TYPES_CONSTAT_DDE.includes(type)
}
