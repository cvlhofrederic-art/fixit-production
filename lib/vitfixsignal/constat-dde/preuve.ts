// ── Vitfix Signal — constat amiable dégât des eaux : preuve de signalement ────────────────────────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 2. Jeton signé que la route de dépôt (POST /api/vitfixsignal/signalements) rend
// quand le constat est proposé (lib/vitfixsignal/constat-dde/declenchement.ts, réglage du cabinet actif). La création
// d'un lien d'invitation de la partie B et la demande de devis l'exigeront : le seul jeton du QR code, imprimé sur
// l'affiche de l'immeuble, ne suffit pas ; il faut avoir déposé un signalement depuis cette page.
//
// Forme : `<signalementId>.<coproprieteId>.<expiration>.<hmac>` — identifiants UUID (forme de la base, minuscules),
// expiration en secondes depuis l'époque (10 chiffres), HMAC-SHA-256 en hexadécimal (64). Valable 30 jours. Message
// signé : tableau JSON ['v1', signalementId, coproprieteId, expiration], sans ambiguïté.
// Clé : HMAC-SHA-256 dérivée par HKDF-SHA-256 (sel « vitfix », info « vitfixsignal-constat-preuve-v1 ») du secret des
// liens de diffusion VITFIXSIGNAL_CLE_LIENS_DIFFUSION (lib/vitfixsignal/cle-hkdf.ts) : le contexte sépare les usages,
// un jeton de désinscription ne vaut rien comme preuve, et inversement. Seule la clé COURANTE signe et vérifie : après
// une rotation du secret, les preuves déjà rendues ne valent plus (les écrans proposent alors d'imprimer le constat).
//
// Rien n'est stocké : la preuve se vérifie par sa signature. Elle ne contient ni donnée du déclarant, ni le jeton du QR
// code, ni le cabinet. Vérification par crypto.subtle.verify (comparaison à temps constant) ; une forme fausse est
// refusée par une regex sans retour arrière (classes de longueur fixe) AVANT tout calcul.
//
// Module sans dépendance serveur (Web Crypto seulement) : route de dépôt, routes à venir (lien, devis), tests ; le
// navigateur n'en importe que FORMAT_PREUVE_CONSTAT_QR (lib/vitfixsignal/api.ts).

import { cleHmacHkdfQr, secretCourantLiensQr } from '@/lib/vitfixsignal/cle-hkdf'
import type { EnvVitfixSignalQr } from '@/lib/vitfixsignal/variables'

/** Durée de validité d'une preuve, depuis le dépôt du signalement. */
export const VALIDITE_PREUVE_CONSTAT_JOURS = 30

/** Contexte HKDF de la clé des preuves (distinct de celui des liens de désinscription). */
const INFO_HKDF_PREUVE_CONSTAT = 'vitfixsignal-constat-preuve-v1'

/**
 * Forme d'une preuve : deux UUID en minuscules, l'expiration (10 chiffres) et le HMAC (64 hex), séparés par des points.
 * Classes de longueur fixe, aucun quantificateur imbriqué : aucun retour arrière possible.
 */
export const FORMAT_PREUVE_CONSTAT_QR =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.\d{10}\.[0-9a-f]{64}$/

/** Longueur exacte d'une preuve : 36 + 1 + 36 + 1 + 10 + 1 + 64. */
const LONGUEUR_PREUVE_CONSTAT = 149

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const EXPIRATION_10_CHIFFRES = /^\d{10}$/
const JOUR_S = 86_400
const encodeur = new TextEncoder()

/** Message signé : tableau JSON (cf. lib/vitfixsignal/diffusion-lien.ts). */
const message = (signalementId: string, coproprieteId: string, expiration: string) =>
  encodeur.encode(JSON.stringify(['v1', signalementId, coproprieteId, expiration]))

const enHex = (octets: ArrayBuffer) => Array.from(new Uint8Array(octets), (o) => o.toString(16).padStart(2, '0')).join('')

