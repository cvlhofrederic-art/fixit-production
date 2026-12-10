// ── Vitfix Signal, côté serveur — constat Signal'Eau : liens d'invitation de l'autre partie (migration 20261209) ──
//
// Plan Signal'Eau du 09/12/2026, tâche 3 : création du lien. Clé service seule (supabaseAdmin), jamais depuis un
// composant client. Seule la preuve de signalement rendue par le dépôt ouvre la création (le jeton du QR code ne suffit
// jamais) ; elle doit désigner un signalement existant de sa copropriété, dont le cabinet a activé le constat ET le
// lien. Le jeton du lien et la clé de suivi (32 octets aléatoires chacun, en hexadécimal) ne sont rendus qu'une fois :
// la base n'en garde que l'empreinte SHA-256. Rôle « syndic » (fuite venue des parties communes) : jeton jamais rendu
// au navigateur, le lien part par e-mail au syndic (tâche 4, ci-dessous).
// Migration du 09/12/2026 absente (colonnes du réglage, table des liens) : lien inactif, repli journalisé une fois.
// Toute autre erreur de la base : code seul au journal, jamais une donnée du constat, la preuve, le jeton ou la clé.
// Correction du 10/12/2026 (relecture) : la limite de trois liens tient aussi pour des créations simultanées (compte
// relu après l'insertion) ; une contrainte CHECK violée est reconnue par son nom (taille → 413, toute autre → 500).
// Tâche 4 (invitation du syndic, décision du 10/12/2026) : adresses lues AVANT toute écriture — adresses de réception de
// la copropriété, valides et dédoublonnées, moins celles des fiches inactives ou contestées (RG-06 bis) ; à défaut,
// l'adresse de contact du cabinet (repli D9 des signalements). Aucune → 409 syndic_injoignable, aucune ligne. Puis
// insertion et recompte comme pour le voisin ; enfin l'e-mail (lib/vitfixsignal/email-constat.ts), lien
// /<identifiant>/constat/#<jeton> (jeton après le « # » depuis le 10/12/2026 : il n'est dans aucun chemin). Envoi refusé
// → ligne retirée, 502 envoi_impossible. Journal : jamais le lien, le jeton ni une adresse.
// Relecture du 10/12/2026 (tâche 4, tour 1) : le budget d'e-mails des signalements (RG-06 ter) ne compte pas ces
// invitations ; elles ont leurs plafonds, sans migration — une par signalement (409 syndic_deja_invite), cinq par
// copropriété sur une heure glissante (429 plafond_syndic), comptés avant l'insertion puis relus après (ligne retirée
// au-delà, avant tout envoi). Fiches des gestionnaires illisibles : 500, jamais d'envoi sans l'exclusion RG-06 bis.
// La copropriété est lue une fois (état du lien, nom et adresses ensemble).
// Vague de correction du lot 1 (10/12/2026) : l'invitation part aux mêmes adresses qu'un signalement (adresses de la
// copropriété ET gestionnaires actifs, moins RG-06 bis ; à défaut le contact du cabinet : destinatairesDepotQr).
// Plafonds de volume : 30 liens par copropriété sur 24 heures glissantes,
// comptés en base avant l'insertion et relus après, et 500 par jour pour tout le service (429 plafond_liens) ;
// 20 invitations par cabinet et par heure (429 plafond_syndic). Le budget d'e-mails RG-06 ter n'est pas utilisé pour
// elles : sa fonction ne compte que les signalements créés depuis une heure et écrit sur le signalement (nombre d'e-mails
// envoyés, e-mail retenu), ce qui changerait la diffusion ; les deux derniers plafonds passent donc par checkRateLimit,
// pris juste avant l'insertion, pour qu'une création refusée plus tôt n'en consomme aucun.
// Tâche 5 (lecture et réponse de l'invité, sans compte ; décisions du 10/12/2026) : le jeton seul ouvre le lien ; les
// routes le reçoivent dans le corps de la requête, jamais dans leur adresse (vague de correction du lot 1) ;
// hors forme, introuvable sans requête ; sinon UNE lecture de la table des liens, par son empreinte. L'invité reçoit ce
// que son écran affiche, rien d'autre (aucun identifiant interne ; instantané sans clé de sa partie) ; lien expiré,
// annulé ou déjà répondu : le statut seul. Le cabinet qui a éteint le constat ou le lien, ou la copropriété désactivée :
// introuvable (le cabinet a retiré son accord : plus rien n'est montré ni reçu). Réponse unique : seules les clés des
// champs de la partie invitée sont gardées (les autres écartées en silence), taille mesurée comme la base, mise à jour
// conditionnelle ; rien d'écrit → ligne relue pour rendre son statut. Journal : jamais le jeton, son empreinte, une
// réponse, un nom ni une signature.
// Correction du tour 1 de la tâche 14 (10/12/2026) : un lien ne s'ouvre que sur la page de son cabinet. Les deux routes
// de l'invité reçoivent l'identifiant du chemin de la page ; lien d'un autre cabinet → introuvable, avec la même suite de
// lectures qu'un jeton inconnu (lienDuCabinetQr), pour que ni la réponse ni sa durée ne disent que le jeton existe.
// Tâche 6 (suivi par le résident et purge, décisions du 10/12/2026) : le résident qui a créé le lien le suit avec son
// identifiant et sa clé de suivi — UNE lecture par l'identifiant, empreinte de la clé comparée à temps constant
// (identifiant inconnu ou mauvaise clé : la même réponse, introuvable) ; il lit l'état et la réponse de l'invité, la fait
// effacer du serveur une fois reprise, ou annule le lien (la réponse est effacée aussi), par des mises à jour
// conditionnelles ; rien d'écrit → ligne relue, état courant rendu. Purge quotidienne des liens expirés par la fonction
// SQL de la migration, depuis la route du cron des purges. Journal : jamais la clé ni son empreinte.
// Vague de correction du lot 1 (10/12/2026) : un lien annulé ou repris n'est plus supprimé avant son expiration (il
// reste compté dans les plafonds : annuler ne rend ni un lien ni l'invitation) ; l'annulation et la reprise vident donc
// aussi l'instantané ({}), en plus de la réponse.
// Tour 2 du lot 1 (10/12/2026) : l'annulation et la reprise vident aussi le nom du résident ('') ; une invitation du
// syndic par signalement est garantie par la base (index unique partiel de la migration 20261209 : deux créations
// simultanées, l'insertion de la seconde échoue en 23505 → 409 syndic_deja_invite, l'invitation étant déjà
// ENREGISTRÉE, pas forcément déjà partie) : les invitations du signalement ne sont donc plus relues après l'insertion
// et le 409 reessayer n'existe plus ; seul le plafond horaire de la copropriété est relu. En production sans stockage
// partagé des débits, l'invitation du syndic est refusée (503 indisponible, plafonds.ts) ; plafond de la copropriété
// ou du service atteint : le nom du plafond part à Sentry, sans identifiant.

