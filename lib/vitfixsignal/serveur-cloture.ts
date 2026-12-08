// ── Vitfix Signal, côté serveur : clôture d'un signalement (décision du 07/12/2026) ─────────────────────────
//
// Importé par les routes app/api/vitfixsignal/signalements/[id] (PATCH) et …/[id]/rattaches (GET), et, pour la purge,
// par app/api/cron/vitfixsignal-purge-cloture (chaque jour) et le filet app/api/cron/vitfixsignal-diffusion-reprise ;
// jamais par un composant client. Clé service (supabaseAdmin).
//
// Ce que fait une clôture (statut « terminee » ou « annulee ») :
//   1. écriture du statut CONDITIONNÉE par le statut lu (UPDATE … WHERE statut = <lu>) : elle ne réussit qu'une fois.
//      C'est elle, et elle seule, qui autorise la suite : une demande rejouée ou concurrente ne trouve plus le statut
//      lu, n'écrit rien, ne descend à aucun rattaché et n'envoie rien (la route ne vient pas ici). L'envoi unique ne
//      dépend donc d'aucune colonne nouvelle ;
//   2. « terminee » seulement (décision du 07/12/2026) : signalements rattachés (signalement_lie_id) encore ouverts, de
//      proche en proche — même statut, même règle d'écriture, une ligne de journal chacun. La portée du profil est
//      appliquée À CHAQUE NIVEAU : un rattaché hors portée n'est ni clôturé ni traversé (ce qui lui est rattaché reste
//      ouvert). « annulee » n'emporte aucun rattaché ;
//   3. e-mail aux déclarants des signalements clôturés par CETTE demande, si elle le demande : UN message par adresse
//      (adresses identiques à la casse et aux espaces près ; une variante « + » ou à points est une AUTRE adresse, à
//      laquelle on écrit telle quelle : ce n'est pas un alias partout), qui porte le numéro du signalement demandé
//      s'il est de cette adresse, sinon du plus ancien, et cite les autres ; puis trace de l'envoi sur chaque ligne
//      (cloture_email_envoye_le et le commentaire adressé, ou cloture_email_erreur), écrite seulement si la ligne
//      porte encore la date de CETTE clôture.
// Rien de l'étape 3 ne peut défaire les étapes 1 et 2 : elle ne lève jamais ; un refus du service, une limite d'envoi
// ou une panne donnent un e-mail « non envoyé », journalisé sans adresse.
//
// Le commentaire n'est enregistré (cloture_commentaire) que si l'e-mail qui le portait est parti : l'écriture du statut
// le laisse à NULL, la trace de l'envoi le pose ; e-mail non parti → il reste NULL (la ligne dit toujours ce qui a été
// adressé au déclarant, rien de plus).
//
// Limites d'envoi, consommées juste avant l'envoi (une adresse absente ou une copropriété illisible n'en consomment
// aucune), la boîte d'abord : 10 e-mails de clôture par BOÎTE canonique et par heure (celle de l'accusé de réception,
// variantes « + » comprises : sans elle, des signalements déposés au nom d'un tiers puis clôturés feraient écrire à
// sa boîte sans borne ; 10 et non 3, car un gardien ou un membre du conseil syndical dont plusieurs signalements sont
// clos un par un doit tous les recevoir, le regroupement par clôture suffisant contre l'abus) ; puis 3 par signalement
// et par 24 heures (clôtures et réouvertures répétées). Un refus par boîte ne consomme donc rien des signalements.
// Le budget d'e-mails des dépôts (budget-emails.ts) n'est pas consommé : il protège un formulaire PUBLIC et sa
// fonction écrit le compteur de l'e-mail du dépôt.
// Débit du service d'envoi : deux envois de front au plus, et UNE reprise après une courte pause quand il répond
// « limite de débit » (429, rate_limit_exceeded).
//
// Migration 20261207 absente (colonnes cloture_* inconnues, 42703 / PGRST204) — choix : le statut change et L'E-MAIL
// PART, avec le commentaire ; ni le commentaire ni l'état de l'envoi ne sont enregistrés. Raisons : la finalité est
// d'informer le déclarant, et l'envoi unique repose sur l'écriture conditionnée du statut, pas sur ces colonnes ; le
// journal (signalement.statut) garde la demande (prevenirDeclarant, présence d'un commentaire, jamais son texte).
// Repli journalisé une fois par isolat (journaliserRepliClotureQr), et retenu dix minutes (migrationClotureAbsenteQr) :
// pendant ce temps les colonnes de clôture ne sont plus essayées (une écriture au lieu de deux). La migration
// appliquée entre-temps est vue au plus dix minutes plus tard.
//
// Conservation (décision du 07/12/2026) : cloture_commentaire et cloture_email_erreur sont effacés 12 mois après la
// clôture (cloture_le) par la fonction SQL signalements_qr_cloture_purger ; le signalement lui-même reste. Elle est
// lancée CHAQUE JOUR par le calendrier (crons.yml → app/api/cron/vitfixsignal-purge-cloture), et en filet, au plus
// une fois par 24 heures, après une clôture (hors de la réponse) et par la reprise de la diffusion. Le jeton du jour
// (qr_purge_cloture) n'est consommé qu'APRÈS une purge réussie : une panne ne la reporte pas au lendemain.

