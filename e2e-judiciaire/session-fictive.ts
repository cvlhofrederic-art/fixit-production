/**
 * Session fictive des parcours E2E du module administrateur judiciaire (voie A, décision du 16/12/2026), sans
 * Playwright : les fixtures la posent dans le navigateur, le garde-fou Vitest la passe au vrai middleware
 * (tests/securite/e2e-judiciaire-garde-fous.test.ts).
 *
 * Le cookie ne porte AUCUN rôle : le middleware ne peut tenir le sien que du faux serveur (getUser). Un rôle écrit dans
 * le cookie imite un cookie trafiqué, que seul getSession lirait : acces.spec.ts s'en sert pour prouver que le rôle ne
 * vient jamais du cookie.
 */

export type Role = 'syndic' | 'artisan'

/** Cookie lu par le client Supabase du middleware pour l'adresse http://127.0.0.1:54399 (« sb-<1er label>-auth-token »). */
export const NOM_COOKIE_SESSION = 'sb-127-auth-token'

/**
 * Identifiant FICTIF du compte des parcours (même valeur dans la réponse du faux serveur, faux-serveur-auth.mjs). C'est
 * aussi le seul cabinet de AJ_CABINETS_AUTORISES dans le job e2e-judiciaire de tests.yml (accès réservé au cabinet, #1026).
 */
export const ID_COMPTE_FICTIF = '00000000-0000-4000-8000-0000000000e2'

/** Jeton d'accès opaque (sans forme JWT) que le faux serveur reconnaît pour ce rôle (compte ID_COMPTE_FICTIF). */
export const jetonFictif = (role: Role): string => `jeton-fictif-e2e-${role}`

/**
 * Compte syndic FICTIF d'un autre cabinet : UUID valable, absent de AJ_CABINETS_AUTORISES du job e2e-judiciaire. Le faux
 * serveur le rend pour JETON_SYNDIC_HORS_LISTE ; acces.spec.ts s'en sert pour prouver le refus du layout du module (#1026).
 */
export const ID_COMPTE_HORS_LISTE = '00000000-0000-4000-8000-0000000000e3'

/** Jeton d'accès opaque du compte syndic hors liste. */
export const JETON_SYNDIC_HORS_LISTE = 'jeton-fictif-e2e-syndic-hors-liste'

/** Jeton que le faux serveur ne reconnaît pas : 401, noté à son relevé. */
export const JETON_INCONNU = 'jeton-inconnu-e2e'

/**
 * Valeur du cookie de session lu par le client Supabase du middleware : « base64- » suivi du JSON de la session en
 * base64url. Expiration en 2100 : aucun renouvellement demandé. `roleEcritDansLeCookie` : cookie trafiqué (voir en-tête).
 */
export function valeurCookieSession(jeton: string, roleEcritDansLeCookie?: string): string {
  const session = {
    access_token: jeton,
    refresh_token: 'sans-objet-e2e',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: 4102444800,
    user: {
      id: ID_COMPTE_FICTIF,
      aud: 'authenticated',
      email: 'gestionnaire@exemple.test',
      app_metadata: roleEcritDansLeCookie ? { role: roleEcritDansLeCookie } : {},
    },
  }
  return `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`
}

/** En-tête Cookie d'une requête faite sans navigateur (acces.spec.ts). */
export const enTeteCookieSession = (jeton: string, roleEcritDansLeCookie?: string): string =>
  `${NOM_COOKIE_SESSION}=${valeurCookieSession(jeton, roleEcritDansLeCookie)}`