import { timingSafeEqual } from 'crypto'
import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { checkRateLimit } from '@/lib/rate-limit'
import { randomHex } from '@/lib/crypto-compat'
import {
  TABLE_CABINETS_QR, TABLE_COPROPRIETES_QR, TABLE_SIGNALEMENTS_QR, destinatairesDepotQr, journaliserRepliGestionQr,
  lireGestionnairesDestinatairesOuErreurQr, sansCacheQr, structureAbsenteQr, type ErreurBase,
} from '@/lib/vitfixsignal/serveur'
import { empreinteJetonQr } from '@/lib/vitfixsignal/serveur-acces'
import { origineLiensQr } from '@/lib/vitfixsignal/serveur-gestion'
import { urlConstatCabinetQr, validerIdentifiantCabinetQr } from '@/lib/vitfixsignal/chemin-cabinet'
import { identifiantCabinetLienValideQr } from '@/lib/vitfixsignal/diffusion-lien'
import { adresseDestinataireDiffusionValideQr } from '@/lib/vitfixsignal/email'
import { envoyerInvitationSyndicConstatQr } from '@/lib/vitfixsignal/email-constat'
import { emailCanoniqueQr } from '@/lib/vitfixsignal/gestionnaires'
import { numeroSignalementQr, type StatutSignalementQr } from '@/lib/vitfixsignal/types'
import { lireMetaLogoCabinetQr } from '@/lib/vitfixsignal/serveur-logo'
import { verifierPreuveConstatQr } from '@/lib/vitfixsignal/constat-dde/preuve'
import {
  DUREE_LIEN_CONSTAT_JOURS, FORMAT_JETON_LIEN_CONSTAT, LIENS_MAX_DU_SERVICE_JOUR, LIENS_MAX_PAR_COPROPRIETE_JOUR, LIENS_MAX_PAR_SIGNALEMENT,
  LIENS_SYNDIC_MAX_PAR_CABINET_HEURE, LIENS_SYNDIC_MAX_PAR_COPROPRIETE_HEURE, LIENS_SYNDIC_MAX_PAR_SIGNALEMENT, ROLES_LIEN_CONSTAT, TAILLE_MAX_INSTANTANE, TAILLE_MAX_REPONSE, instantanePourLien, roleLienAutorise,
  reponseLienSchema, suiviLienSchema, tailleJsonEnBaseQr, type CreationLienQr, type ReponseLienQr, type RoleLienConstatQr, type SuiviLienQr,
} from '@/lib/vitfixsignal/constat-dde/liens'
import {
  fonctionSignalEauAbsenteQr, journaliserRepliConstatDdeQr, journaliserRepliSignalEauQr, lireReglageConstatDdeQr,
} from '@/lib/vitfixsignal/constat-dde/serveur'
import { signalerPlafondConstatQr, stockageDebitsAbsentQr } from '@/lib/vitfixsignal/constat-dde/plafonds'
import {
  COLONNES_CONSTAT_DDE_QR, COLONNES_CONTACT_CABINET_QR, COLONNES_SIGNALEAU_QR, contactCabinetDepuisLigneQr, manqueLienConstatQr,
  reglageConstatDdeDepuisLigneQr,
  type ContactCabinetQr, type HabillageSignalEauQr, type ReglageConstatDdeQr,
} from '@/lib/vitfixsignal/constat-dde/reglage'
import { etapesPartieInvitee, type PartieSignalEau, type ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'

const CONTEXTE = '[VITFIX SIGNAL]'
export const TABLE_LIENS_CONSTAT_QR = 'signalements_qr_constat_liens'

/** Octets aléatoires du jeton d'un lien et de la clé de suivi (64 caractères hexadécimaux). */
const OCTETS_JETON_LIEN = 32
const JOUR_MS = 86_400_000
/** Fenêtre glissante du plafond des invitations du syndic par copropriété. */
const HEURE_MS = 3_600_000
/**
 * expire_le est calculé ici, avant que la base ne pose cree_le (now() de la transaction, un instant plus tard) : une
 * minute de moins que 30 jours, pour que la contrainte expire_le <= cree_le + 30 jours tienne même avec un léger
 * décalage d'horloge entre le Worker et la base.
 */
const MARGE_EXPIRATION_MS = 60_000
/** Violation d'une contrainte CHECK. */
const CODE_CONTRAINTE_CHECK = '23514'
/** Clé en double (contrainte ou index unique). */
const CODE_CLE_EN_DOUBLE = '23505'
/** Index unique partiel de la migration 20261209 : une invitation du syndic par signalement. */
const INDEX_INVITATION_SYNDIC_UNIQUE = 'idx_signalements_qr_constat_liens_syndic_unique'
/** Contraintes CHECK de taille de la table des liens (migration 20261209) : leur violation → 413 trop_lourd. */
const CONTRAINTES_TAILLE_LIENS: readonly string[] = [
  'signalements_qr_constat_liens_instantane_taille', 'signalements_qr_constat_liens_reponse_taille',
]
/** Toutes les contraintes CHECK de la table des liens (migration 20261209), seules nommées au journal. */
const CONTRAINTES_CHECK_LIENS: readonly string[] = [
  ...CONTRAINTES_TAILLE_LIENS,
  'signalements_qr_constat_liens_duree', 'signalements_qr_constat_liens_empreintes_format',
  'signalements_qr_constat_liens_role_valeurs', 'signalements_qr_constat_liens_partie_valeurs',
  'signalements_qr_constat_liens_createur_nom_longueur',
]

export type ErreurCreationLienQr =
  | 'preuve_invalide' | 'lien_inactif' | 'role_refuse' | 'trop_de_liens' | 'plafond_liens' | 'syndic_deja_invite'
  | 'plafond_syndic' | 'syndic_injoignable' | 'trop_lourd' | 'envoi_impossible' | 'indisponible' | 'serveur'

/** expireLe : l'échéance écrite sur la ligne (ISO), que l'écran du résident affiche telle quelle. */
export type CreationLienResultatQr =
  | { ok: true; id: string; jeton: string | null; suivi: string; expireLe: string }
  | { ok: false; erreur: ErreurCreationLienQr }

/**
 * Contrainte CHECK de la table des liens nommée par une erreur 23514, lue dans son message ; 'inconnue' sinon. Seul ce
 * nom, pris dans la liste de la migration, peut aller au journal : jamais le message ni le détail, qui portent la ligne.
 */
export function contrainteLienVioleeQr(erreur: ErreurBase): string {
  const message = erreur.message ?? ''
  return CONTRAINTES_CHECK_LIENS.find((nom) => message.includes(`"${nom}"`)) ?? 'inconnue'
}

const refus = (erreur: ErreurCreationLienQr): CreationLienResultatQr => ({ ok: false, erreur })

/** Erreur de la base qui n'est pas une absence de structure : code seul au journal, 500. */
function panne(operation: string, erreur: ErreurBase | null | undefined): CreationLienResultatQr {
  logger.error(`${CONTEXTE} lien du constat : ${operation} impossible`, { code: erreur?.code })
  return refus('serveur')
}

/** Refus à rendre tel quel, ou la valeur attendue. */
type OuRefusQr<T> = { refus: CreationLienResultatQr } | T

/** Ce que l'invitation du syndic lit de la copropriété, avec l'état du lien (une seule lecture). */
interface CoproprieteLueQr { nom?: unknown; emails_destinataires?: unknown }

// Règles communes à la création d'un lien, à sa lecture ou sa réponse par l'invité, et à la demande de devis (tâche 7) :
// le constat n'est ouvert que pour une copropriété active rattachée à un cabinet, dont le réglage a le constat actif ;
// le lien demande en plus son propre accord (constat ET lien actifs, ses deux accords datés).

/** Cabinet (uuid) de la copropriété lue si elle est active et rattachée, sinon null. */
function cabinetDeCoproprieteServie(ligne: unknown): string | null {
  const copro = ligne as { cabinet_id?: unknown; actif?: unknown } | null
  return copro?.actif === true && typeof copro.cabinet_id === 'string' ? copro.cabinet_id : null
}

/** Le réglage du cabinet propose-t-il le constat (son accord daté). */
const reglageProposeConstat = (reglage: ReglageConstatDdeQr | null | undefined): reglage is ReglageConstatDdeQr =>
  reglage?.active === true

/** Le réglage du cabinet propose-t-il le lien : constat ET lien actifs. */
const reglageProposeLien = (reglage: ReglageConstatDdeQr | null | undefined): reglage is ReglageConstatDdeQr =>
  reglageProposeConstat(reglage) && reglage.lien

/** Signalement classé sans suite par le cabinet : sa preuve n'ouvre plus ni lien ni demande de devis. */
const STATUT_SIGNALEMENT_ANNULE: StatutSignalementQr = 'annulee'

/** Ce qu'une preuve vérifiée ouvre : le constat est-il proposé pour son signalement ? */
export type ConstatOuvertParPreuveQr =
  | { ok: true; cabinetId: string; reglage: ReglageConstatDdeQr; copropriete: Record<string, unknown> }
  | { ok: false; erreur: 'preuve_invalide' | 'inactif' | 'serveur' }

/**
 * Contrôle commun aux routes qu'ouvre une preuve DÉJÀ VÉRIFIÉE (verifierPreuveConstatQr) : lien de l'autre partie
 * (tâche 3) et demande de devis (tâche 7, décision du 10/12/2026). Le signalement de la preuve existe, appartient à sa
 * copropriété et n'est pas classé sans suite (statut « annulee » : sa preuve n'ouvre plus rien, vague de correction
 * du lot 1), sinon preuve_invalide ; la copropriété est servie (cabinetDeCoproprieteServie) et le réglage de son
 * cabinet propose le constat (reglageProposeConstat), sinon inactif (l'appelant choisit sa réponse). Rend le réglage
 * lu, pour qu'un appelant applique sa règle en plus (le lien : reglageProposeLien). Copropriété lue une fois, avec
 * `colonnesEnPlus` (noms écrits dans le code, jamais une saisie), rendues dans `copropriete`.
 * Migration absente : inactif, repli journalisé une fois sous `operation` ; toute autre erreur de la base : serveur,
 * code seul au journal. N'écrit rien ; ne lève pas sur une erreur de la base.
 */
export async function constatOuvertParPreuveQr(
  preuve: { signalementId: string; coproprieteId: string }, operation: string, colonnesEnPlus = '',
): Promise<ConstatOuvertParPreuveQr> {
  const enPanne = (lecture: string, erreur: ErreurBase | null | undefined): ConstatOuvertParPreuveQr => {
    logger.error(`${CONTEXTE} ${operation} : ${lecture} impossible`, { code: erreur?.code })
    return { ok: false, erreur: 'serveur' }
  }
  const inactif: ConstatOuvertParPreuveQr = { ok: false, erreur: 'inactif' }

  const signalement = await supabaseAdmin.from(TABLE_SIGNALEMENTS_QR).select('id, copropriete_id, statut').eq('id', preuve.signalementId).maybeSingle()
  if (signalement.error) return enPanne('lecture du signalement', signalement.error)
  const depose = signalement.data as { copropriete_id?: unknown; statut?: unknown } | null
  if (depose?.copropriete_id !== preuve.coproprieteId || depose.statut === STATUT_SIGNALEMENT_ANNULE) return { ok: false, erreur: 'preuve_invalide' }

  const colonnes = ['id, cabinet_id, actif', colonnesEnPlus].filter(Boolean).join(', ')
  const copro = await supabaseAdmin.from(TABLE_COPROPRIETES_QR).select(colonnes).eq('id', preuve.coproprieteId).maybeSingle()
  if (copro.error) {
    if (!structureAbsenteQr(copro.error)) return enPanne('lecture de la copropriété', copro.error)
    journaliserRepliGestionQr(operation, copro.error)
    return inactif
  }
  const ligne = copro.data as Record<string, unknown> | null
  const cabinetId = cabinetDeCoproprieteServie(ligne)
  if (!ligne || !cabinetId) return inactif

  const lecture = await lireReglageConstatDdeQr(cabinetId)
  if (!lecture.ok) {
    if (!structureAbsenteQr(lecture.erreur)) return enPanne('lecture du réglage', lecture.erreur)
    journaliserRepliConstatDdeQr(operation, lecture.erreur)
    return inactif
  }
  if (!reglageProposeConstat(lecture.reglage)) return inactif
  return { ok: true, cabinetId, reglage: lecture.reglage, copropriete: ligne }
}

/**
 * Le constat est-il ouvert pour le signalement de la preuve (constatOuvertParPreuveQr), et son cabinet propose-t-il le
 * lien (reglageProposeLien) ? Rend l'identifiant (uuid) du cabinet, et le nom et les adresses de réception de la
 * copropriété, lus en même temps.
 */
async function lienActifPourPreuve(preuve: { signalementId: string; coproprieteId: string }): Promise<OuRefusQr<{ cabinetId: string; copro: CoproprieteLueQr }>> {
  const ouvert = await constatOuvertParPreuveQr(preuve, 'lien du constat', 'nom, emails_destinataires')
  if (!ouvert.ok) return { refus: refus(ouvert.erreur === 'inactif' ? 'lien_inactif' : ouvert.erreur) }
  if (!reglageProposeLien(ouvert.reglage)) return { refus: refus('lien_inactif') }
  const { nom, emails_destinataires } = ouvert.copropriete
  return { cabinetId: ouvert.cabinetId, copro: { nom, emails_destinataires } }
}

// ── Invitation du syndic (tâche 4) ───────────────────────────────────────────

/** Ce que l'invitation du syndic demande, lu AVANT toute écriture : à qui l'envoyer, et ce que l'e-mail nomme. */
interface InvitationSyndicQr {
  destinataires: string[]
  cabinetNom: string
  /** Identifiant du chemin public du cabinet (celui de l'adresse du QR code). */
  identifiant: string
  coproprieteNom: string
}

/** Adresse que le service d'e-mail peut prendre seule pour `to` (canonique, une adresse sans séparateur) ; null sinon. */
function adresseEnvoyable(valeur: unknown): string | null {
  const email = emailCanoniqueQr(valeur)
  return email !== null && adresseDestinataireDiffusionValideQr(email) ? email : null
}

const adressesEnvoyables = (valeurs: readonly unknown[]): string[] =>
  valeurs.map(adresseEnvoyable).filter((email): email is string => email !== null)

/**
 * Adresses de l'invitation : celles d'un signalement de la copropriété, par la fonction du dépôt (destinatairesDepotQr,
 * décision du 10/12/2026) — adresses de réception saisies, valides et dédoublonnées, MOINS celles des fiches inactives
 * ou contestées restées dans la liste (RG-06 bis), PLUS les gestionnaires actifs de la copropriété ; aucune : l'adresse
 * de contact du cabinet (repli D9), lue seulement dans ce cas. Seules les adresses que le service d'e-mail peut prendre
 * comptent. Fiches illisibles (le dépôt, lui, les ignore) ou contact illisible : null (erreur déjà journalisée par la
 * lecture, code seul).
 */
async function adressesDuSyndic(coproprieteId: string, saisies: unknown): Promise<string[] | null> {
  const copro = { id: coproprieteId, emails_destinataires: adressesEnvoyables(Array.isArray(saisies) ? saisies : []) }
  const fiches = await lireGestionnairesDestinatairesOuErreurQr(coproprieteId)
  if (!fiches.ok) return null
  const lignes = fiches.lignes.filter((g) => g.exclu || adresseEnvoyable(g.email) !== null)
  const { calcul, repli } = await destinatairesDepotQr(copro, lignes)
  const adresses = adressesEnvoyables(calcul.destinataires.map((d) => d.email))
  return adresses.length === 0 && repli.etat === 'illisible' ? null : adresses
}

/**
 * Prépare l'invitation : noms de la copropriété (déjà lue) et du cabinet, identifiant du chemin du cabinet, adresses.
 * Erreur de la base → 500 (code seul) ; nom ou identifiant illisible → 500 ; aucune adresse → 409 syndic_injoignable.
 * Rien n'est écrit.
 */
async function preparerInvitationSyndic(
  coproprieteId: string, cabinetId: string, copro: CoproprieteLueQr,
): Promise<OuRefusQr<{ invitation: InvitationSyndicQr }>> {
  const cabinet = await supabaseAdmin.from(TABLE_CABINETS_QR).select('nom, identifiant').eq('id', cabinetId).maybeSingle()
  if (cabinet.error) return { refus: panne('lecture du cabinet', cabinet.error) }

  const ligneCabinet = cabinet.data as { nom?: unknown; identifiant?: unknown } | null
  const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.trim() : '')
  const coproprieteNom = texte(copro.nom)
  const cabinetNom = texte(ligneCabinet?.nom)
  const identifiant = texte(ligneCabinet?.identifiant)
  if (!coproprieteNom || !cabinetNom || !identifiantCabinetLienValideQr(identifiant)) {
    logger.error(`${CONTEXTE} invitation du syndic : nom ou identifiant illisible`, { copropriete: coproprieteId, cabinet: cabinetId })
    return { refus: refus('serveur') }
  }

  const destinataires = await adressesDuSyndic(coproprieteId, copro.emails_destinataires)
  if (destinataires === null) return { refus: refus('serveur') }
  if (destinataires.length === 0) {
    logger.info(`${CONTEXTE} invitation du syndic impossible : aucune adresse de réception`, { copropriete: coproprieteId })
    return { refus: refus('syndic_injoignable') }
  }
  return { invitation: { destinataires, cabinetNom, identifiant, coproprieteNom } }
}

