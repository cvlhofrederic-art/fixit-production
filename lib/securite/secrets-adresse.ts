// lib/securite/secrets-adresse.ts
//
// Des adresses du site portent un secret qui suffit à agir sans compte : « ?token= » d'une invitation d'équipe ou de
// résident et d'une annonce de travaux, « ?token_hash= » d'un nouveau mot de passe, jeton d'un suivi (/tracking/) ou d'une
// offre de fournisseur (/rfq/repondre/). Leur valeur est effacée de ce que gardent la mesure d'audience
// (lib/analytics.ts) et Sentry (lib/vitfixsignal/sentry-desinscription.ts) ; l'adresse ouverte, elle, ne change pas.
// Module pur, sans dépendance : chargé aussi par sentry.server.config.ts et sentry.edge.config.ts.

/** Paramètre dont le nom contient « token », dans la requête ou le fragment, ou en tête (query_string de Sentry). */
const PARAMETRE = /((?:^|[?&#])[\w-]{0,30}token[\w-]{0,30}=)[^&#\s"'<>]+/gi

/** Jeton dans le chemin, 16 caractères au moins : « /api/tracking/update » reste lisible. */
const CHEMIN = /(\/(?:tracking|rfq\/(?:repondre|offer))\/)[\w-]{16,}/gi

/** Le texte, secret de chaque adresse remplacé par « [jeton] ». */
export const effacerSecretsAdresse = (texte: string): string =>
  texte.replace(PARAMETRE, '$1[jeton]').replace(CHEMIN, '$1[jeton]')
