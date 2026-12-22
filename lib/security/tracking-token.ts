/**
 * Jeton de session de suivi GPS (bucket Storage « tracking », objet {token}.json, écrit et relu en
 * service role). Le seul générateur est genererJetonSuivi(), appelé par l'application mobile
 * (app/(commun)/pro/mobile/page.tsx) : « TRK- » puis 16 octets de crypto.getRandomValues en hexadécimal
 * majuscule (32 caractères), soit 128 bits d'aléa. Chiffres et majuscules seulement : aucun « / », « . »,
 * « \ » ni encodage possible, le jeton sert de nom d'objet tel quel.
 *
 * Avant le 19/12/2026, le jeton était `TRK-{Date.now() en base 36}-{4 caractères de Math.random()}` : une
 * vingtaine de bits d'aléa une fois l'heure connue, alors que la lecture publique GET /api/tracking/[token]
 * rend pendant 24 h le nom de l'artisan, l'adresse de l'intervention et la position. Ce format est refusé
 * (aucune session n'en a été écrite : sans en-tête Authorization, l'espace mobile recevait 401).
 */
export const TRACKING_TOKEN_PATTERN = /^TRK-[0-9A-F]{32}$/

/** Octets d'aléa du jeton : 16, soit 128 bits. */
const OCTETS_JETON_SUIVI = 16

export function genererJetonSuivi(): string {
  const octets = crypto.getRandomValues(new Uint8Array(OCTETS_JETON_SUIVI))
  return `TRK-${Array.from(octets, (o) => o.toString(16).padStart(2, '0')).join('').toUpperCase()}`
}

export function tokenSuiviValide(value: unknown): value is string {
  return typeof value === 'string' && TRACKING_TOKEN_PATTERN.test(value)
}