// ── Plafonds des invitations du syndic (relecture du 10/12/2026, tour 2 du lot 1) ─────────────

/** Liens du rôle « syndic », à compter (annulés compris, jusqu'à leur expiration). */
const invitationsSyndic = () => supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).select('id', { count: 'exact', head: true }).eq('role', 'syndic')

/** Nombre lu par un compte, ou l'erreur de la base (compte absent : « sans_compte »). */
const nombreOuErreur = (compte: CompteQr): number | { erreur: ErreurBase } =>
  compte.error || typeof compte.count !== 'number' ? { erreur: compte.error ?? { code: 'sans_compte' } } : compte.count

/** Invitations du syndic du signalement. */
const compterInvitationsSignalement = async (signalementId: string) =>
  nombreOuErreur(await invitationsSyndic().eq('signalement_id', signalementId))

/** Invitations du syndic de la copropriété créées depuis une heure (cree_le, posé par la base). */
const compterInvitationsHeure = async (coproprieteId: string) =>
  nombreOuErreur(await invitationsSyndic().eq('copropriete_id', coproprieteId).gt('cree_le', new Date(Date.now() - HEURE_MS).toISOString()))

/** Plafond horaire de la copropriété atteint : 429 plafond_syndic, copropriété au journal, nom du plafond à Sentry. */
function refusPlafondHoraireSyndic(coproprieteId: string): CreationLienResultatQr {
  logger.warn(`${CONTEXTE} invitation du syndic refusée : plafond horaire de la copropriété atteint`, { copropriete: coproprieteId })
  signalerPlafondConstatQr('invitations_copropriete')
  return refus('plafond_syndic')
}

/** Compte des invitations illisible avant l'insertion : structure absente → lien inactif (repli) ; sinon 500. */
function refusCompteInvitations(erreur: ErreurBase): CreationLienResultatQr {
  if (!structureAbsenteQr(erreur)) return panne('compte des invitations du syndic', erreur)
  journaliserRepliSignalEauQr('liens du constat', erreur)
  return refus('lien_inactif')
}

/**
 * Avant l'insertion, l'un après l'autre : une invitation du syndic déjà enregistrée pour le signalement → 409
 * syndic_deja_invite ; cinq pour la copropriété depuis une heure → 429 plafond_syndic ; structure absente → lien
 * inactif (repli) ; compte illisible → 500. Rend null sous les plafonds.
 */
