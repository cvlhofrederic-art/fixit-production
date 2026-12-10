// ── Vitfix Signal — constat Signal'Eau : formes communes, sans aucune dépendance ────────────────────────────────────
//
// Vague de correction du lot 1 (10/12/2026). Ce que la page publique du QR code doit connaître du constat sans charger
// ni zod (schémas de lib/vitfixsignal/constat-dde/liens.ts), ni le modèle Signal'Eau, ni la dérivation de clé
// (lib/vitfixsignal/constat-dde/preuve.ts) : la forme d'une preuve, celle d'un jeton de lien, les rôles d'un lien, la
// règle « signature ou photo » et les clés des origines du dégât. Module sans aucun import (garde :
// tests/lib/vitfixsignal-constat-dde-formes.test.ts) ; liens.ts, preuve.ts et le modèle Signal'Eau rendent les mêmes
// objets sous leurs noms d'origine.

/**
 * Origines du dégât (écran « D'où vient l'eau ? »), dans l'ordre de la v2. Le modèle Signal'Eau
 * (lib/vitfixsignal/signaleau/modele.ts, ORIGINES_SIGNALEAU) décrit chacune sous ces mêmes clés et porte seul leurs
 * libellés ; ici, de quoi reconnaître un constat commencé (stockage.ts) sans charger le modèle dans la page du QR code.
 */
export const CLES_ORIGINES_SIGNALEAU = ['voisin', 'communes', 'chezmoi', 'inconnu'] as const
export type CleOrigineSignalEau = (typeof CLES_ORIGINES_SIGNALEAU)[number]

/** Origine connue ; toute autre valeur, même gardée sur l'appareil (« constructor », '' …), n'en est pas une. */
export function estOrigineSignalEau(valeur: unknown): valeur is CleOrigineSignalEau {
  return typeof valeur === 'string' && (CLES_ORIGINES_SIGNALEAU as readonly string[]).includes(valeur)
}

/** Qui peut être invité à remplir l'autre partie. */
export const ROLES_LIEN_CONSTAT = ['voisin', 'syndic'] as const
export type RoleLienConstatQr = (typeof ROLES_LIEN_CONSTAT)[number]

/** Jeton d'un lien et clé de suivi : 32 octets aléatoires en hexadécimal minuscule. */
export const FORMAT_JETON_LIEN_CONSTAT = /^[0-9a-f]{64}$/

/**
 * Forme d'une preuve : deux UUID en minuscules, l'expiration (10 chiffres) et le HMAC (64 hex), séparés par des points.
 * Classes de longueur fixe, aucun quantificateur imbriqué : aucun retour arrière possible.
 */
export const FORMAT_PREUVE_CONSTAT_QR =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.\d{10}\.[0-9a-f]{64}$/

/**
 * Preuve (ou jeton) dans un corps reçu : bornée ici, au-dessus de sa longueur exacte ; sa forme et sa signature sont
 * vérifiées par le serveur (403, jamais 400).
 */
export const PREUVE_LONGUEUR_MAX = 200

/**
 * Densité d'écran au plus prise par la zone de signature (SignatureConstatDdeQr). Un téléphone ne dépasse pas 4 ; un zoom
 * fort du navigateur va au-delà. Bornée ici pour que l'image tracée tienne sous le plafond d'une signature de lien
 * (SIGNATURE_LARGEUR_MAX et SIGNATURE_HAUTEUR_MAX ; audit du lot 2, B4).
 */
export const DENSITE_SIGNATURE_MAX = 5

/**
 * Dimensions d'une signature, au plus (pixels) : une zone de 112 px de haut et, au plus, de la largeur de l'outil
 * (480 px), à la densité la plus forte, soit 2400 × 560. La hauteur de la zone suit la taille de la police (rem) : avec
 * une grande police, la zone dépasse ces 112 px ; l'image tracée est alors réduite pour tenir sous ce plafond
 * (imageSignatureConstatDde), jamais agrandie. Contrôlé sur toute signature reçue par un lien (liens.ts,
 * signaturePngAdmiseQr). Ici, et non dans liens.ts, pour que la zone de signature ne charge pas zod (correction du
 * tour 1 de la tâche 16, S1).
 */
export const SIGNATURE_LARGEUR_MAX = 480 * DENSITE_SIGNATURE_MAX
export const SIGNATURE_HAUTEUR_MAX = 112 * DENSITE_SIGNATURE_MAX

/** Champs de l'étape « Signatures » du modèle (« Fait à », « Le ») : du texte, pas une signature. */
const CHAMPS_ETAPE_SIGNATURES: ReadonlySet<string> = new Set(['sig_lieu', 'sig_date'])
/**
 * Fichier embarqué (data URL : « data: », un type MIME, puis « ; » ou « , »), quelle que soit la casse ; espaces de
 * tête ignorés. Un texte libre qui commence par « Data : » n'en est pas un.
 */
const IMAGE_EMBARQUEE = /^\s*data:[a-z-]+\/[a-z0-9.+-]+[;,]/i

/**
 * Réponse qui ressemble à une signature ou à une photo : clé qui la nomme (sig, sigs, sigA, sig_a, signature, photo,
 * photos…, hors des champs « Fait à » et « Le ») ou image embarquée (data URL), seule ou dans une liste. Même règle pour
 * l'instantané d'un lien (serveur) et pour les réponses gardées sur l'appareil (stockage.ts).
 */
export function reponseSignatureOuPhoto(cle: string, valeur: unknown): boolean {
  const nom = cle.toLowerCase()
  const nomme = (nom.startsWith('sig') && !CHAMPS_ETAPE_SIGNATURES.has(nom)) || nom.includes('signature') || nom.includes('photo')
  if (nomme) return true
  if (typeof valeur === 'string') return IMAGE_EMBARQUEE.test(valeur)
  return Array.isArray(valeur) && valeur.some((v) => typeof v === 'string' && IMAGE_EMBARQUEE.test(v))
}
