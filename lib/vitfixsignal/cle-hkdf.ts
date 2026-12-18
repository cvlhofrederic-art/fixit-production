// ── Vitfix Signal — clés HMAC dérivées (HKDF-SHA-256) du secret des liens de diffusion ──────────────────────────────
//
// Extrait de lib/vitfixsignal/diffusion-lien.ts, code inchangé sous des noms exportés (plan Signal'Eau du 09/12/2026,
// tâche 2), pour qu'un second usage dérive sa clé du même secret sans dupliquer la dérivation ni la lecture du secret :
//   - liens de désinscription des diffusions (lib/vitfixsignal/diffusion-lien.ts) : info « vitfixsignal-desinscription-v1 »,
//     et l'ancien contexte pendant la transition du renommage ;
//   - preuve de signalement du constat amiable dégât des eaux (lib/vitfixsignal/constat-dde/preuve.ts) : info
//     « vitfixsignal-constat-preuve-v1 ».
// Le contexte (info HKDF) sépare les usages : une clé dérivée pour l'un ne vérifie rien de l'autre.
// Secret DÉDIÉ VITFIXSIGNAL_CLE_LIENS_DIFFUSION (wrangler secret put ; 32 caractères au moins), lu par
// lib/vitfixsignal/variables.ts (seul endroit de lecture) ; sel « vitfix ».
//
// Module sans dépendance serveur (Web Crypto seulement). Aucune valeur n'est journalisée ici.

import { lireVariableQr, type EnvVitfixSignalQr } from '@/lib/vitfixsignal/variables'

/** Longueur minimale du secret : en dessous, il est traité comme absent (une clé courte se devine hors ligne). */
export const LONGUEUR_MIN_CLE_LIENS_DIFFUSION_QR = 32

const encodeur = new TextEncoder()

/** Secret utilisable (rogné, 32 caractères au moins), sinon null. */
export function secretUtilisableQr(valeur: string | undefined): string | null {
  const secret = (valeur ?? '').trim()
  return secret.length >= LONGUEUR_MIN_CLE_LIENS_DIFFUSION_QR ? secret : null
}

/** Clé courante des liens (rognée, 32 caractères au moins), sinon null. */
export const secretCourantLiensQr = (env: EnvVitfixSignalQr): string | null =>
  secretUtilisableQr(lireVariableQr('VITFIXSIGNAL_CLE_LIENS_DIFFUSION', env))

// Clés dérivées, par contexte et par secret. Liens de désinscription : la clé courante, la précédente et, pendant la
// transition, celle encore posée sous l'ancien nom du secret, sous les deux formes vérifiées (six au plus) ; preuve du
// constat : la clé courante (une de plus). Une dérivation échouée n'est pas gardée.
const clesEnCache = new Map<string, Promise<CryptoKey>>()
const TAILLE_MAX_CACHE = 8

/** Clé HMAC-SHA-256 (signer, vérifier) dérivée du secret par HKDF-SHA-256, sel « vitfix », contexte `info`. */
export function cleHmacHkdfQr(secret: string, info: string): Promise<CryptoKey> {
  // Le contexte ne contient jamais de saut de ligne : la clé du cache est sans ambiguïté.
  const entree = `${info}\n${secret}`
  const enCache = clesEnCache.get(entree)
  if (enCache) return enCache
  if (clesEnCache.size >= TAILLE_MAX_CACHE) clesEnCache.clear()
  const cle = crypto.subtle
    .importKey('raw', encodeur.encode(secret), 'HKDF', false, ['deriveKey'])
    .then((base) => crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: encodeur.encode('vitfix'), info: encodeur.encode(info) },
      base,
      { name: 'HMAC', hash: 'SHA-256', length: 256 },
      false,
      ['sign', 'verify'],
    ))
  cle.catch(() => clesEnCache.delete(entree))
  clesEnCache.set(entree, cle)
  return cle
}