import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import type { EmailResult } from '@/lib/email'
import { checkRateLimit, rateLimitDisponible } from '@/lib/rate-limit'
import {
  ERREURS_EMAIL_CLOTURE_QR, RATTACHES_CLOTURE_MAX_QR, bornerErreurEmailClotureQr, clotureEmporteRattachesQr, type BilanClotureQr,
  type StatutClotureQr,
} from '@/lib/vitfixsignal/cloture'
import { cleLimiteBoiteQr, masquerEmailsQr, type PolitiqueCabinetQr } from '@/lib/vitfixsignal/email'
import { envoyerClotureQr, type ParametresClotureQr } from '@/lib/vitfixsignal/email-cloture'
import {
  TABLE_COPROPRIETES_QR, TABLE_SIGNALEMENTS_QR, cabinetDeCoproprieteQr, colonneInconnue, journaliserQr, journaliserRepliClotureQr,
  journaliserRepliGestionQr, migrationClotureAbsenteQr, retenirMigrationClotureAbsenteQr, signalementDepuisLigne, structureAbsenteQr,
  type ErreurBase, type LectureQr, type LigneSignalementQr,
} from '@/lib/vitfixsignal/serveur'
import { politiqueCabinetDeCoproprieteQr } from '@/lib/vitfixsignal/serveur-information'
import { lireLogoEmailDeCoproprieteQr } from '@/lib/vitfixsignal/serveur-logo'
import { STATUTS_OUVERTS_QR, type LogoEmailCabinetQr } from '@/lib/vitfixsignal/types'

const CONTEXTE = '[VITFIX SIGNAL]'
const UNE_HEURE_MS = 60 * 60 * 1000