function depuisHex(hex: string) {
  const octets = new Uint8Array(hex.length / 2)
  for (let i = 0; i < octets.length; i++) octets[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return octets
}

/** Identifiant de la base en minuscules ; TypeError s'il n'a pas la forme d'un UUID (rien d'autre n'entre dans la preuve). */
function uuidExige(id: string): string {
  const minuscules = id.toLowerCase()
  if (!FORMAT_UUID.test(minuscules)) throw new TypeError('[preuve-constat] identifiant hors format')
  return minuscules
}

/**
 * Preuve d'un signalement déposé (identifiants de signalements_qr et de sa copropriété). `maintenant` : instant du dépôt,
 * en millisecondes (Date.now() par défaut) ; expiration = maintenant + 30 jours, arrondie à la seconde inférieure.
 * Clé des liens absente ou trop courte → null (le dépôt rend alors `constatDde: null`). Identifiant hors format UUID
 * → TypeError ; instant hors des dates à 10 chiffres → RangeError ; une panne de Web Crypto rejetterait la promesse.
 */
export async function signerPreuveConstatQr(
  p: { signalementId: string; coproprieteId: string; maintenant?: number },
  env: EnvVitfixSignalQr = process.env,
): Promise<string | null> {
  const secret = secretCourantLiensQr(env)
  if (!secret) return null
  const signalementId = uuidExige(p.signalementId)
  const coproprieteId = uuidExige(p.coproprieteId)
  const expiration = String(Math.floor((p.maintenant ?? Date.now()) / 1000) + VALIDITE_PREUVE_CONSTAT_JOURS * JOUR_S)
  if (!EXPIRATION_10_CHIFFRES.test(expiration)) throw new RangeError('[preuve-constat] instant hors limites')
  const cle = await cleHmacHkdfQr(secret, INFO_HKDF_PREUVE_CONSTAT)
  const hmac = await crypto.subtle.sign('HMAC', cle, message(signalementId, coproprieteId, expiration))
  return `${signalementId}.${coproprieteId}.${expiration}.${enHex(hmac)}`
}

/** Preuve dont la signature est bonne et qui n'a pas expiré. */
export interface PreuveConstatVerifieeQr {
  signalementId: string
  coproprieteId: string
  /** Fin de validité, en millisecondes depuis l'époque (comme Date.now()). */
  expireLe: number
}

/**
 * Vérifie une preuve, dans cet ordre : forme (longueur puis regex, avant tout calcul), clé courante configurée,
 * expiration (valable jusqu'à la seconde d'expiration comprise), signature (crypto.subtle.verify, temps constant).
 * Tout échec → null, sans dire lequel. `maintenant` en millisecondes (Date.now() par défaut ; illisible → null). Ne
 * lit pas la base : la route qui l'exige contrôle ensuite que le signalement et la copropriété existent encore.
 */
export async function verifierPreuveConstatQr(
  preuve: string,
  env: EnvVitfixSignalQr = process.env,
  maintenant: number = Date.now(),
): Promise<PreuveConstatVerifieeQr | null> {
  if (typeof preuve !== 'string' || preuve.length !== LONGUEUR_PREUVE_CONSTAT || !FORMAT_PREUVE_CONSTAT_QR.test(preuve)) return null
  const secret = secretCourantLiensQr(env)
  if (!secret) return null
  const [signalementId, coproprieteId, expiration, hmac] = preuve.split('.')
  const expireLe = Number(expiration) * 1000
  // Instant illisible (NaN, infini) : refusé, jamais tenu pour « pas encore expiré ».
  if (!Number.isFinite(maintenant) || maintenant > expireLe) return null
  const cle = await cleHmacHkdfQr(secret, INFO_HKDF_PREUVE_CONSTAT)
  const valide = await crypto.subtle.verify('HMAC', cle, depuisHex(hmac), message(signalementId, coproprieteId, expiration))
  return valide ? { signalementId, coproprieteId, expireLe } : null
}
