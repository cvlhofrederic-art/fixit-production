// ── Vitfix Signal, côté serveur — constat Signal'Eau : liens d'invitation de l'autre partie (migration 20261209) ──
//
// Plan Signal'Eau du 09/12/2026, tâche 3 : création du lien. Clé service seule (supabaseAdmin), jamais depuis un
// composant client. Seule la preuve de signalement rendue par le dépôt ouvre la création (le jeton du QR code ne suffit
// jamais) ; elle doit désigner un signalement existant de sa copropriété, dont le cabinet a activé le constat ET le
// lien. Le jeton du lien et la clé de suivi (32 octets aléatoires chacun, en hexadécimal) ne sont rendus qu'une fois :
// la base n'en garde que l'empreinte SHA-256. Rôle « syndic » (fuite venue des parties communes) : ligne écrite, jeton
// non rendu au navigateur (l'invitation partira par e-mail, tâche 4).
// Migration du 09/12/2026 absente (colonnes du réglage, table des liens) : lien inactif, repli journalisé une fois.
// Toute autre erreur de la base : code seul au journal, jamais une donnée du constat, la preuve, le jeton ou la clé.
// Correction du 10/12/2026 (relecture) : la limite de trois liens tient aussi pour des créations simultanées (compte
// relu après l'insertion) ; une contrainte CHECK violée est reconnue par son nom (taille → 413, toute autre → 500).

import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { randomHex } from '@/lib/crypto-compat'
import {
  TABLE_COPROPRIETES_QR, TABLE_SIGNALEMENTS_QR, journaliserRepliGestionQr, structureAbsenteQr, type ErreurBase,
} from '@/lib/vitfixsignal/serveur'
import { empreinteJetonQr } from '@/lib/vitfixsignal/serveur-acces'
import { verifierPreuveConstatQr } from '@/lib/vitfixsignal/constat-dde/preuve'
import {
  DUREE_LIEN_CONSTAT_JOURS, LIENS_MAX_PAR_SIGNALEMENT, TAILLE_MAX_INSTANTANE, instantanePourLien, roleLienAutorise, tailleJsonEnBaseQr,
  type CreationLienQr,
} from '@/lib/vitfixsignal/constat-dde/liens'
import { journaliserRepliConstatDdeQr, journaliserRepliSignalEauQr, lireReglageConstatDdeQr } from '@/lib/vitfixsignal/constat-dde/serveur'

const CONTEXTE = '[VITFIX SIGNAL]'
export const TABLE_LIENS_CONSTAT_QR = 'signalements_qr_constat_liens'

/** Octets aléatoires du jeton d'un lien et de la clé de suivi (64 caractères hexadécimaux). */
const OCTETS_JETON_LIEN = 32
const JOUR_MS = 86_400_000
/**
 * expire_le est calculé ici, avant que la base ne pose cree_le (now() de la transaction, un instant plus tard) : une
 * minute de moins que 30 jours, pour que la contrainte expire_le <= cree_le + 30 jours tienne même avec un léger
 * décalage d'horloge entre le Worker et la base.
 */
const MARGE_EXPIRATION_MS = 60_000
/** Violation d'une contrainte CHECK. */
const CODE_CONTRAINTE_CHECK = '23514'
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
  | 'preuve_invalide' | 'lien_inactif' | 'role_refuse' | 'trop_de_liens' | 'syndic_injoignable' | 'trop_lourd' | 'serveur'

export type CreationLienResultatQr =
  | { ok: true; id: string; jeton: string | null; suivi: string }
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

/** Le cabinet de la copropriété propose-t-il le lien ? Copropriété désactivée ou sans cabinet : non. */
async function lienActifPourCopropriete(coproprieteId: string): Promise<CreationLienResultatQr | null> {
  const copro = await supabaseAdmin.from(TABLE_COPROPRIETES_QR).select('id, cabinet_id, actif').eq('id', coproprieteId).maybeSingle()
  if (copro.error) {
    if (!structureAbsenteQr(copro.error)) return panne('lecture de la copropriété', copro.error)
    journaliserRepliGestionQr('lien du constat', copro.error)
    return refus('lien_inactif')
  }
  const ligne = copro.data as { cabinet_id?: unknown; actif?: unknown } | null
  if (ligne?.actif !== true || typeof ligne.cabinet_id !== 'string') return refus('lien_inactif')

  const lecture = await lireReglageConstatDdeQr(ligne.cabinet_id)
  if (!lecture.ok) {
    if (!structureAbsenteQr(lecture.erreur)) return panne('lecture du réglage', lecture.erreur)
    journaliserRepliConstatDdeQr('lien du constat', lecture.erreur)
    return refus('lien_inactif')
  }
  if (!lecture.reglage?.active || !lecture.reglage.lien) return refus('lien_inactif')
  return null
}

/** Liens d'un signalement (annulés et expirés compris, jusqu'à leur purge). */
const compterLiens = (signalementId: string) =>
  supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).select('id', { count: 'exact', head: true }).eq('signalement_id', signalementId)