/** Niveaux de rattachement suivis (A ← B ← C…) : une chaîne plus longue n'existe pas en pratique. */
export const PROFONDEUR_RATTACHES_MAX_QR = 5
/** Lignes lues par niveau, AVANT le filtre de la portée (le plafond RATTACHES_CLOTURE_MAX_QR s'applique après lui). */
const LECTURE_RATTACHES_PAR_NIVEAU = 4 * RATTACHES_CLOTURE_MAX_QR
/** E-mails de clôture par signalement et par fenêtre : clôtures et réouvertures répétées ne harcèlent personne. */
export const LIMITE_EMAILS_CLOTURE_PAR_SIGNALEMENT = 3
export const FENETRE_EMAILS_CLOTURE_MS = 24 * UNE_HEURE_MS
/** E-mails de clôture par boîte canonique et par fenêtre (décision du 07/12/2026 : 10 par heure). */
export const LIMITE_EMAILS_CLOTURE_PAR_BOITE = 10
export const FENETRE_EMAILS_CLOTURE_BOITE_MS = UNE_HEURE_MS
/** E-mails de clôture envoyés de front (envois unitaires : le logo est une pièce jointe en ligne). */
const ENVOIS_DE_FRONT = 2
/** Pause avant l'unique reprise d'un envoi refusé pour limite de débit (les limites du service se comptent par seconde). */
export const PAUSE_APRES_LIMITE_DEBIT_MS = 1100
/** Purge des clôtures : jeton du jour, consommé après une purge réussie. */
const CLE_PURGE_CLOTURES = 'qr_purge_cloture'
const UN_JOUR_MS = 24 * UNE_HEURE_MS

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
 * Signalements rattachés à `principalId`, encore ouverts, que le profil peut clôturer (`peutChanger` : droit « changer
 * le statut » sur la copropriété du rattaché, toujours vrai pour le super admin), de proche en proche, du plus ancien
 * au plus récent, RATTACHES_CLOTURE_MAX_QR au plus. La portée est appliquée à chaque niveau et l'on ne descend que
 * depuis un rattaché DANS la portée : ce qui est rattaché à un signalement hors portée reste hors d'atteinte. Un
 * signalement n'est lu qu'une fois (un cycle de rattachements s'arrête de lui-même). Lecture par select('*') : seule
 * signalement_lie_id (migration du 06/11/2026) est nommée, dans le filtre ; absente : aucun rattaché, repli journalisé.
 */
export async function rattachesAClotureQr(
  principalId: string, peutChanger: (coproprieteId: string) => boolean,
): Promise<LectureQr<LigneSignalementQr[]>> {
  const retenus: LigneSignalementQr[] = []
  const vus = new Set<string>([principalId])
  let niveau: string[] = [principalId]
  for (let profondeur = 0; profondeur < PROFONDEUR_RATTACHES_MAX_QR && niveau.length > 0 && retenus.length < RATTACHES_CLOTURE_MAX_QR; profondeur++) {
    const { data, error } = await supabaseAdmin
      .from(TABLE_SIGNALEMENTS_QR)
      .select('*')
      .in('signalement_lie_id', niveau)
      .in('statut', [...STATUTS_OUVERTS_QR])
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(LECTURE_RATTACHES_PAR_NIVEAU)
    if (error) {
      if (!structureAbsenteQr(error as ErreurBase)) return { ok: false, erreur: error as ErreurBase }
      journaliserRepliClotureQr('signalements rattachés', error as ErreurBase)
      return { ok: true, valeur: [] }
    }
    const nouveaux = ((data ?? []) as unknown as LigneSignalementQr[]).filter((l) => typeof l.id === 'string' && !vus.has(l.id))
    for (const l of nouveaux) vus.add(l.id)
    const dansLaPortee = nouveaux.filter((l) => peutChanger(l.copropriete_id))
    retenus.push(...dansLaPortee)
    niveau = dansLaPortee.map((l) => l.id)
  }
  return { ok: true, valeur: retenus.slice(0, RATTACHES_CLOTURE_MAX_QR) }
}

// ── Écriture du statut de clôture ────────────────────────────────────────────

export interface EcritureClotureQr {
  id: string
  coproprieteId: string
  /** Statut attendu : l'écriture n'a lieu que s'il est encore celui de la ligne (et il n'est pas celui de la clôture). */
  statutLu: string
  statut: StatutClotureQr
  acteur: ActeurClotureQr
}

export type ResultatEcritureClotureQr =
  | { ok: true; ligne: LigneSignalementQr | null; colonnesCloture: boolean }
  | { ok: false; erreur: ErreurBase }

// PostgREST (cache de schéma) : « Could not find the 'x' column of 'y' in the schema cache ». PostgreSQL, en lecture :
// « column y.x does not exist » ; sur un UPDATE (cache de PostgREST pas encore rechargé) : « column "x" of relation
// "y" does not exist ».
const COLONNE_POSTGREST = /'(\w+)' column/
const COLONNE_POSTGRESQL = /column (?:\w+\.)?"?(\w+)"? does not exist/
const RELATION_NOMMEE = / of relation "?\w+"?(?= does not exist)/

/** Colonne nommée par une erreur « colonne inconnue » (PGRST204 ou 42703), si le message la donne. */
export function colonneNommeeQr(erreur: Pick<ErreurBase, 'message'> | null): string {
  const message = erreur?.message ?? ''
  const postgrest = COLONNE_POSTGREST.exec(message)
  if (postgrest) return postgrest[1]
  return COLONNE_POSTGRESQL.exec(message.replace(RELATION_NOMMEE, ''))?.[1] ?? ''
}

/**
 * Clôt UN signalement : écrit le statut, sa trace et la date de la clôture, sous condition de sa copropriété et du
 * statut lu ; rend la ligne écrite (toutes ses colonnes), ou null si la condition n'est plus vraie (statut changé
 * entre-temps : rien n'est écrit). Les colonnes de l'envoi sont remises à NULL : elles décriront CETTE clôture, et le
 * commentaire n'y entre qu'une fois l'e-mail parti (enregistrerEtatEmailClotureQr).
 * Colonnes absentes : écriture rejouée sans le groupe que l'erreur nomme — colonnes de clôture (migration du
 * 07/12/2026) ou trace du statut (11/11/2026) —, l'autre groupe restant écrit s'il existe ; `colonnesCloture` dit si
 * l'état de l'envoi pourra être enregistré. Migration du 07/12/2026 retenue absente (dix minutes par isolat) : les
 * colonnes de clôture ne sont pas essayées.
 */
export async function ecrireClotureQr(e: EcritureClotureQr): Promise<ResultatEcritureClotureQr> {
  const maintenant = new Date().toISOString()
  let trace: Record<string, unknown> | null = {
    statut_modifie_le: maintenant, statut_modifie_par: e.acteur.userId, statut_modifie_profil: e.acteur.profil,
  }
  let cloture: Record<string, unknown> | null = migrationClotureAbsenteQr()
    ? null
    : { cloture_le: maintenant, cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: null }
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
      retenirMigrationClotureAbsenteQr()
      journaliserRepliClotureQr('colonnes de clôture', r.erreur)
      cloture = null
    }
    r = await ecrire()
  }
  if (r.erreur) return { ok: false, erreur: r.erreur }
  return { ok: true, ligne: r.ligne, colonnesCloture: cloture !== null }
}

