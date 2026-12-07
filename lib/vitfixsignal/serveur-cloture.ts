// ── Vitfix Signal, côté serveur : clôture d'un signalement (décision du 07/12/2026) ─────────────────────────
//
// Importé par les routes app/api/vitfixsignal/signalements/[id] (PATCH) et …/[id]/rattaches (GET), et par le filet
// app/api/cron/vitfixsignal-diffusion-reprise (purge) ; jamais par un composant client. Clé service (supabaseAdmin).
//
// Ce que fait une clôture (statut « terminee » ou « annulee ») :
//   1. écriture du statut CONDITIONNÉE par le statut lu (UPDATE … WHERE statut = <lu>) : elle ne réussit qu'une fois.
//      C'est elle, et elle seule, qui autorise l'e-mail : une demande rejouée ou concurrente ne trouve plus le statut
//      lu, n'écrit rien et n'envoie rien. L'envoi unique ne dépend donc d'aucune colonne nouvelle ;
//   2. « terminee » seulement (décision du 07/12/2026) : signalements rattachés (signalement_lie_id) encore ouverts, de
//      proche en proche — même statut, même règle d'écriture, une ligne de journal chacun. La portée du profil est
//      appliquée À CHAQUE NIVEAU : un rattaché hors portée n'est ni clôturé ni traversé (ce qui lui est rattaché reste
//      ouvert). « annulee » n'emporte aucun rattaché ;
//   3. e-mail aux déclarants des signalements clôturés par CETTE demande, si elle le demande : UN message par boîte
//      (boîte canonique de l'accusé de réception, variantes « + » comprises), qui porte le numéro du signalement
//      demandé s'il est de cette boîte, sinon du plus ancien, et cite les autres ; puis trace de l'envoi sur chaque
//      ligne (cloture_email_envoye_le et le commentaire adressé, ou cloture_email_erreur).
// Rien de l'étape 3 ne peut défaire les étapes 1 et 2 : elle ne lève jamais ; un refus du service, une limite d'envoi
// ou une panne donnent un e-mail « non envoyé », journalisé sans adresse.
//
// Le commentaire n'est enregistré (cloture_commentaire) que si l'e-mail qui le portait est parti : l'écriture du statut
// le laisse à NULL, la trace de l'envoi le pose ; e-mail non parti → il reste NULL (la ligne dit toujours ce qui a été
// adressé au déclarant, rien de plus).
//
// Limites d'envoi, consommées juste avant l'envoi (une adresse absente ou une copropriété illisible n'en consomment
// aucune) : 3 e-mails de clôture par signalement et par 24 heures (clôtures et réouvertures répétées), et 3 par boîte
// et par heure, comme l'accusé de réception (sans elle, des signalements déposés au nom d'un tiers puis clôturés
// feraient écrire à sa boîte sans borne). Le budget d'e-mails des dépôts (budget-emails.ts) n'est pas consommé : il
// protège un formulaire PUBLIC et sa fonction écrit le compteur de l'e-mail du dépôt.
//
// Migration 20261207 absente (colonnes cloture_* inconnues, 42703 / PGRST204) — choix : le statut change et L'E-MAIL
// PART, avec le commentaire ; ni le commentaire ni l'état de l'envoi ne sont enregistrés. Raisons : la finalité est
// d'informer le déclarant, et l'envoi unique repose sur l'écriture conditionnée du statut, pas sur ces colonnes ; le
// journal (signalement.statut) garde la demande (prevenirDeclarant, présence d'un commentaire, jamais son texte).
// Repli journalisé une fois par isolat (journaliserRepliClotureQr).
//
// Conservation (décision du 07/12/2026) : cloture_commentaire et cloture_email_erreur sont effacés 12 mois après la
// clôture (cloture_le) par la fonction SQL signalements_qr_cloture_purger, lancée au plus une fois par jour, comme
// les purges du journal et de la diffusion ; le signalement lui-même reste.

