// ── Vitfix Signal — constat amiable dégât des eaux : réglage d'un cabinet (formes communes) ──────────────────────
//
// Décision du 07/12/2026 : la proposition est INACTIVE PAR DÉFAUT et s'active cabinet par cabinet (migration
// 20261207d, non appliquée). Deux réglages distincts et datés, pour deux accords écrits distincts du cabinet (relecture
// juridique du 07/12/2026, R7) : proposer le constat ; montrer son logo sur la PAGE du constat (jamais sur le
// document). L'adresse du cabinet, inscrite avec son nom dans la rubrique « syndic » du constat, est exigée pour activer.
// Module sans dépendance serveur : importé par la route, par la page publique et par l'écran de réglage.
// L'adresse tient sur une ligne, dans le navigateur, dans la route et dans la base : règle commune de regles-saisie.ts.

import { UNE_LIGNE_SANS_CONTROLE_QR, contactSurQr, politiqueSureQr, retirerInvisiblesQr } from '@/lib/vitfixsignal/regles-saisie'

export const ADRESSE_CONSTAT_DDE_MIN = 10
export const ADRESSE_CONSTAT_DDE_MAX = 200
/** Colonnes du réglage sur signalements_qr_cabinets ; absentes tant que la migration 20261207d manque. */
export const COLONNES_CONSTAT_DDE_QR = 'constat_dde_active_le, constat_dde_logo_le, constat_dde_adresse'
/**
 * Colonnes Signal'Eau du réglage (plan du 09/12/2026, migration 20261209) : couleurs de l'outil et lien d'invitation de
 * l'autre partie ; absentes tant que cette migration manque (couleurs par défaut, pas de lien).
 */
export const COLONNES_SIGNALEAU_QR = 'constat_dde_couleur_principale, constat_dde_couleur_accent, constat_dde_lien_active_le'
/**
 * Adresse de contact et politique de confidentialité du cabinet (réglages de diffusion, migration 20261113) : données à
 * la personne invitée par un lien (information due, RGPD art. 13) et exigées pour activer le lien (relecture juridique
 * de la tâche 16, décisions 57 et 58).
 */
export const COLONNES_CONTACT_CABINET_QR = 'diffusion_contact_email, diffusion_politique_url'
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
  /**
   * La demande de devis est allumée pour le service (variable du serveur, lib/vitfixsignal/variables.ts) : ce n'est pas
   * un réglage du cabinet. Éteinte, la carte de devis n'est pas proposée.
   */
  devis: boolean
}

const dateOuNull = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
/**
 * Couleur de l'outil : « #rrggbb » ou null (couleur par défaut) ; rien d'autre n'atteint le style de la page. Seule
 * copie de la règle : ligne lue en base, réponse de la fonction SQL (route du réglage), corps reçu par l'écran.
 */
export const couleurOuNullQr = (v: unknown): v is string | null => v === null || (typeof v === 'string' && FORMAT_COULEUR_SIGNALEAU.test(v))
/** Couleur lue en base : toute autre valeur vaut la couleur par défaut. */
const couleurLue = (v: unknown): string | null => (couleurOuNullQr(v) ? v : null)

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
    // Imprimée dans le constat et montrée à l'invité : sans caractère invisible (tour 2 du lot 1, 10/12/2026).
    adresse: typeof ligne.constat_dde_adresse === 'string' ? retirerInvisiblesQr(ligne.constat_dde_adresse) : '',
    couleurPrincipale: couleurLue(ligne.constat_dde_couleur_principale),
    couleurAccent: couleurLue(ligne.constat_dde_couleur_accent),
    lien: lienLe !== null, lienLe,
  }
}

/** Contact et politique du cabinet tels que la page de l'invité les affiche ; null : absent ou hors de sa forme. */
export interface ContactCabinetQr { contact: string | null; politiqueUrl: string | null }

const texteOuNull = (v: unknown): string | null => (typeof v === 'string' ? v : null)

/** Contact et politique d'après une ligne de signalements_qr_cabinets (COLONNES_CONTACT_CABINET_QR), ou d'un corps reçu. */
export const contactCabinetDepuisLigneQr = (ligne: Readonly<Record<string, unknown>> | null | undefined): ContactCabinetQr => ({
  contact: contactSurQr(texteOuNull(ligne?.diffusion_contact_email)),
  politiqueUrl: politiqueSureQr(texteOuNull(ligne?.diffusion_politique_url)),
})

/** Ce qui manque au cabinet pour activer le lien (mêmes noms que l'activation de la diffusion). */
export type ManqueLienConstatQr = 'contact' | 'politique'
export function manqueLienConstatQr(c: Readonly<ContactCabinetQr>): ManqueLienConstatQr[] {
  const manque: ManqueLienConstatQr[] = []
  if (!c.contact) manque.push('contact')
  if (!c.politiqueUrl) manque.push('politique')
  return manque
}

/** Adresse saisie, prête à comparer et à enregistrer : espaces de début et de fin retirés. */
export const adresseSaisieConstatDdeQr = (saisie: string): string => saisie.trim()

/** L'adresse (déjà nettoyée) est-elle acceptable ? Vide : oui (aucune adresse) ; sinon 10 à 200 caractères, une ligne. */
export function adresseConstatDdeValideQr(adresse: string): boolean {
  if (adresse === '') return true
  const longueur = Array.from(adresse).length
  return longueur >= ADRESSE_CONSTAT_DDE_MIN && longueur <= ADRESSE_CONSTAT_DDE_MAX && UNE_LIGNE_SANS_CONTROLE_QR.test(adresse)
}
