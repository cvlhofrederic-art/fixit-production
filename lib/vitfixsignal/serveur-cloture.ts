// ── Vitfix Signal, côté serveur : clôture d'un signalement (décision du 07/12/2026) ─────────────────────────
//
// Importé par les routes app/api/vitfixsignal/signalements/[id] (PATCH) et …/[id]/rattaches (GET) ; jamais par un
// composant client. Clé service (supabaseAdmin).
//
// Ce que fait une clôture (statut « terminee » ou « annulee ») :
//   1. écriture du statut CONDITIONNÉE par le statut lu (UPDATE … WHERE statut = <lu>) : elle ne réussit qu'une fois.
//      C'est elle, et elle seule, qui autorise l'e-mail : une demande rejouée ou concurrente ne trouve plus le statut
//      lu, n'écrit rien et n'envoie rien. L'envoi unique ne dépend donc d'aucune colonne nouvelle ;
//   2. signalements rattachés (signalement_lie_id) encore ouverts, de proche en proche : même statut, même règle
//      d'écriture, une ligne de journal chacun ; hors de la portée d'un gestionnaire : laissés tels quels ;
//   3. e-mail au déclarant de chaque signalement clôturé par CETTE demande, si elle le demande ; puis trace de l'envoi
//      sur la ligne (cloture_email_envoye_le ou cloture_email_erreur).
// Rien de l'étape 3 ne peut défaire les étapes 1 et 2 : prevenirDeclarantQr et enregistrerEtatEmailClotureQr ne lèvent
// jamais ; un refus du service, la limite d'envoi ou une panne donnent un e-mail « non envoyé », journalisé sans adresse.
//
// Migration 20261207 absente (colonnes cloture_* inconnues, 42703 / PGRST204) — choix : le statut change et L'E-MAIL
// PART, avec le commentaire ; ni le commentaire ni l'état de l'envoi ne sont enregistrés. Raisons : la finalité est
// d'informer le déclarant, et l'envoi unique repose sur l'écriture conditionnée du statut, pas sur ces colonnes ; le
// journal (signalement.statut) garde la demande (prevenirDeclarant, présence d'un commentaire, jamais son texte). Ce
// qui manque tant que la migration n'est pas appliquée : le texte du commentaire et le résultat de l'envoi, écrits
// seulement au journal du Worker en cas d'échec. Repli journalisé une fois par isolat (journaliserRepliClotureQr).
//
// Limite d'envoi : au plus 3 e-mails de clôture par signalement et par 24 heures (clôtures et réouvertures répétées).
// Le budget d'e-mails des dépôts (budget-emails.ts, signalements_qr_reserver_emails) n'est pas consommé : il protège
// d'un formulaire PUBLIC et sa fonction écrit le compteur de l'e-mail du dépôt ; une clôture est l'acte d'un
// gestionnaire connecté, bornée par les limites de la route et par RATTACHES_CLOTURE_MAX_QR.

import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { checkRateLimit } from '@/lib/rate-limit'
import { ERREUR_LIMITE_ENVOI_QR } from '@/lib/vitfixsignal/budget-emails'
import { RATTACHES_CLOTURE_MAX_QR, type BilanClotureQr, type StatutClotureQr } from '@/lib/vitfixsignal/cloture'
import { masquerEmailsQr, type PolitiqueCabinetQr } from '@/lib/vitfixsignal/email'
import { envoyerClotureQr } from '@/lib/vitfixsignal/email-cloture'
import {
  TABLE_COPROPRIETES_QR, TABLE_SIGNALEMENTS_QR, cabinetDeCoproprieteQr, colonneInconnue, journaliserQr, journaliserRepliClotureQr,
  journaliserRepliGestionQr, signalementDepuisLigne, structureAbsenteQr, type ErreurBase, type LectureQr, type LigneSignalementQr,
} from '@/lib/vitfixsignal/serveur'
import { politiqueCabinetDeCoproprieteQr } from '@/lib/vitfixsignal/serveur-information'
import { lireLogoEmailDeCoproprieteQr } from '@/lib/vitfixsignal/serveur-logo'
import { STATUTS_OUVERTS_QR, type LogoEmailCabinetQr } from '@/lib/vitfixsignal/types'

const CONTEXTE = '[VITFIX SIGNAL]'