// ── E-mail aux déclarants ────────────────────────────────────────────────────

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

/** Un signalement clôturé par cette demande : sa ligne écrite, et si ses colonnes de clôture existent. */
interface ClotureFaiteQr {
  ligne: LigneSignalementQr
  colonnesCloture: boolean
}

const adresseDeLaLigne = (ligne: LigneSignalementQr): string => (typeof ligne.email === 'string' ? ligne.email.trim() : '')

/** Clé du limiteur par boîte : empreinte SHA-256 de la boîte canonique (l'adresse n'est jamais écrite en clair). */
export const cleLimiteClotureBoiteQr = (email: string): Promise<string> => cleLimiteBoiteQr('qr_cloture_boite_', email)

/** Le signalement demandé d'abord, puis du plus ancien au plus récent : le premier donne son numéro à l'objet. */
function ordonnerClotures(clotures: readonly ClotureFaiteQr[], principalId: string): ClotureFaiteQr[] {
  const rang = (c: ClotureFaiteQr): number => (c.ligne.id === principalId ? 0 : 1)
  const cle = (c: ClotureFaiteQr): string => `${c.ligne.created_at ?? ''} ${c.ligne.id}`
  return [...clotures].sort((a, b) => rang(a) - rang(b) || cle(a).localeCompare(cle(b)))
}

