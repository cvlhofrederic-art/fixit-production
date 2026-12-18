// ── Vitfix Signal : clôture d'un signalement (décision du 07/12/2026) ────────────────────────────────────────
//
// Module pur, commun au navigateur (panneau de clôture) et au serveur (route PATCH, validation) : statuts de clôture,
// bornes, nettoyage du commentaire du gestionnaire, textes du panneau, bilan rendu par la route.
// Règles :
//   - clôturer = passer à « terminee » (traité) ou à « annulee » (classé sans suite) ;
//   - le gestionnaire choisit de prévenir le déclarant par e-mail (case cochée par défaut à l'écran) et peut ajouter un
//     commentaire, envoyé tel quel : texte simple, 1 000 caractères au plus (comptés comme char_length en base) ;
//   - les signalements rattachés au signalement TRAITÉ (« C'est le même problème », signalement_lie_id) et encore
//     ouverts sont clôturés avec lui ; chaque déclarant reçoit le même e-mail, avec SON numéro (un seul e-mail par
//     boîte : plusieurs numéros de la même personne tiennent dans un message). Un signalement classé sans suite
//     n'emporte aucun rattaché : ils restent ouverts (décision du 07/12/2026) ;
//   - conservation : le commentaire et la raison d'un e-mail non envoyé sont effacés 12 mois après la clôture
//     (fonction signalements_qr_cloture_purger de la migration, lancée par serveur-cloture.ts).
// Les textes du panneau sont en français, comme tout l'espace Vitfix Signal ; ceux de l'e-mail (FR et PT) sont dans
// email-cloture.ts.

import { remplir } from '@/lib/coproprietaire/textes'
import type { ClotureSignalementQr, RaisonEmailClotureQr, StatutSignalementQr } from '@/lib/vitfixsignal/types'
import { retirerInvisiblesQr } from '@/lib/vitfixsignal/regles-saisie'

export type { RaisonEmailClotureQr } from '@/lib/vitfixsignal/types'

export type StatutClotureQr = Extract<StatutSignalementQr, 'terminee' | 'annulee'>

export const STATUTS_CLOTURE_QR: readonly StatutClotureQr[] = ['terminee', 'annulee']

export const estStatutClotureQr = (valeur: unknown): valeur is StatutClotureQr => valeur === 'terminee' || valeur === 'annulee'

/** Migration des colonnes de clôture : peut manquer en production (le code se replie, voir serveur-cloture.ts). */
export const MIGRATION_CLOTURE_QR = 'supabase/migrations/20261207_signalements_qr_cloture.sql'

/** Colonnes de cette migration sur signalements_qr : écrites par la route, jamais exigées. */
export const COLONNES_CLOTURE_QR = ['cloture_le', 'cloture_commentaire', 'cloture_email_envoye_le', 'cloture_email_erreur'] as const

/** Seuls les signalements TRAITÉS emportent leurs rattachés ; classé sans suite, ils restent ouverts. */
export const clotureEmporteRattachesQr = (statut: StatutClotureQr): boolean => statut === 'terminee'

/**
 * Raisons enregistrées dans cloture_email_erreur quand l'e-mail demandé n'est pas parti, hors refus du service d'envoi
 * (dont le message, sans adresse, est gardé tel quel). L'écran n'en montre jamais le texte : seulement une raison simple.
 */
export const ERREURS_EMAIL_CLOTURE_QR = {
  limite: 'limite d’envoi atteinte',
  adresse: 'adresse du déclarant absente',
  copropriete: 'copropriété non lue',
  interne: 'erreur interne lors de l’envoi',
} as const

/** Raison simple montrée au gestionnaire : limite d'envoi, adresse absente, ou échec de l'envoi (sans détail). */
export function raisonEmailClotureQr(erreur: string): RaisonEmailClotureQr {
  if (erreur === ERREURS_EMAIL_CLOTURE_QR.limite) return 'limite'
  if (erreur === ERREURS_EMAIL_CLOTURE_QR.adresse) return 'adresse'
  return 'echec'
}

/** Raison d'un e-mail non envoyé bornée à 500 caractères (contrainte de la colonne), sans couper un caractère en deux. */
export const bornerErreurEmailClotureQr = (erreur: string): string => Array.from(erreur).slice(0, 500).join('')

/** Borne du commentaire, en caractères (points de code) : celle de la contrainte de la colonne cloture_commentaire. */
export const COMMENTAIRE_CLOTURE_MAX_QR = 1000

/**
 * Signalements rattachés clôturés par une même demande, au plus (chaque clôture coûte une écriture, une ligne de
 * journal et un e-mail dans la même requête du Worker). Au-delà, les suivants restent ouverts et se clôturent un par un.
 */
export const RATTACHES_CLOTURE_MAX_QR = 50

/** Longueur comptée comme char_length de PostgreSQL (un émoji = un caractère). */
export const longueurCommentaireClotureQr = (texte: string): number => Array.from(texte).length

/**
 * Saisie bornée à COMMENTAIRE_CLOTURE_MAX_QR caractères, comptés comme le compteur de l'écran et comme la base : le
 * champ s'arrête à « 1000 / 1000 », jamais avant (maxLength compte des unités UTF-16 : un émoji en vaut deux).
 */
export const bornerCommentaireClotureQr = (texte: string): string =>
  longueurCommentaireClotureQr(texte) <= COMMENTAIRE_CLOTURE_MAX_QR ? texte : Array.from(texte).slice(0, COMMENTAIRE_CLOTURE_MAX_QR).join('')