/** Niveaux de rattachement suivis (A ← B ← C…) : une chaîne plus longue n'existe pas en pratique. */
export const PROFONDEUR_RATTACHES_MAX_QR = 5
/** E-mails de clôture par signalement et par fenêtre : clôtures et réouvertures répétées ne harcèlent personne. */
export const LIMITE_EMAILS_CLOTURE_PAR_SIGNALEMENT = 3
export const FENETRE_EMAILS_CLOTURE_MS = 24 * 60 * 60 * 1000
/** E-mails de clôture envoyés de front (envois unitaires : le logo est une pièce jointe en ligne). */
const ENVOIS_DE_FRONT = 5

/** Qui clôture : compte, profil, et pour un gestionnaire sa fiche et son cabinet (journal). */
export interface ActeurClotureQr {
  userId: string
  profil: 'super_admin' | 'gestionnaire'
  gestionnaireId: string | null
  cabinetId: string | null
}

export interface DemandeClotureQr {
  statut: StatutClotureQr
  prevenirDeclarant: boolean
  /** Commentaire nettoyé, ou null. */
  commentaire: string | null
}

// ── Lecture des rattachés ────────────────────────────────────────────────────

/**
 * Signalements rattachés à `principalId` et encore ouverts, de proche en proche (rattachés d'un rattaché ouvert), du
 * plus ancien au plus récent, RATTACHES_CLOTURE_MAX_QR au plus. Lecture par select('*') : seule signalement_lie_id
 * (migration du 06/11/2026) est nommée, dans le filtre ; absente, l'erreur est rendue (l'appelant se replie).
 */
export async function lireRattachesOuvertsQr(principalId: string): Promise<LectureQr<LigneSignalementQr[]>> {
  const trouves: LigneSignalementQr[] = []
  const vus = new Set<string>([principalId])
  let niveau: string[] = [principalId]
  for (let profondeur = 0; profondeur < PROFONDEUR_RATTACHES_MAX_QR && niveau.length > 0 && trouves.length < RATTACHES_CLOTURE_MAX_QR; profondeur++) {
    const { data, error } = await supabaseAdmin
      .from(TABLE_SIGNALEMENTS_QR)
      .select('*')
      .in('signalement_lie_id', niveau)
      .in('statut', [...STATUTS_OUVERTS_QR])
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(RATTACHES_CLOTURE_MAX_QR)
    if (error) return { ok: false, erreur: error as ErreurBase }
    const nouveaux = ((data ?? []) as unknown as LigneSignalementQr[]).filter((l) => typeof l.id === 'string' && !vus.has(l.id))
    for (const l of nouveaux) vus.add(l.id)
    trouves.push(...nouveaux)
    niveau = nouveaux.map((l) => l.id)
  }
  return { ok: true, valeur: trouves.slice(0, RATTACHES_CLOTURE_MAX_QR) }
}

/**
 * Rattachés ouverts qu'un profil peut clôturer (`peutChanger` : droit « changer le statut » sur la copropriété du
 * rattaché, toujours vrai pour le super admin). Colonne du lien absente : aucun rattaché, repli journalisé une fois.
 */
export async function rattachesAClotureQr(
  principalId: string, peutChanger: (coproprieteId: string) => boolean,
): Promise<LectureQr<LigneSignalementQr[]>> {
  const lus = await lireRattachesOuvertsQr(principalId)
  if (!lus.ok) {
    if (!structureAbsenteQr(lus.erreur)) return lus
    journaliserRepliClotureQr('signalements rattachés', lus.erreur)
    return { ok: true, valeur: [] }
  }
  return { ok: true, valeur: lus.valeur.filter((l) => peutChanger(l.copropriete_id)) }
}

// ── Écriture du statut de clôture ────────────────────────────────────────────

export interface EcritureClotureQr {
  id: string
  coproprieteId: string
  /** Statut lu : l'écriture n'a lieu que s'il est encore celui de la ligne. */
  statutLu: string
  statut: StatutClotureQr
  acteur: ActeurClotureQr
  /**
   * Vrai : le statut lu n'est pas déjà celui de la clôture, c'est une clôture (colonnes cloture_* remises à l'état de
   * celle-ci). Faux : demande rejouée sur un signalement déjà à ce statut — rien de la clôture d'origine n'est touché.
   */
  transition: boolean
  commentaire: string | null
}

export type ResultatEcritureClotureQr =
  | { ok: true; ligne: LigneSignalementQr | null; colonnesCloture: boolean }
  | { ok: false; erreur: ErreurBase }

const COLONNE_DU_MESSAGE = /'(\w+)' column|column (?:\w+\.)?"?(\w+)"? does not exist/

