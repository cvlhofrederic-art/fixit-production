// Seaux et dossiers où POST /api/upload range les fichiers envoyés, partagés avec l'effacement des fichiers d'un compte
// (lib/suppression-compte-fichiers.ts, appelé par DELETE /api/user/delete-account) : un seau ou une racine ajoutés ici
// sont aussitôt parcourus à la suppression du compte, sans que les deux listes puissent diverger.
//
// Aucun import : module sans effet de bord, lisible par le serveur comme par un script.

/** Seaux acceptés par /api/upload (liste blanche F11). */
export const SEAUX_DEPOT: readonly string[] = ['artisan-documents', 'profile-photos', 'artisan-photos']

/** Racines acceptées par /api/upload : premier segment du dossier demandé. */
export const DOSSIERS_RACINE: readonly string[] = [
  'misc', 'profiles', 'kbis', 'insurance', 'logos', 'messages', 'clients', 'portfolio',
  'wallet', 'en-quotes', 'syndic-ged', 'syndic-interventions', 'syndic-logos',
]

/**
 * Racines dont le deuxième segment désigne le propriétaire (wallet/{fiche}/…, portfolio/{fiche}, syndic-logos/{compte}) :
 * /api/upload n'y accepte que le compte connecté ou sa fiche. Sous toute autre racine, il insère lui-même le compte de la
 * session en deuxième segment ({racine}/{compte}/…).
 */
export const DOSSIERS_PROPRIETAIRE: readonly string[] = ['wallet', 'portfolio', 'syndic-logos']

/** Racines des cabinets de syndic (GED, interventions, logo) : données des cabinets, jamais effacées avec un compte. */
export const estRacineSyndic = (racine: string): boolean => racine.startsWith('syndic-')

/**
 * Durée de cache des fichiers d'un compte que sa suppression efface (secondes) : /api/upload, /api/artisan-photos, pièces
 * d'inscription (/api/pro/register/finalize et finalize-artisan) et suivi GPS (/api/tracking/update). Une heure, la
 * valeur par défaut de @supabase/storage-js (DEFAULT_FILE_OPTIONS.cacheControl), posée sur chaque envoi pour qu'une
 * mise à jour de la bibliothèque ne l'allonge pas en silence (tests/lib/durees-cache-envois.test.ts). En offre FREE,
 * l'effacement d'un fichier n'invalide pas le cache du CDN de Supabase : la page publique de suppression du compte
 * annonce qu'une copie peut rester servie 24 heures au plus.
 */
export const DUREE_CACHE_DEPOT = '3600'