import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { checkRateLimit } from '@/lib/rate-limit'
import {
  ERREURS_EMAIL_CLOTURE_QR, RATTACHES_CLOTURE_MAX_QR, bornerErreurEmailClotureQr, clotureEmporteRattachesQr, type BilanClotureQr,
  type StatutClotureQr,
} from '@/lib/vitfixsignal/cloture'
import { boiteCanoniqueConfirmationQr, masquerEmailsQr, type PolitiqueCabinetQr } from '@/lib/vitfixsignal/email'
import { envoyerClotureQr } from '@/lib/vitfixsignal/email-cloture'
import {
  TABLE_COPROPRIETES_QR, TABLE_SIGNALEMENTS_QR, cabinetDeCoproprieteQr, colonneInconnue, journaliserQr, journaliserRepliClotureQr,
  journaliserRepliGestionQr, signalementDepuisLigne, structureAbsenteQr, type ErreurBase, type LectureQr, type LigneSignalementQr,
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
/** E-mails de clôture par boîte et par fenêtre : la règle de l'accusé de réception (3 par heure et par boîte). */
export const LIMITE_EMAILS_CLOTURE_PAR_BOITE = 3
export const FENETRE_EMAILS_CLOTURE_BOITE_MS = UNE_HEURE_MS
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
const COLONNE_DU_MESSAGE = /'(\w+)' column|column (?:\w+\.)?"?(\w+)"?(?: of relation "?\w+"?)? does not exist/

/** Colonne nommée par une erreur « colonne inconnue » (PGRST204 ou 42703), si le message la donne. */
export function colonneNommeeQr(erreur: Pick<ErreurBase, 'message'> | null): string {
  const m = COLONNE_DU_MESSAGE.exec(erreur?.message ?? '')
  return m?.[1] ?? m?.[2] ?? ''
}

/**
 * Clôt UN signalement : écrit le statut, sa trace et la date de la clôture, sous condition de sa copropriété et du
 * statut lu ; rend la ligne écrite (toutes ses colonnes), ou null si la condition n'est plus vraie (statut changé
 * entre-temps : rien n'est écrit). Les colonnes de l'envoi sont remises à NULL : elles décriront CETTE clôture, et le
 * commentaire n'y entre qu'une fois l'e-mail parti (enregistrerEtatEmailClotureQr).
 * Colonnes absentes : écriture rejouée sans le groupe que l'erreur nomme — colonnes de clôture (migration du
 * 07/12/2026) ou trace du statut (11/11/2026) —, l'autre groupe restant écrit s'il existe ; `colonnesCloture` dit si
 * l'état de l'envoi pourra être enregistré.
 */
export async function ecrireClotureQr(e: EcritureClotureQr): Promise<ResultatEcritureClotureQr> {
  const maintenant = new Date().toISOString()
  let trace: Record<string, unknown> | null = {
    statut_modifie_le: maintenant, statut_modifie_par: e.acteur.userId, statut_modifie_profil: e.acteur.profil,
  }
  let cloture: Record<string, unknown> | null = {
    cloture_le: maintenant, cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: null,
  }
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
export async function cleLimiteClotureBoiteQr(email: string): Promise<string> {
  const octets = new TextEncoder().encode(boiteCanoniqueConfirmationQr(email))
  const empreinte = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', octets))
  return `qr_cloture_boite_${Array.from(empreinte, (o) => o.toString(16).padStart(2, '0')).join('')}`
}

/** Le signalement demandé d'abord, puis du plus ancien au plus récent : le premier donne son numéro à l'objet. */
function ordonnerClotures(clotures: readonly ClotureFaiteQr[], principalId: string): ClotureFaiteQr[] {
  const rang = (c: ClotureFaiteQr): number => (c.ligne.id === principalId ? 0 : 1)
  const cle = (c: ClotureFaiteQr): string => `${c.ligne.created_at ?? ''} ${c.ligne.id}`
  return [...clotures].sort((a, b) => rang(a) - rang(b) || cle(a).localeCompare(cle(b)))
}

/**
 * UN e-mail de clôture pour une boîte : `membres` sont les signalements de cette boîte clôturés par la demande. Rend
 * l'état de l'envoi de chacun. Ne lève jamais. Ordre des contrôles : copropriété lisible, limite par signalement (un
 * signalement qui l'a atteinte sort du message), limite par boîte, envoi — les limites ne sont donc consommées que
 * pour un envoi réellement tenté, une fois chacune.
 */
async function prevenirBoiteQr(
  membres: readonly ClotureFaiteQr[], principalId: string, demande: DemandeClotureQr,
  contexteDe: (coproprieteId: string) => Promise<ContexteEmailClotureQr>,
): Promise<Map<string, EtatEmailClotureQr>> {
  const etats = new Map<string, EtatEmailClotureQr>()
  const echec = (ids: readonly string[], erreur: string) => { for (const id of ids) etats.set(id, { envoye: false, erreur }) }
  let retenus: ClotureFaiteQr[] = []
  try {
    for (const membre of ordonnerClotures(membres, principalId)) {
      if ((await contexteDe(membre.ligne.copropriete_id)).nom === null) echec([membre.ligne.id], ERREURS_EMAIL_CLOTURE_QR.copropriete)
      else retenus.push(membre)
    }
    const sousLaLimite: ClotureFaiteQr[] = []
    for (const membre of retenus) {
      if (await checkRateLimit(`qr_cloture_email_${membre.ligne.id}`, LIMITE_EMAILS_CLOTURE_PAR_SIGNALEMENT, FENETRE_EMAILS_CLOTURE_MS)) {
        sousLaLimite.push(membre)
        continue
      }
      logger.warn(`${CONTEXTE} e-mail de clôture non envoyé : limite par signalement atteinte`, { signalement: membre.ligne.id })
      echec([membre.ligne.id], ERREURS_EMAIL_CLOTURE_QR.limite)
    }
    retenus = sousLaLimite
    const tete = retenus[0]
    if (!tete) return etats
    const ids = retenus.map((c) => c.ligne.id)
    const adresse = adresseDeLaLigne(tete.ligne)
    if (!(await checkRateLimit(await cleLimiteClotureBoiteQr(adresse), LIMITE_EMAILS_CLOTURE_PAR_BOITE, FENETRE_EMAILS_CLOTURE_BOITE_MS))) {
      logger.warn(`${CONTEXTE} e-mail de clôture non envoyé : limite par boîte atteinte`, { signalement: tete.ligne.id })
      echec(ids, ERREURS_EMAIL_CLOTURE_QR.limite)
      return etats
    }
    const contexte = await contexteDe(tete.ligne.copropriete_id)
    const nom = contexte.nom ?? ''
    const envoi = await envoyerClotureQr({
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
 * le commentaire reste NULL (il n'a été adressé à personne). Ne lève jamais : colonnes absentes → repli journalisé ;
 * autre erreur → code seul.
 */
export async function enregistrerEtatEmailClotureQr(id: string, etat: EtatEmailClotureQr, commentaire: string | null): Promise<void> {
  const valeurs = etat.envoye
    ? { cloture_commentaire: commentaire, cloture_email_envoye_le: new Date().toISOString(), cloture_email_erreur: null }
    : { cloture_commentaire: null, cloture_email_envoye_le: null, cloture_email_erreur: bornerErreurEmailClotureQr(etat.erreur) }
  try {
    const { error } = await supabaseAdmin.from(TABLE_SIGNALEMENTS_QR).update(valeurs).eq('id', id)
    if (!error) return
    if (colonneInconnue(error)) journaliserRepliClotureQr('état de l’e-mail de clôture', error)
    else logger.warn(`${CONTEXTE} état de l’e-mail de clôture non enregistré`, { code: error.code, signalement: id })
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} état de l’e-mail de clôture non enregistré (exception)`, { exception: e instanceof Error ? e.name : 'inconnue', signalement: id })
  }
}

/**
 * Prévient les déclarants des signalements clôturés par la demande : un e-mail par boîte (les signalements sans
 * adresse n'en reçoivent aucun), ENVOIS_DE_FRONT boîtes à la fois ; enregistre l'état de chacun. Rend les
 * identifiants des signalements dont le déclarant a été prévenu.
 */
async function prevenirDeclarantsQr(clotures: readonly ClotureFaiteQr[], principalId: string, demande: DemandeClotureQr): Promise<Set<string>> {
  const etats = new Map<string, EtatEmailClotureQr>()
  const boites = new Map<string, ClotureFaiteQr[]>()
  for (const cloture of clotures) {
    const adresse = adresseDeLaLigne(cloture.ligne)
    if (!adresse) {
      logger.warn(`${CONTEXTE} e-mail de clôture non envoyé : adresse du déclarant absente`, { signalement: cloture.ligne.id })
      etats.set(cloture.ligne.id, { envoye: false, erreur: ERREURS_EMAIL_CLOTURE_QR.adresse })
      continue
    }
    const boite = boiteCanoniqueConfirmationQr(adresse)
    boites.set(boite, [...(boites.get(boite) ?? []), cloture])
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
  const groupes = [...boites.values()]
  for (let debut = 0; debut < groupes.length; debut += ENVOIS_DE_FRONT) {
    const lot = await Promise.all(groupes.slice(debut, debut + ENVOIS_DE_FRONT).map((membres) => prevenirBoiteQr(membres, principalId, demande, contexteDe)))
    for (const resultat of lot) for (const [id, etat] of resultat) etats.set(id, etat)
  }
  await Promise.all(clotures.filter((c) => c.colonnesCloture).map(async (c) => {
    const etat = etats.get(c.ligne.id) ?? { envoye: false as const, erreur: ERREURS_EMAIL_CLOTURE_QR.interne }
    await enregistrerEtatEmailClotureQr(c.ligne.id, etat, demande.commentaire)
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
      const ecrit = await ecrireClotureQr({ id: rattache.id, coproprieteId: rattache.copropriete_id, statutLu: de, statut: demande.statut, acteur })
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

/**
 * Suite de l'écriture du statut du signalement demandé (déjà faite et journalisée par la route) : pour « terminee »,
 * clôture des rattachés ouverts ; puis e-mails. `principal` : sa ligne écrite si CETTE demande l'a clôturé, null si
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
  const rattaches = clotureEmporteRattachesQr(p.demande.statut)
    ? await cloturerRattachesQr(p.principalId, p.demande, p.acteur, p.peutChanger)
    : []
  const bilan: BilanClotureQr = { declarantPrevenu: false, rattaches: rattaches.length, rattachesPrevenus: 0 }
  if (!p.demande.prevenirDeclarant) return bilan
  try {
    const prevenus = await prevenirDeclarantsQr([...(p.principal ? [p.principal] : []), ...rattaches], p.principalId, p.demande)
    bilan.declarantPrevenu = p.principal !== null && prevenus.has(p.principal.ligne.id)
    bilan.rattachesPrevenus = rattaches.filter((r) => prevenus.has(r.ligne.id)).length
  } catch (e: unknown) {
    logger.error(`${CONTEXTE} e-mails de clôture`, { message: e instanceof Error ? e.name : 'inconnue', signalement: p.principalId })
  }
  return bilan
}

// ── Conservation ─────────────────────────────────────────────────────────────

/**
 * Conservation (décision du 07/12/2026) : le commentaire adressé au déclarant et la raison d'un e-mail non envoyé sont
 * effacés 12 mois après la clôture ; le signalement reste. Fonction SQL de la migration 20261207, lancée au plus une
 * fois par jour (clé qr_purge_cloture) par le filet de reprise et par une clôture, comme les purges du journal et de
 * la diffusion. Ne lève jamais et ne bloque rien : migration absente → repli journalisé une fois ; autre erreur → code.
 */
export async function purgerCloturesSiBesoinQr(): Promise<void> {
  try {
    if (!(await checkRateLimit('qr_purge_cloture', 1, 24 * UNE_HEURE_MS))) return
    const { data, error } = await supabaseAdmin.rpc('signalements_qr_cloture_purger')
    if (!error) {
      if (typeof data === 'number' && data > 0) logger.info(`${CONTEXTE} purge des clôtures`, { lignes: data })
      return
    }
    if (structureAbsenteQr(error)) journaliserRepliClotureQr('purge des clôtures', error)
    else logger.warn(`${CONTEXTE} purge des clôtures non faite`, { code: error.code })
  } catch (e: unknown) {
    logger.warn(`${CONTEXTE} purge des clôtures non faite (exception)`, { exception: e instanceof Error ? e.name : 'inconnue' })
  }
}