/** Colonne nommée par une erreur « colonne inconnue » (PGRST204 en écriture, 42703 en lecture), si le message la donne. */
function colonneNommeeQr(erreur: ErreurBase | null): string {
  const m = COLONNE_DU_MESSAGE.exec(erreur?.message ?? '')
  return m?.[1] ?? m?.[2] ?? ''
}

/**
 * Écrit le statut de clôture d'UN signalement, sous condition de sa copropriété et du statut lu ; rend la ligne écrite
 * (toutes ses colonnes), ou null si la condition n'est plus vraie (statut changé entre-temps : rien n'est écrit).
 * Colonnes absentes : écriture rejouée sans le groupe que l'erreur nomme — colonnes de clôture (migration du
 * 07/12/2026) ou trace du statut (11/11/2026) —, l'autre groupe restant écrit s'il existe ; `colonnesCloture` dit si
 * l'état de l'envoi pourra être enregistré.
 */
export async function ecrireClotureQr(e: EcritureClotureQr): Promise<ResultatEcritureClotureQr> {
  let trace: Record<string, unknown> | null = {
    statut_modifie_le: new Date().toISOString(), statut_modifie_par: e.acteur.userId, statut_modifie_profil: e.acteur.profil,
  }
  let cloture: Record<string, unknown> | null = e.transition
    ? { cloture_commentaire: e.commentaire, cloture_email_envoye_le: null, cloture_email_erreur: null }
    : null
  const ecrire = async () => {
    const r = await supabaseAdmin
      .from(TABLE_SIGNALEMENTS_QR)
      .update({ statut: e.statut, ...trace, ...cloture })
      .eq('id', e.id).eq('copropriete_id', e.coproprieteId).eq('statut', e.statutLu)
      .select('*').maybeSingle()
    return { ligne: (r.data as unknown as LigneSignalementQr | null) ?? null, erreur: (r.error as ErreurBase | null) ?? null }
  }
  let r = await ecrire()
  // Deux groupes de colonnes au plus peuvent manquer : deux replis au plus.
  for (let repli = 0; repli < 2 && colonneInconnue(r.erreur) && (trace || cloture); repli++) {
    const colonne = colonneNommeeQr(r.erreur)
    const retirerTrace = trace !== null && (colonne.startsWith('statut_modifie') || cloture === null)
    if (retirerTrace) {
      journaliserRepliGestionQr('trace du statut', r.erreur)
      trace = null
    } else {
      journaliserRepliClotureQr('colonnes de clôture', r.erreur)
      cloture = null
    }
    r = await ecrire()
  }
  if (r.erreur) return { ok: false, erreur: r.erreur }
  return { ok: true, ligne: r.ligne, colonnesCloture: cloture !== null }
}

// ── E-mail au déclarant ──────────────────────────────────────────────────────

/** Ce que l'e-mail reprend de la copropriété : son nom, la politique et le logo de son cabinet (comme l'accusé). */
interface ContexteEmailClotureQr {
  nom: string | null
  politique: PolitiqueCabinetQr | null
  logo: LogoEmailCabinetQr | null
}

