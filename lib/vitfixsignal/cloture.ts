// ── Vitfix Signal : clôture d'un signalement (décision du 07/12/2026) ────────────────────────────────────────
//
// Module pur, commun au navigateur (panneau de clôture) et au serveur (route PATCH, validation) : statuts de clôture,
// bornes, nettoyage du commentaire du gestionnaire, textes du panneau, bilan rendu par la route.
// Règles :
//   - clôturer = passer à « terminee » (traité) ou à « annulee » (classé sans suite) ;
//   - le gestionnaire choisit de prévenir le déclarant par e-mail (case cochée par défaut à l'écran) et peut ajouter un
//     commentaire, envoyé tel quel : texte simple, 1 000 caractères au plus (comptés comme char_length en base) ;
//   - les signalements rattachés au signalement clôturé (« C'est le même problème », signalement_lie_id) et encore
//     ouverts sont clôturés avec lui, avec le même statut ; chaque déclarant reçoit le même e-mail, avec SON numéro.
// Les textes du panneau sont en français, comme tout l'espace Vitfix Signal ; ceux de l'e-mail (FR et PT) sont dans
// email-cloture.ts.

import type { StatutSignalementQr } from '@/lib/vitfixsignal/types'

export type StatutClotureQr = Extract<StatutSignalementQr, 'terminee' | 'annulee'>

export const STATUTS_CLOTURE_QR: readonly StatutClotureQr[] = ['terminee', 'annulee']

export const estStatutClotureQr = (valeur: unknown): valeur is StatutClotureQr => valeur === 'terminee' || valeur === 'annulee'

/** Migration des colonnes de clôture : peut manquer en production (le code se replie, voir serveur-cloture.ts). */
export const MIGRATION_CLOTURE_QR = 'supabase/migrations/20261207_signalements_qr_cloture.sql'

/** Colonnes de cette migration sur signalements_qr : écrites par la route, jamais exigées. */
export const COLONNES_CLOTURE_QR = ['cloture_commentaire', 'cloture_email_envoye_le', 'cloture_email_erreur'] as const

/** Borne du commentaire, en caractères (points de code) : celle de la contrainte de la colonne cloture_commentaire. */
export const COMMENTAIRE_CLOTURE_MAX_QR = 1000

/**
 * Signalements rattachés clôturés par une même demande, au plus (chaque clôture coûte une écriture, une ligne de
 * journal et un e-mail dans la même requête du Worker). Au-delà, les suivants restent ouverts et se clôturent un par un.
 */
export const RATTACHES_CLOTURE_MAX_QR = 50

/** Longueur comptée comme char_length de PostgreSQL (un émoji = un caractère). */
export const longueurCommentaireClotureQr = (texte: string): number => Array.from(texte).length

// Séparateurs de ligne et de paragraphe Unicode : ramenés à un retour à la ligne.
const SEPARATEURS_DE_LIGNE = /[\p{Zl}\p{Zp}]/gu
// Tout caractère de contrôle sauf le retour à la ligne (tabulation comprise) : remplacé par une espace.
const CONTROLES = /(?!\n)\p{Cc}/gu
// Caractères de format et invisibles (largeur nulle, sens d'écriture forcé, demi-codets isolés) : retirés. Les
// sélecteurs de variante U+FE0E et U+FE0F restent : ils ne servent qu'à l'affichage des émojis.
const INVISIBLES = /[\p{Cf}\p{Cs}]|(?![︎️])\p{Default_Ignorable_Code_Point}/gu

/**
 * Commentaire en texte simple : NFC, retours à la ligne ramenés à « \n », contrôles et invisibles écartés, blancs de
 * fin de ligne coupés, au plus une ligne vide entre deux paragraphes. Le texte lui-même n'est jamais modifié ni coupé
 * (« envoyé tel quel ») : la longueur est contrôlée après, et l'échappement HTML se fait dans le gabarit de l'e-mail.
 */
export function nettoyerCommentaireClotureQr(saisie: string): string {
  return saisie.normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(SEPARATEURS_DE_LIGNE, '\n')
    .replace(CONTROLES, ' ')
    .replace(INVISIBLES, '')
    .split('\n').map((ligne) => ligne.replace(/ +/g, ' ').trimEnd()).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Ce que la clôture a fait, rendu par la route : des nombres et des booléens, jamais une adresse ni une erreur. */
export interface BilanClotureQr {
  /** L'e-mail de clôture a été accepté pour le déclarant de ce signalement. */
  declarantPrevenu: boolean
  /** Signalements rattachés clôturés par la même demande. */
  rattaches: number
  /** Parmi eux, ceux dont le déclarant a reçu l'e-mail. */
  rattachesPrevenus: number
}

export const TEXTES_PANNEAU_CLOTURE_QR = {
  titres: { terminee: 'Marquer ce signalement résolu', annulee: 'Classer ce signalement sans suite' },
  prevenir: 'Prévenir le déclarant par e-mail',
  commentaire: 'Commentaire (facultatif)',
  aideCommentaire: 'Ce commentaire est envoyé tel quel au déclarant : n’y mettez aucune information sur d’autres personnes.',
  compteur: '{n} / {max}',
  unRattache: '1 signalement rattaché à celui-ci est encore ouvert : il sera clôturé aussi, avec le même statut.',
  plusieursRattaches: '{n} signalements rattachés à celui-ci sont encore ouverts : ils seront clôturés aussi, avec le même statut.',
  rattachesInconnus: 'Les signalements rattachés à celui-ci et encore ouverts seront clôturés aussi, avec le même statut.',
  rattachesPrevenus: 'Chaque déclarant recevra le même e-mail, avec son propre numéro.',
  confirmer: 'Confirmer',
  retour: 'Retour',
  // Après la clôture : le statut a changé, mais un e-mail demandé n'a pas pu partir.
  emailNonEnvoye: 'Le signalement est clôturé, mais l’e-mail au déclarant n’a pas pu être envoyé.',
  emailsRattachesNonEnvoyes: 'Le signalement est clôturé, mais {n} e-mail(s) aux déclarants des signalements rattachés n’ont pas pu être envoyés.',
} as const

/**
 * Phrase sur les signalements rattachés encore ouverts : null s'il n'y en a aucun ; phrase générale quand leur nombre
 * n'a pas pu être lu (null) : la clôture les emporte de toute façon, le gestionnaire doit le savoir avant de confirmer.
 */
export function texteRattachesClotureQr(nombre: number | null): string | null {
  const t = TEXTES_PANNEAU_CLOTURE_QR
  if (nombre === null) return t.rattachesInconnus
  if (nombre <= 0) return null
  return nombre === 1 ? t.unRattache : t.plusieursRattaches.replace('{n}', String(nombre))
}