async function refusPlafondsAvantInsertion(signalementId: string, coproprieteId: string): Promise<CreationLienResultatQr | null> {
  const duSignalement = await compterInvitationsSignalement(signalementId)
  if (typeof duSignalement !== 'number') return refusCompteInvitations(duSignalement.erreur)
  if (duSignalement >= LIENS_SYNDIC_MAX_PAR_SIGNALEMENT) return refus('syndic_deja_invite')
  const deLHeure = await compterInvitationsHeure(coproprieteId)
  if (typeof deLHeure !== 'number') return refusCompteInvitations(deLHeure.erreur)
  return deLHeure >= LIENS_SYNDIC_MAX_PAR_COPROPRIETE_HEURE ? refusPlafondHoraireSyndic(coproprieteId) : null
}

/**
 * Après l'insertion, avant tout envoi : invitations de l'heure relues (créations simultanées sur plusieurs signalements
 * de la copropriété, comme pour la limite de trois liens). Plafond dépassé → la ligne se retire elle-même (par son
 * identifiant), 429 ; compte relu illisible → retirée aussi, 500 ; retrait impossible → 500, code seul. Rend null quand
 * la ligne reste. Les invitations du SIGNALEMENT ne sont pas relues : l'index unique de la base n'en laisse entrer
 * qu'une (refusInsertion).
 */
async function retirerSiPlafondSyndicDepasse(lien: { id: string; coproprieteId: string }): Promise<CreationLienResultatQr | null> {
  const deLHeure = await compterInvitationsHeure(lien.coproprieteId)
  if (typeof deLHeure === 'number' && deLHeure <= LIENS_SYNDIC_MAX_PAR_COPROPRIETE_HEURE) return null
  if (typeof deLHeure !== 'number') logger.error(`${CONTEXTE} lien du constat : invitations du syndic relues impossible`, { code: deLHeure.erreur.code })
  const retrait = await supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).delete().eq('id', lien.id)
  if (retrait.error) return panne('retrait d’une invitation au-delà du plafond', retrait.error)
  return typeof deLHeure === 'number' ? refusPlafondHoraireSyndic(lien.coproprieteId) : refus('serveur')
}

/** Ligne écrite, ce que l'invitation du syndic en dit (le jeton n'en sort que dans l'e-mail). */
interface LienEcritQr { id: string; jeton: string; expireLe: Date; signalementId: string; coproprieteId: string; createurNom: string }

/**
 * Envoie l'invitation : seul cet e-mail porte le lien. D'abord les plafonds relus (ligne retirée au-delà, aucun envoi).
 * Envoi refusé : la ligne est retirée (par son identifiant) et envoi_impossible rendu (502) ; retrait impossible : code
 * et identifiant de la ligne au journal, 502 aussi. Rend null quand l'invitation est partie, ou quand il n'y en a
 * aucune à envoyer (voisin).
 */
async function inviterSyndic(invitation: InvitationSyndicQr | null, lien: LienEcritQr): Promise<CreationLienResultatQr | null> {
  if (!invitation) return null
  const plafond = await retirerSiPlafondSyndicDepasse(lien)
  if (plafond) return plafond
  const envoi = await envoyerInvitationSyndicConstatQr({
    cabinetNom: invitation.cabinetNom,
    coproprieteNom: invitation.coproprieteNom,
    numeroSignalement: numeroSignalementQr(lien.signalementId),
    createurNom: lien.createurNom,
    lien: urlConstatCabinetQr(invitation.identifiant, lien.jeton, origineLiensQr()),
    expireLe: lien.expireLe,
    destinataires: invitation.destinataires,
  })
  if (envoi.success) return null
  logger.error(`${CONTEXTE} invitation du syndic refusée par le service d’e-mail : lien retiré`, { id: lien.id, destinataires: invitation.destinataires.length })
  const retrait = await supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).delete().eq('id', lien.id)
  if (retrait.error) logger.error(`${CONTEXTE} lien du constat : retrait après un envoi refusé impossible`, { code: retrait.error.code, id: lien.id })
  return refus('envoi_impossible')
}

/** Liens d'un signalement (annulés et repris compris, jusqu'à leur purge, à l'expiration). */
const compterLiens = (signalementId: string) =>
  supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).select('id', { count: 'exact', head: true }).eq('signalement_id', signalementId)

/**
 * Liens d'une copropriété créés depuis 24 heures (cree_le, posé par la base), tous rôles et tous états : un lien annulé
 * ou repris reste compté jusqu'à sa purge, à l'expiration.
 */
const compterLiensCopropriete = (coproprieteId: string) =>
  supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).select('id', { count: 'exact', head: true })
    .eq('copropriete_id', coproprieteId).gt('cree_le', new Date(Date.now() - JOUR_MS).toISOString())

/** Plafond des liens de la copropriété atteint : 429 plafond_liens, copropriété au journal, nom du plafond à Sentry. */
function refusPlafondCopropriete(coproprieteId: string): CreationLienResultatQr {
  logger.warn(`${CONTEXTE} lien du constat refusé : plafond de la copropriété sur 24 heures atteint`, { copropriete: coproprieteId })
  signalerPlafondConstatQr('liens_copropriete')
  return refus('plafond_liens')
}

/** Résultat d'un compte (select … { count, head }). */
interface CompteQr { error: ErreurBase | null; count: number | null }

/**
 * Compte lu avant l'insertion : `atteint(nombre)` dit si la limite est atteinte (refus rendu par l'appelant) ; table
 * absente → lien inactif (repli) ; compte illisible → 500. Rend le nombre, ou le refus.
 */
function compteAvantInsertion(compte: CompteQr): OuRefusQr<{ nombre: number }> {
  if (compte.error) {
    if (!structureAbsenteQr(compte.error)) return { refus: panne('compte des liens', compte.error) }
    journaliserRepliSignalEauQr('liens du constat', compte.error)
    return { refus: refus('lien_inactif') }
  }
  if (typeof compte.count !== 'number') return { refus: panne('compte des liens', { code: 'sans_compte' }) }
  return { nombre: compte.count }
}

/**
 * Comptes avant l'insertion, l'un après l'autre : trois liens du signalement → 409 trop_de_liens ; trente liens de la
 * copropriété depuis 24 heures → 429 plafond_liens ; table absente → lien inactif (repli) ; compte illisible → 500.
 * Syndic : puis ses plafonds (refusPlafondsAvantInsertion). Rend null quand l'insertion peut suivre.
 */
async function refusAvantInsertion(
  preuve: { signalementId: string; coproprieteId: string }, role: CreationLienQr['role'],
): Promise<CreationLienResultatQr | null> {
  const duSignalement = compteAvantInsertion(await compterLiens(preuve.signalementId))
  if ('refus' in duSignalement) return duSignalement.refus
  if (duSignalement.nombre >= LIENS_MAX_PAR_SIGNALEMENT) return refus('trop_de_liens')
  const deLaCopropriete = compteAvantInsertion(await compterLiensCopropriete(preuve.coproprieteId))
  if ('refus' in deLaCopropriete) return deLaCopropriete.refus
  if (deLaCopropriete.nombre >= LIENS_MAX_PAR_COPROPRIETE_JOUR) return refusPlafondCopropriete(preuve.coproprieteId)
  return role === 'syndic' ? refusPlafondsAvantInsertion(preuve.signalementId, preuve.coproprieteId) : null
}

/**
 * Budgets tenus hors de la base (checkRateLimit), pris juste avant l'insertion, du plus étroit au plus large : une
 * création refusée plus tôt n'en consomme aucun, et une invitation refusée n'entame pas le plafond du service.
 * Syndic : 20 invitations par cabinet et par heure (429 plafond_syndic, cabinet au journal) ; puis, pour tout lien,
 * 500 par jour pour tout le service (429 plafond_liens, nom du plafond à Sentry). Rend null quand l'insertion peut
 * suivre.
 */
async function refusBudgets(role: CreationLienQr['role'], cabinetId: string): Promise<CreationLienResultatQr | null> {
  if (role === 'syndic' && !(await checkRateLimit(`qr_constat_invitations_cabinet_${cabinetId}`, LIENS_SYNDIC_MAX_PAR_CABINET_HEURE, HEURE_MS))) {
    logger.warn(`${CONTEXTE} invitation du syndic refusée : plafond horaire du cabinet atteint`, { cabinet: cabinetId })
    return refus('plafond_syndic')
  }
  if (!(await checkRateLimit('qr_constat_liens_global', LIENS_MAX_DU_SERVICE_JOUR, JOUR_MS))) {
    logger.warn(`${CONTEXTE} lien du constat refusé : plafond global du jour atteint`)
    signalerPlafondConstatQr('liens_service')
    return refus('plafond_liens')
  }
  return null
}

/**
 * Contrainte CHECK de la table des liens violée (23514) : taille → trop_lourd (avertissement) ; toute autre → serveur
 * (erreur) ; null : pas une 23514. Au journal, le code et le nom de la contrainte seuls (`objet` : ce qui est refusé).
 */