/** Nom, politique et logo ; ne lève jamais (nom null si la copropriété n'a pas pu être lue : l'e-mail ne part pas). */
async function contexteEmailClotureQr(coproprieteId: string): Promise<ContexteEmailClotureQr> {
  try {
    const [copro, politique, logo] = await Promise.all([
      supabaseAdmin.from(TABLE_COPROPRIETES_QR).select('nom').eq('id', coproprieteId).maybeSingle(),
      politiqueCabinetDeCoproprieteQr(coproprieteId),
      lireLogoEmailDeCoproprieteQr(coproprieteId),
    ])
    if (copro.error) logger.warn(`${CONTEXTE} e-mail de clôture : copropriété non lue`, { code: copro.error.code, copropriete: coproprieteId })
    const nom = (copro.data as { nom?: unknown } | null)?.nom
    return { nom: typeof nom === 'string' && nom.trim() ? nom : null, politique, logo }
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} e-mail de clôture : copropriété non lue (exception)`, { exception: e instanceof Error ? e.name : 'inconnue', copropriete: coproprieteId })
    return { nom: null, politique: null, logo: null }
  }
}

export type EtatEmailClotureQr = { envoye: true } | { envoye: false; erreur: string }

/**
 * E-mail de clôture au déclarant d'un signalement qui VIENT d'être clôturé par cette demande. Ne lève jamais : limite
 * par signalement, adresse absente, copropriété illisible, refus du service ou exception → { envoye: false, erreur },
 * l'erreur sans adresse (masquée), 500 caractères au plus ; rien d'autre que l'identifiant du signalement au journal.
 */
export async function prevenirDeclarantQr(
  ligne: LigneSignalementQr, demande: DemandeClotureQr, contexte: ContexteEmailClotureQr,
): Promise<EtatEmailClotureQr> {
  try {
    if (!(await checkRateLimit(`qr_cloture_email_${ligne.id}`, LIMITE_EMAILS_CLOTURE_PAR_SIGNALEMENT, FENETRE_EMAILS_CLOTURE_MS))) {
      logger.warn(`${CONTEXTE} e-mail de clôture non envoyé : limite par signalement atteinte`, { signalement: ligne.id })
      return { envoye: false, erreur: ERREUR_LIMITE_ENVOI_QR }
    }
    if (contexte.nom === null) return { envoye: false, erreur: 'copropriété non lue' }
    const signalement = signalementDepuisLigne(ligne, contexte.nom)
    if (!signalement.email.trim()) {
      logger.warn(`${CONTEXTE} e-mail de clôture non envoyé : adresse du déclarant absente`, { signalement: ligne.id })
      return { envoye: false, erreur: 'adresse du déclarant absente' }
    }
    const envoi = await envoyerClotureQr({
      signalement, copropriete: { nom: contexte.nom }, statut: demande.statut, commentaire: demande.commentaire,
      politique: contexte.politique, logo: contexte.logo,
    })
    if (envoi.success) return { envoye: true }
    const erreur = masquerEmailsQr(envoi.error || 'envoi impossible').slice(0, 500)
    logger.error(`${CONTEXTE} e-mail de clôture non envoyé`, { erreur, signalement: ligne.id })
    return { envoye: false, erreur }
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} e-mail de clôture`, { message: masquerEmailsQr(e instanceof Error ? e.message : String(e)), signalement: ligne.id })
    return { envoye: false, erreur: 'erreur interne lors de l’envoi' }
  }
}

/** Trace de l'envoi sur la ligne. Ne lève jamais : colonnes absentes → repli journalisé ; autre erreur → code seul. */
export async function enregistrerEtatEmailClotureQr(id: string, etat: EtatEmailClotureQr): Promise<void> {
  const valeurs = etat.envoye
    ? { cloture_email_envoye_le: new Date().toISOString(), cloture_email_erreur: null }
    : { cloture_email_envoye_le: null, cloture_email_erreur: etat.erreur }
  try {
    const { error } = await supabaseAdmin.from(TABLE_SIGNALEMENTS_QR).update(valeurs).eq('id', id)
    if (!error) return
    if (colonneInconnue(error)) journaliserRepliClotureQr('état de l’e-mail de clôture', error)
    else logger.warn(`${CONTEXTE} état de l’e-mail de clôture non enregistré`, { code: error.code, signalement: id })
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} état de l’e-mail de clôture non enregistré (exception)`, { exception: e instanceof Error ? e.name : 'inconnue', signalement: id })
  }
}

// ── Suite d'une clôture : rattachés, e-mails ─────────────────────────────────

/** Un signalement clôturé par cette demande : sa ligne écrite, et si ses colonnes de clôture existent. */
interface ClotureFaiteQr {
  ligne: LigneSignalementQr
  colonnesCloture: boolean
}

/** Détails du journal d'une clôture : énumérations, booléens et identifiants ; jamais le texte du commentaire. */
export function detailsJournalClotureQr(de: string, demande: DemandeClotureQr, clotureAvec?: string): Record<string, unknown> {
  return {
    de, vers: demande.statut, prevenirDeclarant: demande.prevenirDeclarant, commentaire: demande.commentaire !== null,
    ...(clotureAvec ? { clotureAvec } : {}),
  }
}

/** Clôt les rattachés ouverts dans la portée ; chaque écriture réussie a sa ligne de journal. Ne lève jamais. */
async function cloturerRattachesQr(
  principalId: string, demande: DemandeClotureQr, acteur: ActeurClotureQr, peutChanger: (coproprieteId: string) => boolean,
): Promise<ClotureFaiteQr[]> {
  const faites: ClotureFaiteQr[] = []
  try {
    const rattaches = await rattachesAClotureQr(principalId, peutChanger)
    if (!rattaches.ok) {
      logger.error(`${CONTEXTE} clôture : signalements rattachés non lus`, { code: rattaches.erreur.code, signalement: principalId })
      return faites
    }
    const cabinets = new Map<string, string | null>()
    for (const rattache of rattaches.valeur) {
      const de = typeof rattache.statut === 'string' ? rattache.statut : 'en_attente'
      const ecrit = await ecrireClotureQr({
        id: rattache.id, coproprieteId: rattache.copropriete_id, statutLu: de, statut: demande.statut, acteur, transition: true,
        commentaire: demande.commentaire,
      })
      if (!ecrit.ok) {
        logger.error(`${CONTEXTE} clôture : signalement rattaché non clôturé`, { code: ecrit.erreur.code, signalement: rattache.id })
        continue
      }
      // Statut changé entre la lecture et l'écriture (un collègue l'a traité) : ni clôture, ni journal, ni e-mail.
      if (!ecrit.ligne) continue
      if (acteur.profil !== 'gestionnaire' && !cabinets.has(rattache.copropriete_id)) {
        cabinets.set(rattache.copropriete_id, await cabinetDeCoproprieteQr(rattache.copropriete_id))
      }
      await journaliserQr({
        action: 'signalement.statut',
        cabinetId: acteur.profil === 'gestionnaire' ? acteur.cabinetId : cabinets.get(rattache.copropriete_id) ?? null,
        acteurId: acteur.userId, profil: acteur.profil, acteurGestionnaireId: acteur.gestionnaireId,
        coproprieteId: rattache.copropriete_id, signalementId: rattache.id, details: detailsJournalClotureQr(de, demande, principalId),
      })
      faites.push({ ligne: ecrit.ligne, colonnesCloture: ecrit.colonnesCloture })
    }
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} clôture des signalements rattachés`, { message: e instanceof Error ? e.name : 'inconnue', signalement: principalId })
  }
  return faites
}

