// ── Vitfix Signal, côté serveur — constat Signal'Eau : plafonds de volume (tour 2 du lot 1, 10/12/2026) ──
//
// Deux contrôles propres à Vitfix Signal, à côté de lib/rate-limit.ts (inchangé) :
//
// 1. Stockage partagé des débits. lib/rate-limit.ts compte dans Upstash quand ses deux variables sont posées, sinon
//    dans la mémoire de l'isolat. En production, un Worker a de nombreux isolats, de courte durée : un compte en mémoire
//    n'y tient aucun plafond. Or la demande de devis (2 par signalement, 5 par copropriété, 50 par jour pour le service)
//    et l'invitation du cabinet (20 par cabinet et par heure, 500 liens par jour pour le service) envoient chacune un
//    e-mail et n'ont que ces comptes pour borner leur volume hors de la base. Sans le stockage partagé, en production,
//    leurs routes refusent donc (503 indisponible) plutôt que d'envoyer sans plafond. Hors production (développement,
//    tests, préversion locale), rien ne change. Le lien du voisin n'est pas concerné : ses limites sont comptées en
//    base et il n'envoie aucun e-mail.
//    Ce contrôle lit les deux variables, comme lib/rate-limit.ts ; il ne voit ni une panne d'Upstash en cours de route
//    ni l'absence du secret de l'empreinte (lib/rate-limit.ts se replie alors en mémoire et l'écrit au journal).
//    « process.env.NODE_ENV » y est écrit en toutes lettres : Next puis OpenNext remplacent cette expression par
//    "production" à la compilation, alors que l'objet process.env du Worker ne porte pas cette clé (OpenNext n'y copie
//    que les variables et secrets du Worker). Lu par une clé calculée ou sur un objet reçu, le contrôle ne verrait
//    jamais la production.
//
// 2. Plafond atteint. Un plafond par copropriété ou pour tout le service qui se remplit dit un usage anormal (ou un
//    plafond trop bas) : avertissement à Sentry, avec le NOM du plafond seul, pris dans une liste fermée ; jamais un
//    identifiant (copropriété, signalement, cabinet, adresse IP) ni une donnée saisie. Une fois par heure et par isolat
//    pour chaque nom : des refus en rafale ne remplissent pas Sentry. Le journal du serveur garde, lui, chaque refus.

import * as Sentry from '@sentry/nextjs'
import { logger } from '@/lib/logger'

const CONTEXTE = '[VITFIX SIGNAL]'
const HEURE_MS = 3_600_000

/** Variables lues pour savoir si le stockage partagé des débits est configuré. */
type EnvDebitsQr = Readonly<Partial<Record<'NODE_ENV' | 'UPSTASH_REDIS_REST_URL' | 'UPSTASH_REDIS_REST_TOKEN', string>>>

/** L'environnement du Worker, chaque variable lue en toutes lettres (voir l'en-tête : NODE_ENV). */
const envDuServeur = (): EnvDebitsQr => ({
  NODE_ENV: process.env.NODE_ENV,
  UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
  UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
})

/**
 * En production, le stockage partagé des débits manque-t-il (l'une des deux variables Upstash absente ou vide) ?
 * Toujours faux hors production.
 */
export function debitsPartagesAbsentsQr(env: EnvDebitsQr = envDuServeur()): boolean {
  if (env.NODE_ENV !== 'production') return false
  return !env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN
}

/** L'erreur « stockage partagé absent » n'est écrite qu'une fois par isolat. */
let stockageAbsentSignale = false

/**
 * À appeler en tête d'une route dont les plafonds ne tiennent que par le stockage partagé : vrai quand elle doit
 * refuser (503 indisponible). L'erreur de configuration va au journal une fois par isolat, sans aucune valeur.
 */
export function stockageDebitsAbsentQr(): boolean {
  if (!debitsPartagesAbsentsQr()) return false
  if (!stockageAbsentSignale) {
    stockageAbsentSignale = true
    logger.error(`${CONTEXTE} constat : stockage partagé des débits absent en production (variables Upstash), devis et invitation du cabinet refusés`)
  }
  return true
}

/** Plafonds de volume du constat signalés à Sentry : liste fermée, aucun nom ne porte de donnée. */
export type PlafondConstatQr =
  | 'devis_copropriete' | 'devis_service' | 'liens_copropriete' | 'liens_service' | 'invitations_copropriete'

/** Dernier avertissement envoyé pour chaque plafond (horloge de l'isolat). */
const derniersSignalements = new Map<PlafondConstatQr, number>()

/**
 * Plafond atteint : avertissement à Sentry, le nom du plafond seul, au plus une fois par heure et par isolat pour
 * chaque nom. Ne lève jamais : un échec de Sentry ne change pas la réponse de la route.
 */
export function signalerPlafondConstatQr(plafond: PlafondConstatQr): void {
  const maintenant = Date.now()
  const dernier = derniersSignalements.get(plafond)
  if (dernier !== undefined && maintenant - dernier < HEURE_MS) return
  derniersSignalements.set(plafond, maintenant)
  try {
    Sentry.captureMessage(`Vitfix Signal, constat : plafond atteint (${plafond})`, {
      level: 'warning', tags: { module: 'vitfixsignal-constat', plafond },
    })
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} constat : avertissement de plafond non envoyé`, { plafond, exception: e instanceof Error ? e.name : 'inconnue' })
  }
}

/** Tests : oublie les avertissements et l'erreur déjà écrits par cet isolat. */
export function reinitialiserPlafondsConstatQr(): void {
  stockageAbsentSignale = false
  derniersSignalements.clear()
}