function refusContrainteLien(erreur: ErreurBase, objet: string): 'trop_lourd' | 'serveur' | null {
  if (erreur.code !== CODE_CONTRAINTE_CHECK) return null
  const contrainte = contrainteLienVioleeQr(erreur)
  if (CONTRAINTES_TAILLE_LIENS.includes(contrainte)) {
    logger.warn(`${CONTEXTE} ${objet} refusé par la base (taille)`, { code: erreur.code, contrainte })
    return 'trop_lourd'
  }
  // Durée (expire_le) ou autre règle que le code contrôle déjà : un écart entre le code et la base, pas la saisie.
  logger.error(`${CONTEXTE} ${objet} refusé par la base (contrainte)`, { code: erreur.code, contrainte })
  return 'serveur'
}

/**
 * Insertion refusée par la base : seconde invitation du syndic pour le signalement (23505 de l'index unique partiel,
 * reconnu par son nom dans le message, jamais journalisé) → 409 syndic_deja_invite ; taille → 413 ; structure absente
 * → lien inactif (repli) ; toute autre → 500. L'index tranche entre deux créations simultanées (double appui) : celle
 * qui échoue ici trouve l'invitation déjà ENREGISTRÉE, pas forcément déjà partie — si l'envoi de l'autre échoue, sa
 * ligne est retirée et un nouvel essai du résident passe.
 */
function refusInsertion(erreur: ErreurBase): CreationLienResultatQr {
  if (erreur.code === CODE_CLE_EN_DOUBLE && (erreur.message ?? '').includes(`"${INDEX_INVITATION_SYNDIC_UNIQUE}"`)) return refus('syndic_deja_invite')
  const contrainte = refusContrainteLien(erreur, 'lien du constat')
  if (contrainte) return refus(contrainte)
  if (!structureAbsenteQr(erreur)) return panne('écriture du lien', erreur)
  journaliserRepliSignalEauQr('liens du constat', erreur)
  return refus('lien_inactif')
}

/**
 * Compte relu APRÈS l'insertion : au-delà de `max`, la ligne se retire elle-même (par son identifiant) et `depasse()`
 * rend le refus ; compte relu illisible : retirée aussi (500). Retrait impossible : code seul au journal, 500. Rend null
 * quand la ligne reste.
 */
async function retirerSiCompteDepasse(relu: CompteQr, max: number, id: string, depasse: () => CreationLienResultatQr): Promise<CreationLienResultatQr | null> {
  const compteRelu = relu.error ? null : relu.count
  if (compteRelu === null) logger.error(`${CONTEXTE} lien du constat : compte des liens relu impossible`, { code: relu.error?.code ?? 'sans_compte' })
  else if (compteRelu <= max) return null
  const retrait = await supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).delete().eq('id', id)
  if (retrait.error) return panne('retrait d’un lien au-delà de la limite', retrait.error)
  return compteRelu === null ? refus('serveur') : depasse()
}

/**
 * Créations simultanées (plusieurs adresses IP) : chacune a pu lire les mêmes comptes avant d'insérer. Les comptes
 * relus APRÈS l'insertion voient toutes les lignes validées avant eux ; au-delà d'une limite, la ligne se retire
 * elle-même. La ligne gardée validée en dernier a relu toutes les autres gardées : jamais plus de trois liens ne restent
 * pour un signalement, ni plus de trente sur 24 heures pour une copropriété. Des créations simultanées peuvent toutes
 * être refusées : le résident recommence. Signalement d'abord (409 trop_de_liens), puis copropriété (429
 * plafond_liens). Rend null quand la ligne reste.
 */
async function retirerSiLimiteDepassee(preuve: { signalementId: string; coproprieteId: string }, id: string): Promise<CreationLienResultatQr | null> {
  const duSignalement = await retirerSiCompteDepasse(await compterLiens(preuve.signalementId), LIENS_MAX_PAR_SIGNALEMENT, id, () => refus('trop_de_liens'))
  if (duSignalement) return duSignalement
  return retirerSiCompteDepasse(
    await compterLiensCopropriete(preuve.coproprieteId), LIENS_MAX_PAR_COPROPRIETE_JOUR, id, () => refusPlafondCopropriete(preuve.coproprieteId),
  )
}

/**
 * Crée le lien qui invite l'autre partie (`entree.partie`) à remplir et signer sa partie du constat. Dans cet ordre :
 * preuve (signature, expiration) ; rôle permis par l'origine de la fuite ; taille de l'instantané gardé, mesurée comme
 * la base : il est réduit ici, quoi qu'ait envoyé le navigateur, à ce que l'invité verra avant de signer, plus l'origine
 * et la partie du résident (instantanePourLien, la fonction du navigateur ; audit de sécurité du lot 2, M3) : ni réponse
 * de la partie invitée, ni réponse dont la question n'est pas affichée, ni « Fait à », ni « Le », ni signature, ni
 * photo ; le schéma du corps a déjà refusé toute adresse web (B5) ; syndic, en production
 * sans stockage partagé des débits : 503 indisponible, rien lu en base ; signalement existant de
 * la copropriété de la preuve ; constat et lien actifs au cabinet ; syndic : ses adresses (aucune → 409, rien
 * d'écrit) ; au plus trois liens par signalement, trente par copropriété sur 24 heures et, pour le syndic, cinq
 * invitations par copropriété sur une heure, contrôlés avant l'insertion puis relus après ; une invitation du syndic par
 * signalement, comptée avant l'insertion et garantie par l'index unique de la base ; budgets du cabinet (invitations)
 * et du service, pris juste avant l'insertion ; syndic : l'e-mail qui porte le lien (refusé → ligne retirée, 502).
 * Rend le jeton (voisin seulement), la clé de suivi et l'échéance ; des deux premiers, seules les empreintes sont
 * écrites. Ne lève pas sur une erreur de la base.
 */
export async function creerLienConstatQr(entree: CreationLienQr): Promise<CreationLienResultatQr> {
  const preuve = await verifierPreuveConstatQr(entree.preuve)
  if (!preuve) return refus('preuve_invalide')
  if (!roleLienAutorise(entree.role, entree.instantane)) return refus('role_refuse')
  const instantane = instantanePourLien(entree.instantane, entree.partie)
  if (tailleJsonEnBaseQr(instantane) > TAILLE_MAX_INSTANTANE) return refus('trop_lourd')
  // L'invitation envoie un e-mail sous des plafonds comptés hors de la base : sans stockage partagé, elle est refusée.
  if (entree.role === 'syndic' && stockageDebitsAbsentQr()) return refus('indisponible')

  const actif = await lienActifPourPreuve(preuve)
  if ('refus' in actif) return actif.refus
  // Syndic : ses adresses sont lues avant toute écriture (aucune → aucune ligne) ; voisin : invitation null.
  const preparation = entree.role === 'syndic' ? await preparerInvitationSyndic(preuve.coproprieteId, actif.cabinetId, actif.copro) : { invitation: null }
  if ('refus' in preparation) return preparation.refus
  const limite = (await refusAvantInsertion(preuve, entree.role)) ?? (await refusBudgets(entree.role, actif.cabinetId))
  if (limite) return limite

  const jeton = randomHex(OCTETS_JETON_LIEN)
  const suivi = randomHex(OCTETS_JETON_LIEN)
  const [jetonEmpreinte, suiviEmpreinte] = await Promise.all([empreinteJetonQr(jeton), empreinteJetonQr(suivi)])
  const expireLe = new Date(Date.now() + DUREE_LIEN_CONSTAT_JOURS * JOUR_MS - MARGE_EXPIRATION_MS)
  const insertion = await supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).insert({
    jeton_empreinte: jetonEmpreinte,
    suivi_empreinte: suiviEmpreinte,
    signalement_id: preuve.signalementId,
    copropriete_id: preuve.coproprieteId,
    role: entree.role,
    partie: entree.partie,
    createur_nom: entree.createurNom,
    instantane,
    // cree_le : défaut now() de la base, jamais écrit ici.
    expire_le: expireLe.toISOString(),
  }).select('id').single()
  if (insertion.error) return refusInsertion(insertion.error)
  const id = (insertion.data as { id?: unknown } | null)?.id
  if (typeof id !== 'string') return panne('écriture du lien', { code: 'sans_identifiant' })

  const depasse = await retirerSiLimiteDepassee(preuve, id)
  if (depasse) return depasse
  const lien = { id, jeton, expireLe, signalementId: preuve.signalementId, coproprieteId: preuve.coproprieteId, createurNom: entree.createurNom }
  const echec = await inviterSyndic(preparation.invitation, lien)
  if (echec) return echec
  return { ok: true, id, jeton: entree.role === 'voisin' ? jeton : null, suivi, expireLe: expireLe.toISOString() }
}

// ── Lecture et réponse de l'invité (tâche 5) ─────────────────────────────────

/** Lien qui ne sert plus : déjà répondu (ou repris par le résident), annulé, expiré. Rendu sans aucune donnée. */
export type LienFiniQr = 'utilise' | 'annule' | 'expire'
/** Jeton hors forme ou inconnu, cabinet qui ne propose plus le lien ; ou erreur de la base. */
export type LienIndisponibleQr = 'introuvable' | 'serveur'

