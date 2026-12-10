// ── Vitfix Signal — constat amiable dégât des eaux : couleurs de l'outil Signal'Eau réglées par cabinet ──────────
//
// Plan Signal'Eau du 09/12/2026 (tâche 8). L'outil écrit en blanc sur la couleur principale (boutons) et pose la couleur
// d'accent sur son fond blanc (titres, repères, contours). Une couleur n'est acceptée que si son contraste WCAG 2.1
// contre le blanc atteint 4,5 (principale : texte courant, critère 1.4.3) ou 3 (accent : grands titres et éléments
// d'interface, critères 1.4.3 et 1.4.11), sans arrondi. La base n'accepte que « #rrggbb » en minuscules
// (FORMAT_COULEUR_SIGNALEAU) : la saisie est normalisée avant l'envoi et avant l'appel à la base, et le serveur refait
// ce contrôle (jamais de confiance dans le navigateur).
// Module sans dépendance serveur : importé par la route, par la validation et par la fenêtre de réglage.

/** Contraste minimal de la couleur principale contre le blanc (texte blanc des boutons). */
export const CONTRASTE_PRINCIPALE_MIN_QR = 4.5
/** Contraste minimal de la couleur d'accent contre le blanc (fond de l'outil). */
export const CONTRASTE_ACCENT_MIN_QR = 3

const BLANC = '#ffffff'
/** « #rgb » ou « #rrggbb », chiffres hexadécimaux seulement (aucune répétition imbriquée : pas de retour arrière). */
const SAISIE_COULEUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/**
 * Saisie « #ABC » ou « #AABBCC » (espaces autour tolérés) → « #aabbcc », la forme que la base accepte
 * (FORMAT_COULEUR_SIGNALEAU de reglage.ts) ; toute autre saisie → null.
 */
export function normaliserCouleurQr(saisie: string): string | null {
  const s = saisie.trim()
  if (!SAISIE_COULEUR.test(s)) return null
  const chiffres = s.slice(1).toLowerCase()
  return `#${chiffres.length === 3 ? Array.from(chiffres, (c) => c + c).join('') : chiffres}`
}

/** Composante sRGB (0 à 255) → valeur linéaire (WCAG 2.1, seuil 0,04045 de la norme sRGB). */
function lineaire(octet: number): number {
  const c = octet / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** Luminance relative d'une couleur déjà normalisée « #rrggbb ». */
function luminance(couleur: string): number {
  const canal = (debut: number) => lineaire(Number.parseInt(couleur.slice(debut, debut + 2), 16))
  return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5)
}

/** Rapport de contraste WCAG 2.1 entre deux couleurs (1 à 21, même valeur dans les deux sens) ; saisie illisible : NaN. */
export function contrasteCouleursQr(a: string, b: string): number {
  const ca = normaliserCouleurQr(a)
  const cb = normaliserCouleurQr(b)
  if (ca === null || cb === null) return Number.NaN
  const la = luminance(ca)
  const lb = luminance(cb)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** Couleur principale acceptable : contraste d'au moins 4,5 contre le blanc (saisie illisible : non). */
export const couleurPrincipaleAcceptableQr = (c: string): boolean => contrasteCouleursQr(c, BLANC) >= CONTRASTE_PRINCIPALE_MIN_QR

/** Couleur d'accent acceptable : contraste d'au moins 3 contre le blanc (saisie illisible : non). */
export const couleurAccentAcceptableQr = (c: string): boolean => contrasteCouleursQr(c, BLANC) >= CONTRASTE_ACCENT_MIN_QR

export type RoleCouleurQr = 'principale' | 'accent'

/** Contrôle d'une saisie de la fenêtre : vide = couleur par défaut de l'outil (null). */
export type ControleCouleurQr =
  | { ok: true; couleur: string | null }
  | { ok: false; motif: 'format' }
  | { ok: false; motif: 'contraste'; ratio: number }

export function controlerCouleurQr(saisie: string, role: RoleCouleurQr): ControleCouleurQr {
  if (saisie.trim() === '') return { ok: true, couleur: null }
  const couleur = normaliserCouleurQr(saisie)
  if (couleur === null) return { ok: false, motif: 'format' }
  const acceptable = role === 'principale' ? couleurPrincipaleAcceptableQr(couleur) : couleurAccentAcceptableQr(couleur)
  return acceptable ? { ok: true, couleur } : { ok: false, motif: 'contraste', ratio: contrasteCouleursQr(couleur, BLANC) }
}

const FORMAT_RATIO = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

/**
 * Rapport affiché à l'écran : virgule décimale, deux chiffres au plus, TRONQUÉ (4,478 → « 4,47 ») pour qu'une couleur
 * refusée n'affiche jamais le seuil qu'elle n'atteint pas.
 */
export const contrasteAfficheQr = (ratio: number): string => FORMAT_RATIO.format(Math.floor(ratio * 100) / 100)
