// Secret transmis tel quel dans un en-tête dédié (x-cron-secret, x-cron-key, x-gmail-webhook-token), sans le préfixe
// « Bearer » de lib/cron/autorisation.ts (test d'intrusion du 18/12/2026, F12 et F13). Même comparaison : à temps
// constant, sur des empreintes SHA-256 de même longueur (ni le contenu ni la longueur du secret ne fuient par la durée
// de la réponse). Secret absent ou vide côté serveur, en-tête absent ou vide : refus, toujours (jamais vide = vide).

import { createHash, timingSafeEqual } from 'crypto'

const empreinte = (valeur: string) => createHash('sha256').update(valeur).digest()

/** L'en-tête porte-t-il exactement le secret attendu ? */
export function secretBrutValide(entete: string | null | undefined, secret: string | null | undefined): boolean {
  if (typeof secret !== 'string' || secret === '' || typeof entete !== 'string' || entete === '') return false
  return timingSafeEqual(empreinte(entete), empreinte(secret))
}
