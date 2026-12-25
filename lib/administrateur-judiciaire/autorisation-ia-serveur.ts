/**
 * IA par cabinet, en deux niveaux (décision du 18/12/2026) : lecture serveur des deux listes, appliquée dans les deux
 * routes d'IA du module (agent, outils) et dans le layout de la page, APRÈS l'accès réservé au cabinet
 * (acces-cabinet-serveur.ts, inchangé) dont elle reçoit l'identifiant du cabinet. La règle est dans autorisation-ia.ts.
 *
 * Les deux secrets (AJ_CABINETS_IA_TEXTE, AJ_CABINETS_IA_PIECES) sont relus à CHAQUE appel, sans cache : un retrait
 * vaut dès l'appel suivant. Fermé par défaut : secret absent, vide ou illisible → niveau fermé pour tous, compte super
 * administrateur compris. Journaux sans donnée personnelle ni identifiant (contexte, niveau).
 */
import { NextResponse } from 'next/server'
import { getSecret } from '@/lib/env'
import { logger } from '@/lib/logger'
import {
  CODE_IA_NON_ACTIVEE,
  VARIABLE_CABINETS_IA,
  iaAutorisee,
  lireListesIA,
  type NiveauIA,
} from '@/lib/administrateur-judiciaire/autorisation-ia'

const JOURNAL = '[administrateur-judiciaire/ia]'

/** Niveaux ouverts au cabinet : relit les deux secrets, sans cache. Erreur de lecture : tout fermé, journalisé. */
export async function niveauxIAOuverts(cabinetId: string): Promise<Record<NiveauIA, boolean>> {
  try {
    const [texte, pieces] = await Promise.all([getSecret(VARIABLE_CABINETS_IA.texte), getSecret(VARIABLE_CABINETS_IA.pieces)])
    const listes = lireListesIA({ texte, pieces })
    return { texte: iaAutorisee(cabinetId, 'texte', listes), pieces: iaAutorisee(cabinetId, 'pieces', listes) }
  } catch (err) {
    logger.error(`${JOURNAL} lecture des listes impossible`, { erreur: err instanceof Error ? err.name : 'inconnue' })
    return { texte: false, pieces: false }
  }
}

/** 403 { error: 'ia_non_activee' }, journalisé (contexte, niveau), sans identifiant ni motif dans la réponse. */
export function refusIANonActivee(contexte: 'agent' | 'outils', niveau: NiveauIA | 'tous'): NextResponse {
  logger.warn(`${JOURNAL} IA non activée`, { contexte, niveau })
  return NextResponse.json({ error: CODE_IA_NON_ACTIVEE }, { status: 403 })
}