/** Envoie les e-mails de clôture, ENVOIS_DE_FRONT à la fois, et enregistre l'état de chacun ; rend les ids prévenus. */
async function prevenirDeclarantsQr(clotures: readonly ClotureFaiteQr[], demande: DemandeClotureQr): Promise<Set<string>> {
  const prevenus = new Set<string>()
  const contextes = new Map<string, Promise<ContexteEmailClotureQr>>()
  const contexteDe = (coproprieteId: string): Promise<ContexteEmailClotureQr> => {
    let contexte = contextes.get(coproprieteId)
    if (!contexte) {
      contexte = contexteEmailClotureQr(coproprieteId)
      contextes.set(coproprieteId, contexte)
    }
    return contexte
  }
  for (let debut = 0; debut < clotures.length; debut += ENVOIS_DE_FRONT) {
    await Promise.all(clotures.slice(debut, debut + ENVOIS_DE_FRONT).map(async ({ ligne, colonnesCloture }) => {
      const etat = await prevenirDeclarantQr(ligne, demande, await contexteDe(ligne.copropriete_id))
      if (etat.envoye) prevenus.add(ligne.id)
      if (colonnesCloture) await enregistrerEtatEmailClotureQr(ligne.id, etat)
    }))
  }
  return prevenus
}

/**
 * Suite de l'écriture du statut du signalement principal (déjà faite et journalisée par la route) : clôture des
 * rattachés ouverts, puis e-mails. `principal` : sa ligne écrite si CETTE demande l'a clôturé (transition), null si
 * elle a été rejouée sur un signalement déjà à ce statut — son déclarant n'est alors pas prévenu de nouveau ; les
 * rattachés restés ouverts sont clôturés (et leurs déclarants prévenus) : chacun ne peut l'être qu'une fois.
 * Ne lève jamais ; rend des nombres et un booléen.
 */
export async function suiteClotureQr(p: {
  principalId: string
  principal: ClotureFaiteQr | null
  demande: DemandeClotureQr
  acteur: ActeurClotureQr
  peutChanger: (coproprieteId: string) => boolean
}): Promise<BilanClotureQr> {
  const rattaches = await cloturerRattachesQr(p.principalId, p.demande, p.acteur, p.peutChanger)
  const bilan: BilanClotureQr = { declarantPrevenu: false, rattaches: rattaches.length, rattachesPrevenus: 0 }
  if (!p.demande.prevenirDeclarant) return bilan
  try {
    const prevenus = await prevenirDeclarantsQr([...(p.principal ? [p.principal] : []), ...rattaches], p.demande)
    bilan.declarantPrevenu = p.principal !== null && prevenus.has(p.principal.ligne.id)
    bilan.rattachesPrevenus = rattaches.filter((r) => prevenus.has(r.ligne.id)).length
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} e-mails de clôture`, { message: e instanceof Error ? e.name : 'inconnue', signalement: p.principalId })
  }
  return bilan
}