/** Envoi, repris UNE fois après une courte pause quand le service répond « limite de débit » (429, rate_limit_exceeded). */
async function envoyerAvecRepriseQr(p: ParametresClotureQr): Promise<EmailResult> {
  const premier = await envoyerClotureQr(p)
  if (premier.success || !premier.limite) return premier
  await new Promise<void>((resoudre) => { setTimeout(resoudre, PAUSE_APRES_LIMITE_DEBIT_MS) })
  return envoyerClotureQr(p)
}

/** Ceux des signalements qui n'ont pas atteint leur limite (3 par 24 heures) ; les autres sortent du message. */
async function sousLeurLimiteQr(membres: readonly ClotureFaiteQr[], echec: (ids: readonly string[], erreur: string) => void): Promise<ClotureFaiteQr[]> {
  const retenus: ClotureFaiteQr[] = []
  for (const membre of membres) {
    if (await checkRateLimit(`qr_cloture_email_${membre.ligne.id}`, LIMITE_EMAILS_CLOTURE_PAR_SIGNALEMENT, FENETRE_EMAILS_CLOTURE_MS)) {
      retenus.push(membre)
      continue
    }
    logger.warn(`${CONTEXTE} e-mail de clôture non envoyé : limite par signalement atteinte`, { signalement: membre.ligne.id })
    echec([membre.ligne.id], ERREURS_EMAIL_CLOTURE_QR.limite)
  }
  return retenus
}

/**
 * UN e-mail de clôture pour une adresse : `membres` sont les signalements de cette adresse clôturés par la demande.
 * Rend l'état de l'envoi de chacun. Ne lève jamais. Ordre des contrôles : copropriété lisible ; limite par BOÎTE
 * canonique (refusée : rien d'autre n'est consommé) ; limite par signalement (un signalement qui l'a atteinte sort du
 * message) ; envoi. Le jeton de la boîte part donc dès qu'un envoi est envisagé, même si tous les signalements sont
 * ensuite écartés par leur propre limite ; celui d'un signalement, seulement pour un envoi réellement tenté.
 */
async function prevenirBoiteQr(
  membres: readonly ClotureFaiteQr[], principalId: string, demande: DemandeClotureQr,
  contexteDe: (coproprieteId: string) => Promise<ContexteEmailClotureQr>,
): Promise<Map<string, EtatEmailClotureQr>> {
  const etats = new Map<string, EtatEmailClotureQr>()
  const echec = (ids: readonly string[], erreur: string) => { for (const id of ids) etats.set(id, { envoye: false, erreur }) }
  try {
    const lisibles: ClotureFaiteQr[] = []
    for (const membre of ordonnerClotures(membres, principalId)) {
      if ((await contexteDe(membre.ligne.copropriete_id)).nom === null) echec([membre.ligne.id], ERREURS_EMAIL_CLOTURE_QR.copropriete)
      else lisibles.push(membre)
    }
    const premier = lisibles[0]
    if (!premier) return etats
    if (!(await checkRateLimit(await cleLimiteClotureBoiteQr(adresseDeLaLigne(premier.ligne)), LIMITE_EMAILS_CLOTURE_PAR_BOITE, FENETRE_EMAILS_CLOTURE_BOITE_MS))) {
      logger.warn(`${CONTEXTE} e-mail de clôture non envoyé : limite par boîte atteinte`, { signalement: premier.ligne.id })
      echec(lisibles.map((c) => c.ligne.id), ERREURS_EMAIL_CLOTURE_QR.limite)
      return etats
    }
    const retenus = await sousLeurLimiteQr(lisibles, echec)
    const tete = retenus[0]
    if (!tete) return etats
    const ids = retenus.map((c) => c.ligne.id)
    const contexte = await contexteDe(tete.ligne.copropriete_id)
    const nom = contexte.nom ?? ''
    const envoi = await envoyerAvecRepriseQr({
      signalement: signalementDepuisLigne(tete.ligne, nom), copropriete: { nom }, statut: demande.statut,
      autresSignalementsIds: ids.slice(1), commentaire: demande.commentaire, politique: contexte.politique, logo: contexte.logo,
    })
    if (envoi.success) {
      for (const id of ids) etats.set(id, { envoye: true })
      return etats
    }
    const erreur = bornerErreurEmailClotureQr(masquerEmailsQr(envoi.error || 'envoi impossible'))
    logger.error(`${CONTEXTE} e-mail de clôture non envoyé`, { erreur, signalement: tete.ligne.id })
    echec(ids, erreur)
  } catch (e: unknown) {
    const premier = membres[0]?.ligne.id
    logger.error(`${CONTEXTE} e-mail de clôture`, { message: masquerEmailsQr(e instanceof Error ? e.message : String(e)), signalement: premier })
    // Tout signalement sans état connu : l'envoi n'a pas abouti.
    echec(membres.map((c) => c.ligne.id).filter((id) => !etats.has(id)), ERREURS_EMAIL_CLOTURE_QR.interne)
  }
  return etats
}

