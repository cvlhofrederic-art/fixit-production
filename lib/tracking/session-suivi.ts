// Session de suivi GPS : objet {token}.json du bucket privé « tracking », écrit par /api/tracking/update
// et relu par la page publique /tracking/[token] (GET sans session).
//
// Le jeton (lib/security/tracking-token.ts) n'est lié à aucun compte en base : pour qu'un compte
// authentifié ne puisse pas écraser ni supprimer la session d'un autre artisan, /api/tracking/update
// enregistre le compte qui l'alimente (artisan_user_id) et chaque écriture ou suppression suivante
// vérifie que c'est le même. Ce champ ne sort jamais du serveur (retiré de la réponse publique).
//
// Index par compte (27/11/2026) : /api/tracking/update écrit aussi, AVANT la session, un objet vide
// proprietaires/{compte}/{jeton} ; DELETE /api/tracking/[token] l'efface avec la session. C'est par ce dossier que la
// suppression du compte (lib/suppression-compte-fichiers.ts) retrouve toutes ses sessions, quel que soit leur âge,
// sans lire celles des autres comptes. Seul le serveur écrit dans ce seau privé (aucune règle d'accès pour les
// comptes, migration 20260612000004). Une session écrite avant l'index n'a pas d'entrée.
import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { buildStoragePath } from '@/lib/security/storage-path'

export const BUCKET_SUIVI = 'tracking'

/** Nom du champ, dans l'objet JSON, du compte qui alimente la session. */
export const CHAMP_PROPRIETAIRE_SUIVI = 'artisan_user_id'

/** Racine de l'index des sessions par compte, dans le seau du suivi. */
export const DOSSIER_INDEX_SUIVI = 'proprietaires'

/** Objet de la session d'un jeton au format émis (lib/security/tracking-token.ts) : {jeton}.json à la racine du seau. */
export const cheminSessionSuivi = (jeton: string): string => buildStoragePath(`${jeton}.json`)

/** Entrée de l'index d'un compte pour un jeton : proprietaires/{compte}/{jeton} (segments vérifiés). */
export const cheminIndexSuivi = (compte: string, jeton: string): string => buildStoragePath(DOSSIER_INDEX_SUIVI, compte, jeton)

/**
 * Compte qui alimente une session déjà écrite ; null si la session n'existe pas, est illisible ou a été
 * écrite avant que ce champ n'existe (elle est alors reprise par le premier compte qui la met à jour).
 */
export async function proprietaireSessionSuivi(chemin: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.storage.from(BUCKET_SUIVI).download(chemin)
  if (error || !data) {
    // Objet absent : session nouvelle. Tout autre échec est journalisé (sans le chemin).
    if (error && !/not found/i.test(error.message)) {
      logger.warn('[tracking] lecture de la session de suivi', { message: error.message })
    }
    return null
  }
  try {
    const session = JSON.parse(await data.text()) as Record<string, unknown>
    const proprietaire = session[CHAMP_PROPRIETAIRE_SUIVI]
    return typeof proprietaire === 'string' && proprietaire.length > 0 ? proprietaire : null
  } catch (e) {
    logger.warn('[tracking] session de suivi illisible', { message: e instanceof Error ? e.message : String(e) })
    return null
  }
}