/** Ce que l'écran de l'invité reçoit d'un lien valable, rien d'autre (aucun identifiant interne). */
export interface LienConstatInviteQr {
  /** La partie que l'invité remplit. */
  partie: PartieSignalEau
  role: RoleLienConstatQr
  /** Nom du résident qui a créé le lien. */
  createurNom: string
  /** Réponses du résident montrées à l'invité : aucune clé de la partie invitée, ni signature ni photo. */
  instantane: ValeursSignalEau
  /** Échéance du lien (ISO). */
  expireLe: string
  habillage: HabillageSignalEauQr
  cabinetNom: string
  /** Logo du cabinet sur la page : comme la page du QR code, un logo présent ET l'accord du cabinet pour le constat. */
  logo: boolean
  /** Adresse de contact du cabinet, pour les droits de la personne invitée (RGPD, art. 13) ; null : aucune valable. */
  contact: string | null
  /** Politique de confidentialité du cabinet (https) ; null : aucune valable. */
  politiqueUrl: string | null
}

export type LectureLienConstatQr = ({ statut: 'ok' } & LienConstatInviteQr) | { statut: LienFiniQr | LienIndisponibleQr }
export type ReponseLienResultatQr = 'ok' | LienFiniQr | LienIndisponibleQr | 'trop_lourd'

/**
 * En-têtes de toute réponse des routes de l'invité et de la route de suivi du résident, erreurs comprises : jamais en
 * cache (navigateur, Cloudflare), et aucun en-tête Referer envoyé depuis ces réponses.
 */
export function entetesInviteLienQr<R extends Response>(reponse: R): R {
  sansCacheQr(reponse).headers.set('Referrer-Policy', 'no-referrer')
  return reponse
}

/** Colonnes lues pour l'invité : ni suivi_empreinte, ni signalement_id, ni la réponse. */
const COLONNES_LIEN_INVITE = 'id, copropriete_id, role, partie, createur_nom, instantane, expire_le, annule_le, repondu_le, repris_le'

/** Une ligne, telle que les routes de l'invité s'en servent. */
interface LigneLienInviteQr {
  id: string
  coproprieteId: string
  role: RoleLienConstatQr
  partie: PartieSignalEau
  createurNom: string
  instantane: ValeursSignalEau
  /** Échéance, en millisecondes. */
  expireLe: number
  annule: boolean
  /** Réponse déjà reçue (repondu_le), ou reprise par le résident (repris_le). */
  utilise: boolean
}

const posee = (valeur: unknown): boolean => valeur !== null && valeur !== undefined
const estRoleLien = (valeur: unknown): valeur is RoleLienConstatQr =>
  typeof valeur === 'string' && (ROLES_LIEN_CONSTAT as readonly string[]).includes(valeur)
const estPartie = (valeur: unknown): valeur is PartieSignalEau => valeur === 'A' || valeur === 'B'

/** Réponses lues dans un jsonb : textes, cases et listes de textes seulement ; tout autre contenu est ignoré. */
function valeursDepuisJsonQr(json: unknown): ValeursSignalEau {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return {}
  return Object.fromEntries(Object.entries(json).filter(([, v]) =>
    typeof v === 'string' || typeof v === 'boolean' || (Array.isArray(v) && v.every((x) => typeof x === 'string'))))
}

/** Ligne lue → ce que les routes de l'invité en gardent ; null : ligne illisible (écart entre le code et la base). */
function ligneLienInvite(ligne: Readonly<Record<string, unknown>>): LigneLienInviteQr | null {
  const { id, copropriete_id: coproprieteId, role, partie, createur_nom: createurNom } = ligne
  const expireLe = typeof ligne.expire_le === 'string' ? Date.parse(ligne.expire_le) : Number.NaN
  if (typeof id !== 'string' || typeof coproprieteId !== 'string' || typeof createurNom !== 'string') return null
  if (!estRoleLien(role) || !estPartie(partie) || !Number.isFinite(expireLe)) return null
  return {
    id, coproprieteId, role, partie, createurNom, instantane: valeursDepuisJsonQr(ligne.instantane), expireLe,
    annule: posee(ligne.annule_le), utilise: posee(ligne.repondu_le) || posee(ligne.repris_le),
  }
}

/** État d'une ligne pour l'invité, dans cet ordre : réponse déjà reçue, annulé, expiré ; sinon valable. */
function statutLigneLien(ligne: LigneLienInviteQr): 'ok' | LienFiniQr {
  if (ligne.utilise) return 'utilise'
  if (ligne.annule) return 'annule'
  return ligne.expireLe > Date.now() ? 'ok' : 'expire'
}

/** Empreinte d'un jeton bien formé (64 hexadécimaux minuscules) ; null : hors forme, aucune requête à faire. */
const empreinteLienQr = async (jeton: string): Promise<string | null> =>
  (FORMAT_JETON_LIEN_CONSTAT.test(jeton) ? empreinteJetonQr(jeton) : null)

/**
 * Erreur de la base sur une route de l'invité ou du suivi : structure absente → introuvable (aucun lien ne peut exister ;
 * repli journalisé une fois) ; toute autre → serveur, le code seul au journal.
 */
function erreurBaseInvite(
  operation: string, etape: string, erreur: ErreurBase, journaliserRepli: (operation: string, erreur: ErreurBase) => void,
): LienIndisponibleQr {
  if (structureAbsenteQr(erreur)) {
    journaliserRepli(operation, erreur)
    return 'introuvable'
  }
  logger.error(`${CONTEXTE} ${operation} : ${etape} impossible`, { code: erreur.code })
  return 'serveur'
}

/** La ligne d'un lien, par l'empreinte de son jeton (une lecture) ; absente : introuvable. */
async function lireLigneLien(empreinte: string, operation: string): Promise<{ ligne: LigneLienInviteQr } | { statut: LienIndisponibleQr }> {
  const { data, error } = await supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).select(COLONNES_LIEN_INVITE)
    .eq('jeton_empreinte', empreinte).maybeSingle()
  if (error) return { statut: erreurBaseInvite(operation, 'lecture du lien', error, journaliserRepliSignalEauQr) }
  if (!data) return { statut: 'introuvable' }
  const ligne = ligneLienInvite(data as Record<string, unknown>)
  if (ligne) return { ligne }
  logger.error(`${CONTEXTE} ${operation} : ligne du lien illisible`)
  return { statut: 'serveur' }
}

/** Ce que l'invité peut lire du cabinet de la page : son id, son nom (rogné), son réglage du constat, son contact et sa politique. */
interface CabinetDuLienQr extends ContactCabinetQr { cabinetId: string; cabinetNom: string; reglage: ReglageConstatDdeQr }

/**
 * Copropriété lue pour un jeton inconnu : un uuid qu'aucune ligne ne porte. La lecture est faite quand même, pour qu'un
 * jeton inconnu et le jeton d'un autre cabinet demandent les mêmes lectures (lienDuCabinetQr).
 */
const COPROPRIETE_ABSENTE = '00000000-0000-0000-0000-000000000000'

/** Le cabinet de l'identifiant du chemin de la page (une lecture : id, nom, réglage, contact et politique ensemble) ; aucun : null. */
async function cabinetDuChemin(identifiant: string, operation: string): Promise<{ cabinet: CabinetDuLienQr | null } | { statut: LienIndisponibleQr }> {
  const { data, error } = await supabaseAdmin.from(TABLE_CABINETS_QR)
    .select(`id, nom, ${COLONNES_CONSTAT_DDE_QR}, ${COLONNES_SIGNALEAU_QR}, ${COLONNES_CONTACT_CABINET_QR}`)
    .eq('identifiant', identifiant).maybeSingle()
  if (error) return { statut: erreurBaseInvite(operation, 'lecture du cabinet', error, journaliserRepliConstatDdeQr) }
  const ligne = data as Record<string, unknown> | null
  if (typeof ligne?.id !== 'string') return { cabinet: null }
  const cabinetNom = typeof ligne.nom === 'string' ? ligne.nom.trim() : ''
  return { cabinet: { cabinetId: ligne.id, cabinetNom, reglage: reglageConstatDdeDepuisLigneQr(ligne), ...contactCabinetDepuisLigneQr(ligne) } }
}

/**
 * Le lien du jeton et le cabinet de la page, si ce lien est celui de ce cabinet (correction du tour 1 de la tâche 14 :
 * un lien ne s'ouvre que sur la page de son cabinet, avec son nom, ses couleurs et son logo). Sinon introuvable : jeton
 * inconnu, identifiant qu'aucun cabinet ne porte, copropriété du lien désactivée, détachée ou rattachée à un autre
 * cabinet. Toujours la même suite de lectures, pour que rien ne distingue ces cas, ni la réponse ni sa durée : la ligne
 * du lien (par l'empreinte) et le cabinet (par l'identifiant) ensemble, puis la copropriété du lien, lue aussi pour un
 * jeton inconnu (COPROPRIETE_ABSENTE). Erreur de la base : serveur, rendu sans attendre.
 */