/**
 * Trace de l'envoi sur la ligne : e-mail parti → sa date et le commentaire qu'il portait ; non parti → la raison, et
 * le commentaire reste NULL (il n'a été adressé à personne). Écriture conditionnée par la date de CETTE clôture
 * (cloture_le, telle que l'écriture du statut l'a rendue) : un signalement rouvert puis clôturé de nouveau entre-temps
 * garde l'état de sa dernière clôture. Ne lève jamais : colonnes absentes → repli journalisé ; autre erreur → code seul.
 */
export async function enregistrerEtatEmailClotureQr(
  ligne: Pick<LigneSignalementQr, 'id' | 'cloture_le'>, etat: EtatEmailClotureQr, commentaire: string | null,
): Promise<void> {
  const valeurs = etat.envoye
    ? { cloture_commentaire: commentaire, cloture_email_envoye_le: new Date().toISOString(), cloture_email_erreur: null }
    : { cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: bornerErreurEmailClotureQr(etat.erreur) }
  try {
    if (typeof ligne.cloture_le !== 'string' || !ligne.cloture_le) {
      logger.warn(`${CONTEXTE} état de l’e-mail de clôture non enregistré : date de la clôture absente`, { signalement: ligne.id })
      return
    }
    const { error } = await supabaseAdmin.from(TABLE_SIGNALEMENTS_QR).update(valeurs).eq('id', ligne.id).eq('cloture_le', ligne.cloture_le)
    if (!error) return
    if (colonneInconnue(error)) {
      retenirMigrationClotureAbsenteQr()
      journaliserRepliClotureQr('état de l’e-mail de clôture', error)
    } else logger.warn(`${CONTEXTE} état de l’e-mail de clôture non enregistré`, { code: error.code, signalement: ligne.id })
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} état de l’e-mail de clôture non enregistré (exception)`, { exception: e instanceof Error ? e.name : 'inconnue', signalement: ligne.id })
  }
}

/** Adresse telle qu'on la compare pour regrouper : minuscules, sans espaces. Rien d'autre (ni « + », ni points). */
const adresseComparee = (adresse: string): string => adresse.replace(/\s+/g, '').toLowerCase()

/**
 * Prévient les déclarants des signalements clôturés par la demande : un e-mail par adresse (les signalements sans
 * adresse n'en reçoivent aucun), ENVOIS_DE_FRONT adresses à la fois ; enregistre l'état de chacun. Rend les
 * identifiants des signalements dont le déclarant a été prévenu.
 */
async function prevenirDeclarantsQr(clotures: readonly ClotureFaiteQr[], principalId: string, demande: DemandeClotureQr): Promise<Set<string>> {
  const etats = new Map<string, EtatEmailClotureQr>()
  const adresses = new Map<string, ClotureFaiteQr[]>()
  for (const cloture of clotures) {
    const adresse = adresseDeLaLigne(cloture.ligne)
    if (!adresse) {
      logger.warn(`${CONTEXTE} e-mail de clôture non envoyé : adresse du déclarant absente`, { signalement: cloture.ligne.id })
      etats.set(cloture.ligne.id, { envoye: false, erreur: ERREURS_EMAIL_CLOTURE_QR.adresse })
      continue
    }
    const cle = adresseComparee(adresse)
    adresses.set(cle, [...(adresses.get(cle) ?? []), cloture])
  }
  const contextes = new Map<string, Promise<ContexteEmailClotureQr>>()
  const contexteDe = (coproprieteId: string): Promise<ContexteEmailClotureQr> => {
    let contexte = contextes.get(coproprieteId)
    if (!contexte) {
      contexte = contexteEmailClotureQr(coproprieteId)
      contextes.set(coproprieteId, contexte)
    }
    return contexte
  }
  const groupes = [...adresses.values()]
  for (let debut = 0; debut < groupes.length; debut += ENVOIS_DE_FRONT) {
    const lot = await Promise.all(groupes.slice(debut, debut + ENVOIS_DE_FRONT).map((membres) => prevenirBoiteQr(membres, principalId, demande, contexteDe)))
    for (const resultat of lot) for (const [id, etat] of resultat) etats.set(id, etat)
  }
  await Promise.all(clotures.filter((c) => c.colonnesCloture).map(async (c) => {
    const etat = etats.get(c.ligne.id) ?? { envoye: false as const, erreur: ERREURS_EMAIL_CLOTURE_QR.interne }
    await enregistrerEtatEmailClotureQr(c.ligne, etat, demande.commentaire)
  }))
  return new Set([...etats].filter(([, etat]) => etat.envoye).map(([id]) => id))
}

// ── Suite d'une clôture : rattachés, e-mails ─────────────────────────────────

/** Détails du journal d'une clôture : énumérations, booléens et identifiants ; jamais le texte du commentaire. */
export function detailsJournalClotureQr(de: string, demande: DemandeClotureQr, clotureAvec?: string): Record<string, unknown> {
  return {
    de, vers: demande.statut, prevenirDeclarant: demande.prevenirDeclarant, commentaire: demande.commentaire !== null,
    ...(clotureAvec ? { clotureAvec } : {}),
  }
}

/** Clôt UN rattaché et journalise ; null si l'écriture a échoué ou si son statut a changé entre-temps. */
async function cloturerUnRattacheQr(
  rattache: LigneSignalementQr, principalId: string, demande: DemandeClotureQr, acteur: ActeurClotureQr,
  cabinets: Map<string, string | null>,
): Promise<ClotureFaiteQr | null> {
  const de = typeof rattache.statut === 'string' ? rattache.statut : 'en_attente'
  const ecrit = await ecrireClotureQr({ id: rattache.id, coproprieteId: rattache.copropriete_id, statutLu: de, statut: demande.statut, acteur })
  if (!ecrit.ok) {
    logger.error(`${CONTEXTE} clôture : signalement rattaché non clôturé`, { code: ecrit.erreur.code, signalement: rattache.id })
    return null
  }
  // Statut changé entre la lecture et l'écriture (un collègue l'a traité) : ni clôture, ni journal, ni e-mail.
  if (!ecrit.ligne) return null
  if (acteur.profil !== 'gestionnaire' && !cabinets.has(rattache.copropriete_id)) {
    cabinets.set(rattache.copropriete_id, await cabinetDeCoproprieteQr(rattache.copropriete_id))
  }
  await journaliserQr({
    action: 'signalement.statut',
    cabinetId: acteur.profil === 'gestionnaire' ? acteur.cabinetId : cabinets.get(rattache.copropriete_id) ?? null,
    acteurId: acteur.userId, profil: acteur.profil, acteurGestionnaireId: acteur.gestionnaireId,
    coproprieteId: rattache.copropriete_id, signalementId: rattache.id, details: detailsJournalClotureQr(de, demande, principalId),
  })
  return { ligne: ecrit.ligne, colonnesCloture: ecrit.colonnesCloture }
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
      const faite = await cloturerUnRattacheQr(rattache, principalId, demande, acteur, cabinets)
      if (faite) faites.push(faite)
    }
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} clôture des signalements rattachés`, { message: e instanceof Error ? e.name : 'inconnue', signalement: principalId })
  }
  return faites
}

