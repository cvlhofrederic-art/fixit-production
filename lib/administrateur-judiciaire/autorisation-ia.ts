/**
 * IA par cabinet, en deux niveaux (décision du 18/12/2026) : règle pure, sans base ni secret, importable par l'écran.
 * Le contrôle serveur (autorisation-ia-serveur.ts) relit les deux listes et l'applique dans les deux routes d'IA du
 * module et dans le layout de la page.
 *
 * Deux listes fermées, indépendantes (l'une n'ouvre pas l'autre), chacune suivant une instruction écrite du cabinet
 * qui nomme le niveau :
 * - « texte » : les cinq assistants et le projet de procès-verbal (texte et contexte de la base locale) ;
 * - « pièces » : la lecture de factures et l'analyse de devis (la pièce entière part vers le modèle).
 *
 * Aucune exemption : la règle ne connaît ni rôle, ni profil, ni mode (démonstration ou réel), seulement l'identifiant
 * du cabinet rendu par le contrôle d'accès (acces-cabinet-serveur.ts). Le compte super administrateur n'a l'IA que si
 * son identifiant figure dans la liste, comme celui d'un cabinet.
 *
 * Listes : variables d'environnement AJ_CABINETS_IA_TEXTE et AJ_CABINETS_IA_PIECES, au format de
 * AJ_CABINETS_AUTORISES (identifiants des comptes titulaires, séparés par des virgules), posées hors du dépôt par
 * `wrangler secret put`. Absente, vide ou sans identifiant valable : niveau fermé pour tous.
 */
import { lireCabinetsAutorisesAJ } from '@/lib/administrateur-judiciaire/acces-cabinet'
import type { AgentAJ } from '@/lib/administrateur-judiciaire/ia/contexte-agent'
import type { TacheOutilAJ } from '@/lib/administrateur-judiciaire/ia/outils'

export type NiveauIA = 'texte' | 'pieces'

/** Nom de la variable d'environnement de chaque liste (aucune valeur dans le dépôt). */
export const VARIABLE_CABINETS_IA: Record<NiveauIA, string> = {
  texte: 'AJ_CABINETS_IA_TEXTE',
  pieces: 'AJ_CABINETS_IA_PIECES',
}

/** Fonction d'IA du module : un agent (route « agent ») ou une tâche (route « outils »). */
export type FonctionIA = AgentAJ | TacheOutilAJ

/** Niveau exigé par chaque fonction. Table exhaustive : un nouvel agent ou une nouvelle tâche ne compile pas sans niveau. */
export const NIVEAU_IA_PAR_FONCTION: Record<FonctionIA, NiveauIA> = {
  fixy: 'texte',
  max: 'texte',
  lea: 'texte',
  tempo: 'texte',
  alfredo: 'texte',
  'redaction-pv': 'texte',
  'saisie-facture': 'pieces',
  'analyse-devis': 'pieces',
}

export type ListesIA = Record<NiveauIA, ReadonlySet<string>>

/** Les deux listes lues dans les valeurs des variables (même lecteur que la liste d'accès au module). */
export function lireListesIA(valeurs: Record<NiveauIA, string | null | undefined>): ListesIA {
  return { texte: lireCabinetsAutorisesAJ(valeurs.texte), pieces: lireCabinetsAutorisesAJ(valeurs.pieces) }
}

/** Vrai seulement si le cabinet figure dans la liste du niveau. */
export function iaAutorisee(cabinetId: string, niveau: NiveauIA, listes: ListesIA): boolean {
  const id = cabinetId.trim().toLowerCase()
  return id !== '' && listes[niveau].has(id)
}

/** Code d'erreur des routes d'IA pour un niveau fermé (403). */
export const CODE_IA_NON_ACTIVEE = 'ia_non_activee'