// Séparateurs de ligne et de paragraphe Unicode : ramenés à un retour à la ligne.
const SEPARATEURS_DE_LIGNE = /[\p{Zl}\p{Zp}]/gu
// Tout caractère de contrôle sauf le retour à la ligne (tabulation comprise) : remplacé par une espace.
const CONTROLES = /(?!\n)\p{Cc}/gu
// Caractères de format et invisibles (largeur nulle, sens d'écriture forcé, demi-codets isolés) : retirés par la règle
// commune de regles-saisie.ts. Les sélecteurs de variante U+FE0E et U+FE0F restent : ils ne servent qu'à l'affichage
// des émojis.

/**
 * Commentaire en texte simple : NFC, retours à la ligne ramenés à « \n », contrôles et invisibles écartés, blancs de
 * fin de ligne coupés, au plus une ligne vide entre deux paragraphes. Le texte lui-même n'est jamais modifié ni coupé
 * (« envoyé tel quel ») : la longueur est contrôlée après, et l'échappement HTML se fait dans le gabarit de l'e-mail.
 */
export function nettoyerCommentaireClotureQr(saisie: string): string {
  const sansControle = saisie.normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(SEPARATEURS_DE_LIGNE, '\n')
    .replace(CONTROLES, ' ')
  return retirerInvisiblesQr(sansControle)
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
  rattachesPrevenus: 'Chaque déclarant en est prévenu par e-mail, avec son propre numéro (un seul e-mail par adresse).',
  // Classé sans suite : les rattachés ne sont pas emportés.
  unRattacheReste: '1 signalement rattaché à celui-ci reste ouvert.',
  plusieursRattachesRestent: '{n} signalements rattachés à celui-ci restent ouverts.',
  rattachesInconnusRestent: 'Les signalements rattachés à celui-ci, s’il y en a, restent ouverts.',
  // Plafond d'une clôture atteint (RATTACHES_CLOTURE_MAX_QR) : il peut y en avoir d'autres, que cette clôture n'emporte pas.
  plafondRattaches: 'Au moins {n} signalements rattachés à celui-ci sont encore ouverts : les {n} premiers seront clôturés aussi, avec le même statut ; les suivants resteront ouverts.',
  plafondRattachesRestent: 'Au moins {n} signalements rattachés à celui-ci restent ouverts.',
  // Liste des rattachés sous la phrase : son nom accessible, et le numéro de chacun (« n° 6A000000 »).
  listeRattaches: 'Signalements rattachés encore ouverts',
  numeroRattache: 'n° {numero}',
  verification: 'Vérification des signalements rattachés…',
  confirmer: 'Confirmer',
  envoi: 'Envoi…',
  retour: 'Retour',
  // Après la clôture : le statut a changé, mais un e-mail demandé n'a pas pu partir.
  emailNonEnvoye: 'Le signalement est clôturé, mais l’e-mail au déclarant n’a pas pu être envoyé.',
  emailsRattachesNonEnvoyes: 'Le signalement est clôturé, mais {n} e-mail(s) aux déclarants des signalements rattachés n’ont pas pu être envoyés.',
} as const

/** Détail d'un signalement : état de l'e-mail de la dernière clôture, sous l'état de la confirmation. */
export const TEXTES_ETAT_EMAIL_CLOTURE_QR = {
  envoye: 'E-mail de clôture envoyé au déclarant le {date}.',
  nonEnvoye: {
    limite: 'E-mail de clôture non envoyé au déclarant : trop d’e-mails de clôture lui ont déjà été envoyés.',
    adresse: 'E-mail de clôture non envoyé au déclarant : son adresse e-mail est absente.',
    echec: 'E-mail de clôture non envoyé au déclarant : l’envoi a échoué.',
  },
  commentaire: 'Commentaire envoyé au déclarant :',
} as const

/**
 * « E-mail de clôture envoyé au déclarant le … » ou « E-mail de clôture non envoyé au déclarant : … » (raison simple) ;
 * null si aucun e-mail de clôture n'a été demandé. `formaterDate` : dateHeureParis à l'écran.
 */
export function etatEmailClotureQr(cloture: ClotureSignalementQr | null | undefined, formaterDate: (iso: string) => string): string | null {
  if (!cloture) return null
  if (cloture.emailEnvoyeLe) return remplir(TEXTES_ETAT_EMAIL_CLOTURE_QR.envoye, { date: formaterDate(cloture.emailEnvoyeLe) })
  if (cloture.emailNonEnvoye) return TEXTES_ETAT_EMAIL_CLOTURE_QR.nonEnvoye[cloture.emailNonEnvoye]
  return null
}

/**
 * Phrase sur les signalements rattachés encore ouverts : null s'il n'y en a aucun ; phrase générale quand leur nombre
 * n'a pas pu être lu (null). « terminee » : la clôture les emporte, le gestionnaire doit le savoir avant de confirmer ;
 * « annulee » : ils restent ouverts, il doit savoir qu'il lui reste à les traiter. Plafond atteint (le serveur n'en
 * rend et n'en clôture pas plus) : « au moins 50 », et les suivants resteront ouverts.
 */
export function texteRattachesClotureQr(nombre: number | null, statut: StatutClotureQr): string | null {
  const t = TEXTES_PANNEAU_CLOTURE_QR
  const emportes = clotureEmporteRattachesQr(statut)
  if (nombre === null) return emportes ? t.rattachesInconnus : t.rattachesInconnusRestent
  if (nombre <= 0) return null
  if (nombre >= RATTACHES_CLOTURE_MAX_QR) return remplir(emportes ? t.plafondRattaches : t.plafondRattachesRestent, { n: RATTACHES_CLOTURE_MAX_QR })
  if (nombre === 1) return emportes ? t.unRattache : t.unRattacheReste
  return (emportes ? t.plusieursRattaches : t.plusieursRattachesRestent).replace('{n}', String(nombre))
}
