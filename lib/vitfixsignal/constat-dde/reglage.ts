// ── Vitfix Signal — constat amiable dégât des eaux : réglage d'un cabinet (formes communes) ──────────────────────
//
// Décision du 07/12/2026 : la proposition est INACTIVE PAR DÉFAUT et s'active cabinet par cabinet (migration
// 20261207d, non appliquée). Deux réglages distincts et datés, pour deux accords écrits distincts du cabinet (relecture
// juridique du 07/12/2026, R7) : proposer le constat ; montrer son logo sur la PAGE du constat (jamais sur le
// document). L'adresse du cabinet, inscrite avec son nom dans la rubrique « syndic » du constat, est exigée pour activer.
// Module sans dépendance serveur : importé par la route, par la page publique et par l'écran de réglage.

export const ADRESSE_CONSTAT_DDE_MIN = 10
export const ADRESSE_CONSTAT_DDE_MAX = 200
/**
 * Aucun caractère de contrôle ni séparateur de ligne ou de paragraphe Unicode (U+2028, U+2029 : correction du
 * 08/12/2026) : l'adresse tient sur une ligne, dans le navigateur, dans la route et dans la base. M\u00eame r\u00e8gle pour le nom
 * du r\u00e9sident montr\u00e9 \u00e0 l'invit\u00e9 d'un lien du constat (liens.ts).
 */
export const UNE_LIGNE_SANS_CONTROLE_QR = /^[^\u0000-\u001f\u007f-\u009f\u2028\u2029]*$/

/** Colonnes du réglage sur signalements_qr_cabinets ; absentes tant que la migration 20261207d manque. */
export const COLONNES_CONSTAT_DDE_QR = 'constat_dde_active_le, constat_dde_logo_le, constat_dde_adresse'
/**
 * Colonnes Signal'Eau du réglage (plan du 09/12/2026, migration 20261209) : couleurs de l'outil et lien d'invitation de
 * l'autre partie ; absentes tant que cette migration manque (couleurs par défaut, pas de lien).
 */
export const COLONNES_SIGNALEAU_QR = 'constat_dde_couleur_principale, constat_dde_couleur_accent, constat_dde_lien_active_le'
/** Couleur réglée par le cabinet : « #rrggbb » en minuscules (contrainte de la base, relue à la lecture). */
export const FORMAT_COULEUR_SIGNALEAU = /^#[0-9a-f]{6}$/

/** Couleurs de l'outil Signal'Eau aux couleurs du cabinet ; null : couleur par défaut de l'outil. */
export type HabillageSignalEauQr = { couleurPrincipale: string | null; couleurAccent: string | null }

/** Réglage d'un cabinet, tel que l'espace le lit et l'écrit. */
export interface ReglageConstatDdeQr {
  /** Proposition activée. */
  active: boolean
  /** Date d'activation (ISO) ; null : inactive. */
  activeLe: string | null
  /** Accord du cabinet pour son logo sur la page du constat. */
  logo: boolean
  /** Date de cet accord (ISO) ; null : aucun. */
  logoLe: string | null
  /** Adresse du cabinet pour la rubrique « syndic » ('' : aucune). */
  adresse: string
  /** Couleur principale de l'outil (« #rrggbb ») ; null : celle de l'outil. */
  couleurPrincipale: string | null
  /** Couleur d'accent de l'outil (« #rrggbb ») ; null : celle de l'outil. */
  couleurAccent: string | null
  /** Le résident peut inviter l'autre partie par un lien. */
  lien: boolean
  /** Date d'activation du lien (ISO) ; null : lien éteint. */
  lienLe: string | null
}

/** Ce que la page publique d'un cabinet qui a activé la proposition reçoit : rien d'autre. */
export interface ConstatDdePageQr extends HabillageSignalEauQr {
  cabinetNom: string
  cabinetAdresse: string
  /** Le logo du cabinet peut paraître sur la page du constat (accord enregistré). */
  logo: boolean
  /** Le résident peut inviter l'autre partie par un lien. */
  lien: boolean
}

const dateOuNull = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
/** Couleur lue : « #rrggbb » seulement, sinon null (rien d'autre n'atteint le style de la page). */
const couleurOuNull = (v: unknown): string | null => (typeof v === 'string' && FORMAT_COULEUR_SIGNALEAU.test(v) ? v : null)

/**
 * Réglage d'après une ligne de signalements_qr_cabinets (colonnes du réglage) ; colonnes Signal'Eau absentes de la
 * ligne (migration 20261209 non appliquée) : couleurs par défaut, lien éteint.
 */
export function reglageConstatDdeDepuisLigneQr(ligne: Readonly<Record<string, unknown>>): ReglageConstatDdeQr {
  const activeLe = dateOuNull(ligne.constat_dde_active_le)
  const logoLe = dateOuNull(ligne.constat_dde_logo_le)
  const lienLe = dateOuNull(ligne.constat_dde_lien_active_le)
  return {
    active: activeLe !== null, activeLe, logo: logoLe !== null, logoLe,
    adresse: typeof ligne.constat_dde_adresse === 'string' ? ligne.constat_dde_adresse : '',
    couleurPrincipale: couleurOuNull(ligne.constat_dde_couleur_principale),
    couleurAccent: couleurOuNull(ligne.constat_dde_couleur_accent),
    lien: lienLe !== null, lienLe,
  }
}

/** Adresse saisie, prête à comparer et à enregistrer : espaces de début et de fin retirés. */
export const adresseSaisieConstatDdeQr = (saisie: string): string => saisie.trim()

/** L'adresse (déjà nettoyée) est-elle acceptable ? Vide : oui (aucune adresse) ; sinon 10 à 200 caractères, une ligne. */
export function adresseConstatDdeValideQr(adresse: string): boolean {
  if (adresse === '') return true
  const longueur = Array.from(adresse).length
  return longueur >= ADRESSE_CONSTAT_DDE_MIN && longueur <= ADRESSE_CONSTAT_DDE_MAX && UNE_LIGNE_SANS_CONTROLE_QR.test(adresse)
}