async function lienDuCabinetQr(
  empreinte: string, identifiant: string, operation: string,
): Promise<{ ligne: LigneLienInviteQr; cabinet: CabinetDuLienQr } | { statut: LienIndisponibleQr }> {
  const [lecture, chemin] = await Promise.all([lireLigneLien(empreinte, operation), cabinetDuChemin(identifiant, operation)])
  if ('statut' in lecture && lecture.statut === 'serveur') return lecture
  if ('statut' in chemin && chemin.statut === 'serveur') return chemin
  const ligne = 'ligne' in lecture ? lecture.ligne : null
  const copro = await supabaseAdmin.from(TABLE_COPROPRIETES_QR).select('cabinet_id, actif')
    .eq('id', ligne?.coproprieteId ?? COPROPRIETE_ABSENTE).maybeSingle()
  if (copro.error) return { statut: erreurBaseInvite(operation, 'lecture de la copropriété', copro.error, journaliserRepliGestionQr) }
  const cabinet = 'cabinet' in chemin ? chemin.cabinet : null
  if (!ligne || !cabinet || cabinetDeCoproprieteServie(copro.data) !== cabinet.cabinetId) return { statut: 'introuvable' }
  return { ligne, cabinet }
}

/**
 * Lien lisible par l'invité depuis la page de `identifiant` : jeton et identifiant en forme (sinon introuvable, sans
 * requête), lien de ce cabinet (lienDuCabinetQr), encore valable (sinon son statut), proposé par le cabinet — constat ET
 * lien actifs (ses deux accords datés), nom lisible : sinon introuvable ; le cabinet qui retire son accord arrête aussi
 * la lecture et la réponse des liens en cours. Introuvable aussi quand l'adresse de contact ou la politique de
 * confidentialité du cabinet manque ou n'a plus sa forme (correction du tour 1 de la tâche 16, S4, décision 63) :
 * exigées pour activer le lien, elles peuvent avoir été retirées depuis, et la page ne pourrait plus donner à l'invité
 * l'information qui lui est due (RGPD, art. 13). Lues avec le cabinet : aucune lecture de plus, et rien ne distingue ce
 * cas d'un lien éteint.
 */
async function lienValableDuCabinetQr(
  jeton: string, identifiant: string, operation: string,
): Promise<{ ligne: LigneLienInviteQr; cabinet: CabinetDuLienQr; empreinte: string } | { statut: LienFiniQr | LienIndisponibleQr }> {
  if (!validerIdentifiantCabinetQr(identifiant).ok) return { statut: 'introuvable' }
  const empreinte = await empreinteLienQr(jeton)
  if (!empreinte) return { statut: 'introuvable' }
  const lu = await lienDuCabinetQr(empreinte, identifiant, operation)
  if ('statut' in lu) return lu
  const statut = statutLigneLien(lu.ligne)
  if (statut !== 'ok') return { statut }
  if (!reglageProposeLien(lu.cabinet.reglage) || !lu.cabinet.cabinetNom || manqueLienConstatQr(lu.cabinet).length > 0) return { statut: 'introuvable' }
  return { ...lu, empreinte }
}

/**
 * Lien ouvert par l'invité (POST …/constat/liens/lire, jeton et identifiant du chemin de sa page dans le corps) : ce que
 * son écran affiche, rien d'autre — aucun identifiant interne, instantané réduit de nouveau à ce que l'invité voit
 * (instantanePourLien : une ligne écrite avant la réduction faite à la création n'en rend pas davantage). Lien expiré,
 * annulé ou déjà répondu : son statut seul. Introuvable : jeton ou
 * identifiant hors forme (sans requête), jeton inconnu, lien d'un autre cabinet, ou cabinet qui ne propose plus le lien
 * (lienValableDuCabinetQr). Lectures : la ligne du lien (par l'empreinte) et le cabinet (par l'identifiant), la
 * copropriété, puis, si le cabinet a accordé son logo pour la page du constat, les métadonnées du logo. Contact et
 * politique de confidentialité du cabinet (exigés pour activer le lien) : rendus pour l'information due à l'invité
 * (RGPD, art. 13) ; l'un des deux absent ou hors de sa forme : introuvable (lienValableDuCabinetQr). Ne lève pas sur
 * une erreur de la base (serveur).
 */
export async function lireLienConstatQr(jeton: string, identifiant: string): Promise<LectureLienConstatQr> {
  const lu = await lienValableDuCabinetQr(jeton, identifiant, 'lien du constat lu par l’invité')
  if ('statut' in lu) return lu
  const { ligne, cabinet } = lu
  const { reglage } = cabinet
  return {
    statut: 'ok', partie: ligne.partie, role: ligne.role, createurNom: ligne.createurNom,
    instantane: instantanePourLien(ligne.instantane, ligne.partie), expireLe: new Date(ligne.expireLe).toISOString(),
    habillage: { couleurPrincipale: reglage.couleurPrincipale, couleurAccent: reglage.couleurAccent },
    cabinetNom: cabinet.cabinetNom,
    logo: reglage.logo && (await lireMetaLogoCabinetQr({ id: cabinet.cabinetId })) !== null,
    contact: cabinet.contact, politiqueUrl: cabinet.politiqueUrl,
  }
}

/**
 * Réponse gardée : celles des seuls champs de la partie invitée (etapesPartieInvitee, sur l'instantané de la ligne),
 * toute autre clé écartée en silence ; et la signature (déjà contrôlée par le schéma : PNG en data URL).
 */
function reponseGardee(reponse: ReponseLienQr, ligne: LigneLienInviteQr): ReponseLienQr {
  const champs = new Set(etapesPartieInvitee(ligne.partie, ligne.instantane).flatMap((etape) => etape.champs.map((champ) => champ.id)))
  return { valeurs: Object.fromEntries(Object.entries(reponse.valeurs).filter(([cle]) => champs.has(cle))), signature: reponse.signature }
}

/** Rien d'écrit : la ligne relue dit pourquoi (réponse déjà reçue, annulé, expiré, ligne retirée) ; encore valable : serveur. */
async function statutApresEcritureVaine(empreinte: string, operation: string): Promise<ReponseLienResultatQr> {
  const relue = await lireLigneLien(empreinte, operation)
  if ('statut' in relue) return relue.statut
  const statut = statutLigneLien(relue.ligne)
  if (statut !== 'ok') return statut
  logger.error(`${CONTEXTE} ${operation} : rien d’écrit, lien encore valable`)
  return 'serveur'
}

/**
 * Réponse de l'invité (POST …/constat/liens/reponse, jeton et identifiant du chemin de sa page dans le corps), une seule
 * fois. Dans cet ordre : lien valable de ce cabinet (lienValableDuCabinetQr : introuvable, ou le statut d'un lien fini) ;
 * réponses réduites aux champs de la partie invitée ; taille de ce qui serait gardé mesurée comme la base (au-delà de
 * 80 000 octets : trop_lourd, rien d'écrit) ; mise à jour conditionnelle de reponse et repondu_le ensemble (repondu_le
 * et annule_le nuls, expire_le à venir). Rien d'écrit (réponse simultanée, annulation ou expiration entre la lecture et
 * l'écriture) : ligne relue pour rendre son statut. Contrainte de taille de la base → trop_lourd. Ne lève pas sur une
 * erreur de la base (serveur).
 */
export async function repondreLienConstatQr(jeton: string, identifiant: string, reponse: ReponseLienQr): Promise<ReponseLienResultatQr> {
  const operation = 'réponse de l’invité au lien du constat'
  const lu = await lienValableDuCabinetQr(jeton, identifiant, operation)
  if ('statut' in lu) return lu.statut
  const { ligne, empreinte } = lu

  const gardee = reponseGardee(reponse, ligne)
  if (tailleJsonEnBaseQr(gardee) > TAILLE_MAX_REPONSE) return 'trop_lourd'
  const maintenant = new Date().toISOString()
  const ecriture = await supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).update({ reponse: gardee, repondu_le: maintenant })
    .eq('id', ligne.id).is('repondu_le', null).is('annule_le', null).gt('expire_le', maintenant)
    .select('id')
  if (ecriture.error) {
    return refusContrainteLien(ecriture.error, 'lien du constat (réponse de l’invité)')
      ?? erreurBaseInvite(operation, 'écriture de la réponse', ecriture.error, journaliserRepliSignalEauQr)
  }
  if (Array.isArray(ecriture.data) && ecriture.data.length > 0) return 'ok'
  return statutApresEcritureVaine(empreinte, operation)
}

// ── Suivi par le résident (tâche 6) ──────────────────────────────────────────

/** État d'un lien pour le résident qui l'a créé. */
export type EtatSuiviLienQr = 'en_attente' | 'repondu' | 'repris' | 'expire' | 'annule' | 'introuvable'
/** Ce que le suivi rend : l'état, et la réponse de l'invité dans l'état « repondu » ; `serveur` : erreur de la base. */
export type SuiviLienResultatQr = { etat: EtatSuiviLienQr; reponse?: ReponseLienQr } | { etat: 'serveur' }

/** Colonnes lues pour le suivi : l'empreinte de la clé, les dates d'état et la réponse de l'invité. */
const COLONNES_LIEN_SUIVI = 'suivi_empreinte, reponse, expire_le, annule_le, repondu_le, repris_le'