/**
 * Suite de l'écriture du statut du signalement demandé (faite et journalisée par la route, qui ne vient ici que si
 * CETTE demande l'a clôturé — jamais pour une demande rejouée) : pour « terminee », clôture des rattachés ouverts ;
 * puis e-mails. Ne lève jamais ; rend des nombres et un booléen.
 */
export async function suiteClotureQr(p: {
  principal: ClotureFaiteQr
  demande: DemandeClotureQr
  acteur: ActeurClotureQr
  peutChanger: (coproprieteId: string) => boolean
}): Promise<BilanClotureQr> {
  const principalId = p.principal.ligne.id
  const rattaches = clotureEmporteRattachesQr(p.demande.statut)
    ? await cloturerRattachesQr(principalId, p.demande, p.acteur, p.peutChanger)
    : []
  const bilan: BilanClotureQr = { declarantPrevenu: false, rattaches: rattaches.length, rattachesPrevenus: 0 }
  if (!p.demande.prevenirDeclarant) return bilan
  try {
    const prevenus = await prevenirDeclarantsQr([p.principal, ...rattaches], principalId, p.demande)
    bilan.declarantPrevenu = prevenus.has(principalId)
    bilan.rattachesPrevenus = rattaches.filter((r) => prevenus.has(r.ligne.id)).length
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} e-mails de clôture`, { message: e instanceof Error ? e.name : 'inconnue', signalement: principalId })
  }
  return bilan
}

// ── Conservation ─────────────────────────────────────────────────────────────

export type ResultatPurgeCloturesQr = { ok: true; lignes: number } | { ok: false; raison: 'migration_absente' | 'erreur' }

/**
 * Conservation (décision du 07/12/2026) : le commentaire adressé au déclarant et la raison d'un e-mail non envoyé sont
 * effacés 12 mois après la clôture ; le signalement reste. Lance la fonction SQL de la migration 20261207, sans
 * condition (appel du calendrier). Le jeton du jour est consommé APRÈS la réussite : une panne laisse le prochain
 * appel réessayer. Ne lève jamais : migration absente → repli journalisé une fois et retenu ; autre erreur → code.
 */
export async function purgerCloturesQr(): Promise<ResultatPurgeCloturesQr> {
  try {
    const { data, error } = await supabaseAdmin.rpc('signalements_qr_cloture_purger')
    if (error) {
      if (structureAbsenteQr(error)) {
        retenirMigrationClotureAbsenteQr()
        journaliserRepliClotureQr('purge des clôtures', error)
        return { ok: false, raison: 'migration_absente' }
      }
      logger.warn(`${CONTEXTE} purge des clôtures non faite`, { code: error.code })
      return { ok: false, raison: 'erreur' }
    }
    await checkRateLimit(CLE_PURGE_CLOTURES, 1, UN_JOUR_MS)
    const lignes = typeof data === 'number' ? data : 0
    if (lignes > 0) logger.info(`${CONTEXTE} purge des clôtures`, { lignes })
    return { ok: true, lignes }
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} purge des clôtures non faite (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
    return { ok: false, raison: 'erreur' }
  }
}

/**
 * Filet de la purge (après une clôture, reprise de la diffusion) : seulement si aucune purge n'a réussi depuis 24
 * heures (jeton lu SANS être consommé) et si la migration n'est pas retenue absente. Ne lève jamais et ne bloque rien.
 */
export async function purgerCloturesSiBesoinQr(): Promise<void> {
  try {
    if (migrationClotureAbsenteQr()) return
    if (!(await rateLimitDisponible(CLE_PURGE_CLOTURES, 1, UN_JOUR_MS))) return
    await purgerCloturesQr()
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} purge des clôtures non faite (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
  }
}