/** Insertion refusée par la base : taille → 413 ; structure absente → lien inactif (repli) ; toute autre → 500. */
function refusInsertion(erreur: ErreurBase): CreationLienResultatQr {
  if (erreur.code === CODE_CONTRAINTE_CHECK) {
    const contrainte = contrainteLienVioleeQr(erreur)
    if (CONTRAINTES_TAILLE_LIENS.includes(contrainte)) {
      logger.warn(`${CONTEXTE} lien du constat refusé par la base (taille)`, { code: erreur.code, contrainte })
      return refus('trop_lourd')
    }
    // Durée (expire_le) ou autre règle que le code contrôle déjà : un écart entre le code et la base, pas la saisie.
    logger.error(`${CONTEXTE} lien du constat refusé par la base (contrainte)`, { code: erreur.code, contrainte })
    return refus('serveur')
  }
  if (!structureAbsenteQr(erreur)) return panne('écriture du lien', erreur)
  journaliserRepliSignalEauQr('liens du constat', erreur)
  return refus('lien_inactif')
}

/**
 * Créations simultanées (plusieurs adresses IP) : chacune a pu lire le même compte avant d'insérer. Le compte relu
 * APRÈS l'insertion voit toutes les lignes validées avant lui ; au-delà de la limite, la ligne se retire elle-même (par
 * son identifiant). La ligne gardée validée en dernier a relu toutes les autres gardées : jamais plus de trois liens ne
 * restent. Des créations simultanées peuvent toutes être refusées : le résident recommence. Compte relu illisible : la
 * ligne est retirée aussi (500). Retrait impossible : code seul au journal, 500. Rend null quand la ligne reste.
 */
async function retirerSiLimiteDepassee(signalementId: string, id: string): Promise<CreationLienResultatQr | null> {
  const relu = await compterLiens(signalementId)
  const compteRelu = relu.error ? null : relu.count
  if (compteRelu === null) logger.error(`${CONTEXTE} lien du constat : compte des liens relu impossible`, { code: relu.error?.code ?? 'sans_compte' })
  else if (compteRelu <= LIENS_MAX_PAR_SIGNALEMENT) return null
  const retrait = await supabaseAdmin.from(TABLE_LIENS_CONSTAT_QR).delete().eq('id', id)
  if (retrait.error) return panne('retrait d’un lien au-delà de la limite', retrait.error)
  return refus(compteRelu === null ? 'serveur' : 'trop_de_liens')
}

/**
 * Crée le lien qui invite l'autre partie (`entree.partie`) à remplir et signer sa partie du constat. Dans cet ordre :
 * preuve (signature, expiration) ; rôle permis par l'origine de la fuite ; taille de l'instantané gardé (réponses du
 * résident sans celles de la partie invitée, ni signature ni photo), mesurée comme la base ; signalement existant de
 * la copropriété de la preuve ; constat et lien actifs au cabinet ; au plus trois liens par signalement, contrôlé
 * avant l'insertion puis relu après. Rend le jeton (voisin seulement) et la clé de suivi ; seules leurs empreintes sont
 * écrites. Ne lève pas sur une erreur de la base.
 */
export async function creerLienConstatQr(entree: CreationLienQr): Promise<CreationLienResultatQr> {
  const preuve = await verifierPreuveConstatQr(entree.preuve)
  if (!preuve) return refus('preuve_invalide')
  if (!roleLienAutorise(entree.role, entree.instantane)) return refus('role_refuse')
  const instantane = instantanePourLien(entree.instantane, entree.partie)
  if (tailleJsonEnBaseQr(instantane) > TAILLE_MAX_INSTANTANE) return refus('trop_lourd')

  const signalement = await supabaseAdmin.from(TABLE_SIGNALEMENTS_QR).select('id, copropriete_id').eq('id', preuve.signalementId).maybeSingle()
  if (signalement.error) return panne('lecture du signalement', signalement.error)
  if ((signalement.data as { copropriete_id?: unknown } | null)?.copropriete_id !== preuve.coproprieteId) return refus('preuve_invalide')

  const inactif = await lienActifPourCopropriete(preuve.coproprieteId)
  if (inactif) return inactif

  const compte = await compterLiens(preuve.signalementId)
  if (compte.error) {
    if (!structureAbsenteQr(compte.error)) return panne('compte des liens', compte.error)
    journaliserRepliSignalEauQr('liens du constat', compte.error)
    return refus('lien_inactif')
  }
  if (typeof compte.count !== 'number') return panne('compte des liens', { code: 'sans_compte' })
  if (compte.count >= LIENS_MAX_PAR_SIGNALEMENT) return refus('trop_de_liens')

  const jeton = randomHex(OCTETS_JETON_LIEN)
  const suivi = randomHex(OCTETS_JETON_LIEN)
  const [jetonEmpreinte, suiviEmpreinte] = await Promise.all([empreinteJetonQr(jeton), empreinteJetonQr(suivi)])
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
    expire_le: new Date(Date.now() + DUREE_LIEN_CONSTAT_JOURS * JOUR_MS - MARGE_EXPIRATION_MS).toISOString(),
  }).select('id').single()
  if (insertion.error) return refusInsertion(insertion.error)
  const id = (insertion.data as { id?: unknown } | null)?.id
  if (typeof id !== 'string') return panne('écriture du lien', { code: 'sans_identifiant' })

  const depasse = await retirerSiLimiteDepassee(preuve.signalementId, id)
  if (depasse) return depasse
  return { ok: true, id, jeton: entree.role === 'voisin' ? jeton : null, suivi }
}