/** Une ligne, telle que le suivi s'en sert. */
interface LigneLienSuiviQr {
  /** Échéance, en millisecondes. */
  expireLe: number
  annule: boolean
  repris: boolean
  repondu: boolean
  /** Réponse de l'invité (jsonb), telle que lue. */
  reponse: unknown
}

const encodeurEmpreintes = new TextEncoder()

/**
 * L'empreinte lue en base est-elle celle de la clé reçue ? Comparaison à temps constant (timingSafeEqual, comme le
 * secret des tâches planifiées : lib/cron/autorisation.ts) de deux textes de 64 hexadécimaux ; empreinte lue hors
 * forme : jamais égale.
 */
function empreintesEgalesQr(lue: unknown, attendue: string): boolean {
  if (typeof lue !== 'string' || !FORMAT_JETON_LIEN_CONSTAT.test(lue)) return false
  return timingSafeEqual(encodeurEmpreintes.encode(lue), encodeurEmpreintes.encode(attendue))
}

/**
 * La ligne d'un lien, par son identifiant (une lecture), si la clé de suivi est la sienne. Identifiant inconnu ou
 * mauvaise clé : introuvable, sans différence. Échéance illisible (écart entre le code et la base) : serveur.
 */
async function lireLigneSuivi(
  id: string, empreinte: string, operation: string,
): Promise<{ ligne: LigneLienSuiviQr } | { etat: 'introuvable' | 'serveur' }> {
  const { data, error } = await supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).select(COLONNES_LIEN_SUIVI).eq('id', id).maybeSingle()
  if (error) return { etat: erreurBaseInvite(operation, 'lecture du lien', error, journaliserRepliSignalEauQr) }
  const lue = data as Record<string, unknown> | null
  if (!lue || !empreintesEgalesQr(lue.suivi_empreinte, empreinte)) return { etat: 'introuvable' }
  const expireLe = typeof lue.expire_le === 'string' ? Date.parse(lue.expire_le) : Number.NaN
  if (!Number.isFinite(expireLe)) {
    logger.error(`${CONTEXTE} ${operation} : ligne du lien illisible`)
    return { etat: 'serveur' }
  }
  return { ligne: { expireLe, annule: posee(lue.annule_le), repris: posee(lue.repris_le), repondu: posee(lue.repondu_le), reponse: lue.reponse } }
}

/** État d'une ligne pour le résident, dans cet ordre : annulé, repris, expiré, répondu ; sinon en attente. */
function etatLigneSuivi(ligne: LigneLienSuiviQr): Exclude<EtatSuiviLienQr, 'introuvable'> {
  if (ligne.annule) return 'annule'
  if (ligne.repris) return 'repris'
  if (ligne.expireLe <= Date.now()) return 'expire'
  return ligne.repondu ? 'repondu' : 'en_attente'
}

/**
 * Ce que le résident reçoit d'une ligne : son état ; la réponse de l'invité dans l'état « repondu » seulement, relue par
 * le schéma qui l'a admise (ses réponses, sa signature PNG) ; illisible : serveur.
 */
function resultatSuivi(ligne: LigneLienSuiviQr, operation: string): SuiviLienResultatQr {
  const etat = etatLigneSuivi(ligne)
  if (etat !== 'repondu') return { etat }
  const reponse = reponseLienSchema.safeParse(ligne.reponse)
  if (reponse.success) return { etat, reponse: reponse.data }
  logger.error(`${CONTEXTE} ${operation} : réponse de l’invité illisible`)
  return { etat: 'serveur' }
}

/**
 * Ce qu'une annulation ou une reprise efface de la ligne (minimisation) : la réponse de l'invité, l'instantané des
 * réponses du résident (« {} » : la colonne est NOT NULL) et le nom du résident ('' : NOT NULL aussi ; la contrainte de
 * la base ne fixe qu'un maximum). La ligne, elle, reste jusqu'à son expiration, comptée dans les plafonds.
 */
const LIGNE_VIDEE = { reponse: null, instantane: {}, createur_nom: '' } as const

/**
 * Mise à jour conditionnelle d'une action du résident, par l'identifiant de la ligne. Reprise : repris_le posé et la
 * ligne vidée (LIGNE_VIDEE), si la réponse a été reçue, ni reprise ni annulée, et le lien pas expiré. Annulation :
 * annule_le posé et la ligne vidée aussi, si le lien n'est ni annulé ni repris.
 */
function ecritureSuivi(id: string, action: Exclude<SuiviLienQr['action'], 'lire'>, maintenant: string) {
  const liens = supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR)
  if (action === 'annuler') {
    return liens.update({ annule_le: maintenant, ...LIGNE_VIDEE }).eq('id', id).is('annule_le', null).is('repris_le', null).select('id')
  }
  return liens.update({ repris_le: maintenant, ...LIGNE_VIDEE }).eq('id', id)
    .not('repondu_le', 'is', null).is('repris_le', null).is('annule_le', null).gt('expire_le', maintenant)
    .select('id')
}

/**
 * Suivi d'un lien par le résident qui l'a créé (POST /api/vitfixsignal/constat/suivi), avec la clé de suivi rendue à
 * la création. Identifiant, clé et action hors forme : introuvable, sans requête. Sinon UNE lecture de la ligne, par
 * son identifiant, puis l'empreinte de la clé comparée à temps constant : identifiant inconnu ou mauvaise clé,
 * introuvable (la même réponse). Puis, selon l'action :
 *   - lire : l'état (annule > repris > expire > repondu > en_attente), la réponse de l'invité dans l'état repondu seul ;
 *   - reprise : la réponse effacée du serveur et l'instantané vidé (ecritureSuivi) → repris ; lire rend ensuite repris,
 *     jusqu'à la purge du lien, à son expiration ;
 *   - annuler : le lien annulé, la réponse effacée et l'instantané vidé (ecritureSuivi) → annule.
 * Contrat avec l'écran du résident (décision du 10/12/2026) : « reprise » efface la réponse pour de bon, signature de
 * l'invité comprise. L'écran ne l'envoie donc qu'APRÈS avoir créé le PDF du constat ; avant, il lit la réponse par
 * « lire », autant de fois qu'il le faut (l'état reste repondu). Une reprise envoyée plus tôt perd la signature.
 * Rien d'écrit (état qui ne s'y prête pas, ou changé entre la lecture et l'écriture) : ligne relue, son état courant
 * rendu, sans erreur. Le cabinet n'est pas relu : le résident garde la main sur son lien même si le cabinet a éteint le
 * lien. Table absente : introuvable (repli journalisé une fois) ; toute autre erreur de la base : serveur, code seul au
 * journal. Ni la clé ni son empreinte ne vont au journal ni dans un filtre. Ne lève pas sur une erreur de la base.
 */
export async function suivreLienConstatQr(id: string, suivi: string, action: SuiviLienQr['action']): Promise<SuiviLienResultatQr> {
  const operation = 'suivi du lien du constat par le résident'
  if (!suiviLienSchema.safeParse({ id, suivi, action }).success) return { etat: 'introuvable' }
  const empreinte = await empreinteJetonQr(suivi)
  const lecture = await lireLigneSuivi(id, empreinte, operation)
  if ('etat' in lecture) return lecture
  if (action === 'lire') return resultatSuivi(lecture.ligne, operation)

  const ecriture = await ecritureSuivi(id, action, new Date().toISOString())
  if (ecriture.error) {
    const etape = action === 'reprise' ? 'reprise de la réponse' : 'annulation du lien'
    return { etat: erreurBaseInvite(operation, etape, ecriture.error, journaliserRepliSignalEauQr) }
  }
  if (Array.isArray(ecriture.data) && ecriture.data.length > 0) return { etat: action === 'reprise' ? 'repris' : 'annule' }
  const relue = await lireLigneSuivi(id, empreinte, operation)
  return 'etat' in relue ? relue : resultatSuivi(relue.ligne, operation)
}

// ── Purge quotidienne (tâche 6) ──────────────────────────────────────────────

/**
 * Supprime les liens expirés (fonction SQL signalements_qr_constat_liens_purger de la migration 20261209, clé service ;
 * un lien annulé ou repris, déjà vidé, part lui aussi à son expiration) et rend leur nombre. Appelée chaque jour par la route du cron des purges
 * (app/api/cron/vitfixsignal-purge-cloture), après la purge des clôtures. Migration absente (fonction inconnue) : 0,
 * repli journalisé une fois. Toute autre erreur de la base : code seul au journal, puis une exception sans détail (la
 * route du cron répond 500 : son job échoue et se voit).
 */
export async function purgerLiensConstatQr(): Promise<number> {
  const operation = 'purge des liens du constat'
  const { data, error } = await supabaseAdmin.rpc('signalements_qr_constat_liens_purger')
  if (error) {
    if (fonctionSignalEauAbsenteQr(error)) {
      journaliserRepliSignalEauQr(operation, error)
      return 0
    }
    logger.error(`${CONTEXTE} ${operation} impossible`, { code: error.code })
    throw new Error(`${operation} impossible`)
  }
  const liens = typeof data === 'number' ? data : 0
  if (liens > 0) logger.info(`${CONTEXTE} ${operation}`, { liens })
  return liens
}
