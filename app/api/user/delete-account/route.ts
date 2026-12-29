import { NextResponse, after, type NextRequest } from 'next/server'
import { z } from 'zod'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { refusEffacementGestionnaireQr } from '@/lib/vitfixsignal/serveur-compte'
import {
  colonneInconnue, lireParValeursQr, lirePagesQr, lotsPourFiltreQr, tableAbsenteQr, type ErreurBase,
} from '@/lib/vitfixsignal/serveur'
import { fermerAccesDuCompteSupprime } from '@/lib/coproprietaire/acces'
import { suppressionEnLigneOuverte } from '@/lib/suppression-compte'
import {
  cheminsDesignesParFiches,
  creerBudgetStockage,
  effacerFichiersReleves,
  referencesDuCompte,
  releverFichiersDuCompte,
  restesFichiers,
  retirerFichiersDesignesAilleurs,
} from '@/lib/suppression-compte-fichiers'
import { signalerSuppressionIncomplete, type SignalementSuppression } from '@/lib/suppression-compte-signalement'

const log = logger.withTenant('api/user/delete-account')

const deleteAccountSchema = z.object({
  confirmation: z.literal('DELETE_MY_ACCOUNT'),
})

/** Refus d'un compte qui détient des devis ou des factures : la loi impose de les conserver dix ans. */
const MESSAGE_DOCUMENTS_A_CONSERVER =
  'Votre compte détient des documents comptables (devis ou factures) que la loi impose de conserver : contactez le support pour supprimer votre compte.'
/**
 * Compte fermé à la suppression en ligne (décision C16 : syndic, super admin, administrateur en « vue en tant que ») :
 * refusé avant toute lecture ou écriture.
 */
const MESSAGE_SUPPRESSION_EN_LIGNE_FERMEE =
  'La suppression en ligne n’est pas ouverte à ce compte et aucune donnée n’a été effacée : contactez le support pour supprimer votre compte.'
/** La base a refusé de supprimer le compte (une référence l'en empêche) : rien n'a été effacé. */
const MESSAGE_SUPPRESSION_IMPOSSIBLE =
  'La suppression de votre compte n’a pas pu aboutir et aucune donnée n’a été effacée : contactez le support.'
/**
 * Ni la réponse de la suppression du compte ni sa relecture ne sont arrivées : la base a pu supprimer le compte sans que
 * sa réponse n'arrive. Le support en est prévenu ; le message ne dit pas que rien n'a été effacé.
 */
const MESSAGE_SUPPRESSION_NON_CONFIRMEE =
  'Nous n’avons pas pu confirmer la suppression de votre compte : elle a peut-être abouti. Contactez le support, qui vérifie et termine la suppression si besoin.'
/**
 * Le relevé des fichiers du compte a échoué (stockage indisponible) : rien n'a été effacé, et un nouvel essai a des
 * chances d'aboutir, d'où le statut 503 plutôt que le 500 de suppression_impossible (que réessayer ne change pas).
 */
const MESSAGE_FICHIERS_NON_VERIFIES =
  'Vos fichiers n’ont pas pu être vérifiés et aucune donnée n’a été effacée : réessayez dans quelques minutes ou contactez le support.'

/**
 * Ce que le parrainage d'un parrain note de l'inscription de son filleul (/api/referral/click, lib/referral-signup.ts,
 * webhook Stripe) : vidé quand le filleul supprime son compte (décision de Frédéric du 28/11/2026).
 */
const TRACES_FILLEUL_PARRAINAGE = [
  'ip_clic', 'ip_inscription', 'date_clic', 'date_inscription', 'stripe_customer_id_filleul', 'stripe_payment_method_filleul',
] as const
/** Description du crédit d'un parrain sans la fiche de son filleul (lib/referral.ts : « Parrainage validé — filleul <fiche> »). */
const DESCRIPTION_CREDIT_PARRAIN = 'Parrainage validé'

/** Clés de la sauvegarde du stockage du navigateur (user_storage) qui portent des devis et des factures, brouillons compris. */
const PREFIXES_DOCUMENTS_STOCKAGE = ['fixit_documents_', 'fixit_drafts_']

/** Une valeur vide (liste vide, texte vide) ne porte aucun document ; toute autre valeur, par prudence, en porte. */
function porteDesDocuments(valeur: unknown): boolean {
  if (valeur === null || valeur === undefined) return false
  if (Array.isArray(valeur)) return valeur.length > 0
  if (typeof valeur === 'string') return !['', '[]'].includes(valeur.trim())
  return true
}

/**
 * Table ou colonne absente de la base (migration non appliquée) : elle ne contient rien qui désigne le compte ou sa
 * fiche. Pour les tables de la phase 3 ajoutées d'après le relevé de la production du 28/11/2026 (avis, déclarations
 * sociales, parrainage) ; les autres ne tolèrent qu'une table absente, comme avant.
 */
const tableOuColonneAbsente = (erreur: ErreurBase): boolean => tableAbsenteQr(erreur) || colonneInconnue(erreur)

/**
 * Réponses de la passerelle que l'auth de Supabase rend en AuthRetryableFetchError avec leur statut
 * (@supabase/auth-js, lib/fetch.js, NETWORK_ERROR_CODES) : elles ne disent pas si la suppression a été exécutée.
 */
const STATUTS_PASSERELLE = [502, 503, 504]

/**
 * Statut HTTP d'un refus de l'auth de Supabase ; null quand la réponse ne dit pas si la suppression a eu lieu : sans
 * statut (coupure réseau : AuthRetryableFetchError, statut 0) ou passerelle en échec (502, 503, 504 :
 * AuthRetryableFetchError avec son statut).
 */
function statutDuRefus(erreur: { status?: unknown }): number | null {
  if (typeof erreur.status !== 'number' || erreur.status < 100 || STATUTS_PASSERELLE.includes(erreur.status)) return null
  return erreur.status
}

/**
 * Le compte existe-t-il encore ? Relu après une suppression restée sans réponse. 'absent' seulement sur la réponse
 * « compte introuvable » de l'auth (404, user_not_found) ; toute autre réponse, ou une exception, rend 'inconnu'.
 */
async function relireCompte(userId: string): Promise<'present' | 'absent' | 'inconnu'> {
  try {
    const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId)
    if (!error) return data?.user?.id === userId ? 'present' : 'inconnu'
    const introuvable = error.status === 404 && (error.code === 'user_not_found' || /user not found/i.test(error.message))
    return introuvable ? 'absent' : 'inconnu'
  } catch (e: unknown) {
    log.warn('Relecture du compte impossible après sa suppression', { message: e instanceof Error ? e.name : 'inconnue' })
    return 'inconnu'
  }
}

type IssueSuppressionCompte =
  /** Compte supprimé ; `relu` : la suppression n'a pas répondu, la relecture ne l'a plus trouvé. */
  | { etat: 'supprime'; relu: boolean }
  /**
   * Refus de la base (réponse avec un statut), ou réponse sans statut ou de la passerelle et compte relu présent : rien
   * n'est effacé.
   */
  | { etat: 'refuse'; statut: number | null }
  /** Exception, compte relu présent : rien n'est effacé, l'exception suit son cours. */
  | { etat: 'exception'; erreur: unknown }
  /** Ni la réponse de la suppression ni la relecture : le compte a pu être supprimé. */
  | { etat: 'non_confirme' }

/**
 * Supprime le compte (auth), en une seule opération de la base. Une erreur avec un statut HTTP est un refus (une
 * référence restante : rien n'est effacé). Une erreur sans statut (coupure réseau), une réponse de la passerelle en échec
 * (502, 503, 504) ou une exception laisse le doute : la base a pu exécuter la suppression sans que sa réponse n'arrive.
 * Le compte est alors relu (getUserById).
 */
async function supprimerCompteAuth(userId: string): Promise<IssueSuppressionCompte> {
  let exception: { erreur: unknown } | null = null
  try {
    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId)
    if (!error) return { etat: 'supprime', relu: false }
    const statut = statutDuRefus(error)
    if (statut !== null) return { etat: 'refuse', statut }
  } catch (e: unknown) {
    exception = { erreur: e }
  }
  const compte = await relireCompte(userId)
  if (compte === 'absent') return { etat: 'supprime', relu: true }
  if (compte === 'present') return exception ? { etat: 'exception', erreur: exception.erreur } : { etat: 'refuse', statut: null }
  return { etat: 'non_confirme' }
}

/** Réponse de la fin de la suppression (phases 3 et 4), calculée dans la promesse confiée à after(). */
interface FinSuppression {
  statut: 200 | 207 | 500
  corps: Record<string, unknown>
}

type VerificationDocuments = { ok: true; documents: boolean } | { ok: false }

/**
 * Le compte détient-il au moins un devis ou une facture ? En base : devis et factures de son compte ou de sa fiche
 * (ceux d'un sous-compte d'une société portent la fiche de la société), factures reçues, documents fiscaux portugais,
 * quel que soit leur statut (brouillon, annulé, masqué compris) ; ou dans la sauvegarde du stockage du navigateur.
 * Lecture seule, par des lectures bornées à une ligne (GET) et non par des comptages (HEAD) : la réponse à une requête
 * HEAD n'a pas de corps, et le client Supabase y rend une table absente sans erreur ni nombre. Une table absente
 * (PGRST205 ou 42P01) ne contient rien ; toute autre erreur de lecture rend { ok: false } : la suppression est alors
 * refusée et rien n'est effacé.
 */
/**
 * La sauvegarde du stockage du navigateur (user_storage) porte-t-elle des devis ou des factures ?
 *
 * Deuxième source, distincte de la base : un artisan garde ses documents dans le stockage de son navigateur, dont
 * `lib/storage-sync.ts` tient un miroir ici. Une table absente ne contient rien ; toute autre erreur de lecture
 * rend { ok: false } et la suppression est refusée.
 */
async function sauvegardeNavigateurPorteDesDocuments(userId: string): Promise<VerificationDocuments> {
  const cles = await lirePagesQr<{ key: string }>(() =>
    supabaseAdmin.from('user_storage').select('key').eq('user_id', userId).order('key', { ascending: true }))
  if (!cles.ok) {
    if (tableAbsenteQr(cles.erreur)) return { ok: true, documents: false }
    log.warn('Sauvegarde du stockage non vérifiée : suppression refusée, rien n’est effacé', { code: cles.erreur.code })
    return { ok: false }
  }
  const clesDocuments = cles.valeur.map((l) => l.key).filter((cle) => PREFIXES_DOCUMENTS_STOCKAGE.some((p) => cle.startsWith(p)))
  if (clesDocuments.length === 0) return { ok: true, documents: false }
  const valeurs = await lireParValeursQr<{ key: string; value: unknown }>(clesDocuments, (lot) =>
    supabaseAdmin.from('user_storage').select('key, value').eq('user_id', userId).in('key', lot).order('key', { ascending: true }))
  if (!valeurs.ok) {
    log.warn('Sauvegarde du stockage non vérifiée : suppression refusée, rien n’est effacé', { code: valeurs.erreur.code })
    return { ok: false }
  }
  return { ok: true, documents: valeurs.valeur.some((l) => porteDesDocuments(l.value)) }
}

async function compteDetientDesDocuments(
  userId: string,
  ficheId: string | null,
  sousCompteSociete = false,
): Promise<VerificationDocuments> {
  const proprietaire = ficheId ? `artisan_user_id.eq.${userId},artisan_id.eq.${ficheId}` : `artisan_user_id.eq.${userId}`
  const lectures = await Promise.all([
    supabaseAdmin.from('devis').select('id').or(proprietaire).limit(1).then((r) => ({ table: 'devis', ...r })),
    supabaseAdmin.from('factures').select('id').or(proprietaire).limit(1).then((r) => ({ table: 'factures', ...r })),
    supabaseAdmin.from('factures_recues').select('id').eq('artisan_user_id', userId).limit(1)
      .then((r) => ({ table: 'factures_recues', ...r })),
    supabaseAdmin.from('pt_fiscal_documents').select('id').in('artisan_id', ficheId ? [userId, ficheId] : [userId]).limit(1)
      .then((r) => ({ table: 'pt_fiscal_documents', ...r })),
  ])
  for (const { table, data, error } of lectures) {
    if (error && tableAbsenteQr(error)) continue
    if (error || !Array.isArray(data)) {
      log.warn('Documents du compte non vérifiés : suppression refusée, rien n’est effacé', { table, code: error?.code })
      return { ok: false }
    }
    if (data.length > 0) return { ok: true, documents: true }
  }

  // Salarié invité d'une société : depuis le 25/11/2026, les devis et factures qu'il crée appartiennent à la
  // SOCIÉTÉ (`artisan_user_id` = le compte du gérant), et son navigateur n'en garde qu'un cache de travail. Les
  // lectures en base ci-dessus sont donc le seul juge : le retenir pour une clé `fixit_documents_*` lui refuserait
  // l'effacement de son compte (RGPD art. 17) au nom de documents qui ne sont pas les siens et que la société
  // conserve de toute façon.
  if (sousCompteSociete) return { ok: true, documents: false }

  return sauvegardeNavigateurPorteDesDocuments(userId)
}

// DELETE /api/user/delete-account
// RGPD Art. 17 — Droit à l'effacement
// Supprime les données personnelles de l'utilisateur connecté, sauf les documents que la loi impose de conserver : un
// compte qui détient au moins un devis ou une facture est refusé AVANT toute suppression (409), et la route n'efface
// jamais un devis ni une facture. Ses fichiers du stockage (photo de profil, logo, photos de chantier, Conformité,
// Références chantiers, pièces d'inscription, sessions de suivi GPS de son index) sont relevés AVANT toute suppression,
// en lecture seule (lib/suppression-compte-fichiers.ts) : un relevé impossible refuse la suppression (503
// fichiers_non_verifies), rien n'est effacé. Le compte (auth) est supprimé EN PREMIER, en une seule opération de la
// base : si une référence restante l'en empêche, rien n'est effacé (jamais un compte à moitié vidé) ; une suppression
// restée sans réponse (coupure réseau, passerelle en échec, exception) est vérifiée en relisant le compte : disparu, la
// suppression continue ; présent, rien n'est effacé ; impossible à relire, réponse 500 suppression_non_confirmee et
// e-mail au support, la fiche dépubliée dès la demande. Ses données sans lien de cascade (fiche, dépubliée d'abord, et ce
// qui la désigne sans action, fiche de particulier et favoris, réservations, séries fiscales portugaises, tables syndic,
// équipe d'une société BTP et son journal…) sont effacées ensuite, puis ses fichiers relevés, dans une promesse confiée à
// after() (ctx.waitUntil du Worker, par OpenNext) et attendue par la réponse : une connexion coupée ne l'arrête pas. Un
// échec à ce stade, ou un fichier qui reste (lot refusé, plafond d'appels, fichier ancien hors des dossiers du compte, à
// vérifier avant effacement), rend 207. Le support en est prévenu par un e-mail envoyé AVANT la réponse, avec de quoi
// agir (lib/suppression-compte-signalement.ts ; docs/conformite/sentry-alerts.md, alerte 8) ; même e-mail après une
// erreur inattendue survenue une fois le compte supprimé. L'alerte du journal d'erreur (Sentry) part aussi, mais le SDK
// serveur de Sentry ne sait pas envoyer depuis le Worker (node:https d'unenv) : elle ne suffit pas.
// Règle n° 1 : la route est commune à tous les comptes ; deux cas propres à un rôle : le sous-compte d'une société BTP,
// qui ne fait jamais effacer ce qui est à la société, et les comptes fermés à la suppression en ligne (décision C16 :
// syndic, super admin, « vue en tant que »), refusés avant toute lecture ou écriture (403 suppression_en_ligne_fermee).
export async function DELETE(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Authentification requise' }, { status: 401 })
  }

  // Décision C16 (17/11/2026), appliquée aussi ici et non par la seule page « Mes données » (défense en profondeur) : un
  // syndic (rôles « syndic… »), le super admin et un administrateur en « vue en tant que » ne suppriment pas leur compte
  // en ligne, même en appelant la route avec la confirmation ; la suppression emporterait la comptabilité des
  // copropriétés, que le contrôle des documents ne couvre pas. Même règle que la page (suppressionEnLigneOuverte), lue
  // dans app_metadata, que seul le serveur écrit : getAuthUser rend l'utilisateur de supabase.auth.getUser, son rôle
  // (role) et, pendant une « vue en tant que » de /api/admin/impersonate, le rôle d'origine (_original_role). Refus
  // AVANT toute lecture ou écriture (limiteur compris), rien n'est effacé.
  const metadonnees: Record<string, unknown> = user.app_metadata ?? {}
  const role = typeof metadonnees.role === 'string' ? metadonnees.role : ''
  if (!suppressionEnLigneOuverte(role, Boolean(metadonnees._original_role))) {
    return NextResponse.json({ error: MESSAGE_SUPPRESSION_EN_LIGNE_FERMEE, code: 'suppression_en_ligne_fermee' }, { status: 403 })
  }

  // Rate limit par user (pas IP) — un seul user ne peut tenter que 3 suppressions/min
  if (!(await checkRateLimit(`delete_account_${user.id}`, 3, 60_000))) return rateLimitResponse()

  let body: unknown
  try { body = await request.json() } catch { body = {} }
  const parsed = deleteAccountSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Données invalides', details: parsed.error.flatten().fieldErrors }, { status: 400 })

  // Vitfix Signal (PR 2, SPEC § 2.10) : le compte d'un gestionnaire d'un cabinet client est géré par son employeur
  // (responsable de traitement) : refus AVANT toute suppression (403 demande_au_cabinet), la demande est transmise au
  // super admin. Tout autre compte : null, parcours inchangé (y compris avant les migrations de Vitfix Signal).
  const refusGestionnaire = await refusEffacementGestionnaireQr(user)
  if (refusGestionnaire) return refusGestionnaire

  const userId = user.id
  const errors: string[] = []
  const deleted: string[] = []

  /**
   * Prévient le support, par e-mail et AVANT la réponse, de ce qui reste à effacer d'un compte supprimé
   * (lib/suppression-compte-signalement.ts) ; un envoi manqué est journalisé, avec le compte.
   */
  const prevenirSupport = async (signalement: SignalementSuppression) => {
    if (await signalerSuppressionIncomplete(signalement)) return
    log.error('Signalement au support non envoyé : suppression incomplète à reprendre depuis ce journal', {
      userId: signalement.compte.substring(0, 8),
      compte: signalement.compte,
    }, new Error('Signalement de suppression RGPD non envoyé'))
  }

  /**
   * Confie une promesse déjà lancée à after() de next/server : OpenNext la passe à ctx.waitUntil du Worker, qui la mène à
   * son terme même si l'appli coupe la connexion ; la réponse attend la même promesse. after() indisponible (hors d'une
   * requête de Next, tests) : la promesse continue dans la requête seule.
   */
  const confierAuWorker = (promesse: Promise<unknown>) => {
    try {
      after(promesse)
    } catch (e: unknown) {
      log.warn('after() indisponible : la fin de la suppression tourne dans la requête seule', {
        message: e instanceof Error ? e.message : String(e),
      })
    }
  }

  // Helper : supprime de manière sécurisée et log le résultat. Une table absente de la base (migration non appliquée)
  // ne contient rien : ce n'est pas un échec (sinon chaque suppression finirait en 207 et l'alerte perdrait son sens).
  // `absente` : ce qui vaut absence (table absente ; table ou colonne absente pour tableOuColonneAbsente).
  const safeDelete = async (table: string, column: string, id: string, absente: (e: ErreurBase) => boolean = tableAbsenteQr) => {
    try {
      const { error } = await supabaseAdmin.from(table).delete().eq(column, id)
      if (!error) {
        deleted.push(table)
      } else if (!absente(error)) {
        errors.push(`${table}: ${error.message}`)
      }
    } catch (e: unknown) {
      errors.push(`${table}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // Retire, dans les lignes d'autres comptes, le lien vers la fiche supprimée (filleuls d'un parrain) : la colonne est
  // remise à null, la ligne reste. Une table ou une colonne absente ne contient aucun lien ; une autre erreur rend 207.
  const safeDetacher = async (table: string, column: string, id: string) => {
    try {
      const { error } = await supabaseAdmin.from(table).update({ [column]: null }).eq(column, id)
      if (error && !tableOuColonneAbsente(error)) errors.push(`${table}.${column}: ${error.message}`)
    } catch (e: unknown) {
      errors.push(`${table}.${column}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // Lignes de `table` dont `colonne` désigne une ligne de `tableLiee` où `colonneLiee` vaut `id` : les lignes liées sont
  // lues d'abord (par pages), puis celles de `table` écrites par lots, effacées (`ecriture` 'effacer') ou mises à jour
  // avec `ecriture`. Une table ou une colonne absente ne contient rien ; une autre erreur compte parmi les erreurs, sous
  // `etiquette` (207, support prévenu).
  const safeEcrireParLien = async (
    etiquette: string, table: string, colonne: string, tableLiee: string, colonneLiee: string, id: string,
    ecriture: 'effacer' | Record<string, unknown>,
  ) => {
    try {
      const liees = await lirePagesQr<{ id: string }>(() => supabaseAdmin
        .from(tableLiee).select('id').eq(colonneLiee, id).order('id', { ascending: true }))
      if (!liees.ok) {
        if (!tableOuColonneAbsente(liees.erreur)) errors.push(`${etiquette}: ${liees.erreur.message ?? 'lecture impossible'}`)
        return
      }
      for (const lot of lotsPourFiltreQr(liees.valeur.map((ligne) => ligne.id))) {
        const requete = ecriture === 'effacer' ? supabaseAdmin.from(table).delete() : supabaseAdmin.from(table).update(ecriture)
        const { error } = await requete.in(colonne, lot)
        if (error && !tableOuColonneAbsente(error)) {
          errors.push(`${etiquette}: ${error.message}`)
          return
        }
      }
    } catch (e: unknown) {
      errors.push(`${etiquette}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // Même chose que safeDetacher pour les lignes qui désignent une ligne liée à la fiche, que la fiche efface en
  // cascade : `colonne` remise à null. Sert aux crédits d'un filleul (credits_log.referral_id, sans action d'après le
  // relevé du 28/11/2026) nés d'un parrainage de la fiche (referrals.parrain_id, en cascade) : sans cela, ils
  // retiendraient le parrainage, donc la fiche.
  const safeDetacherParLien = (table: string, colonne: string, tableLiee: string, colonneLiee: string, id: string) =>
    safeEcrireParLien(`${table}.${colonne}`, table, colonne, tableLiee, colonneLiee, id, { [colonne]: null })

  // Lignes de `table` qui désignent une ligne liée à la fiche, effacées (le journal anti-fraude du parrainage par lequel
  // la fiche s'est inscrite).
  const safeEffacerParLien = (table: string, colonne: string, tableLiee: string, colonneLiee: string, id: string) =>
    safeEcrireParLien(`${table}.${colonne}`, table, colonne, tableLiee, colonneLiee, id, 'effacer')

  // Lignes de `table` qui désignent une ligne liée à la fiche, mises à jour avec `valeurs` (le crédit d'un parrain, dont
  // la description nomme la fiche du filleul).
  const safeModifierParLien = (
    table: string, colonne: string, tableLiee: string, colonneLiee: string, id: string, valeurs: Record<string, unknown>,
  ) => safeEcrireParLien(`${table}.${Object.keys(valeurs).join(',')}`, table, colonne, tableLiee, colonneLiee, id, valeurs)

  // Colonnes `colonnes` remises à null dans les lignes de `table` dont `colonne` vaut `id` ; la ligne reste (ce que le
  // parrainage d'un parrain a noté de l'inscription de la fiche). Seule une table absente ne contient rien : une colonne
  // inconnue ferait échouer toute la mise à jour, et laisserait les autres colonnes pleines ; c'est une erreur.
  const safeViderColonnes = async (table: string, colonne: string, id: string, colonnes: readonly string[]) => {
    try {
      const { error } = await supabaseAdmin.from(table).update(Object.fromEntries(colonnes.map((c) => [c, null]))).eq(colonne, id)
      if (error && !tableAbsenteQr(error)) errors.push(`${table}.${colonne}: ${error.message}`)
    } catch (e: unknown) {
      errors.push(`${table}.${colonne}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // Dépublie la fiche (active à false) : en tête de la phase 3, et dès une suppression non confirmée. Une fois la
  // migration 20261128b appliquée, la suppression du compte laisse la fiche, user_id vide, et une fiche active sans compte
  // s'affiche dans la recherche comme une fiche d'annuaire, avec son téléphone (app/fr/recherche/page.tsx). La base la
  // dépublie déjà dans la même instruction (déclencheur ab_depublier_fiche_sans_compte de la migration) ; la route le
  // refait en défense en profondeur, et c'est elle seule qui dépublie la fiche d'un compte resté présent après une
  // suppression non confirmée. Les pages publiques ne montrent qu'une fiche active (recherche, fiche, sitemap, artisans à
  // proximité, simulateur ; lecture anonyme : politique « active = true ») : si la phase 3 s'arrête avant d'effacer la
  // fiche, elle reste au moins hors de vue. Rend true si la fiche est dépubliée ; un échec compte parmi les erreurs
  // (207 en phase 3, support prévenu).
  const depublierFiche = async (ficheId: string) => {
    try {
      const { error } = await supabaseAdmin.from('profiles_artisan').update({ active: false }).eq('id', ficheId)
      if (!error) return true
      errors.push(`profiles_artisan.active: ${error.message}`)
    } catch (e: unknown) {
      errors.push(`profiles_artisan.active: ${e instanceof Error ? e.message : String(e)}`)
    }
    return false
  }

  try {
    // ── Phase 1 : lecture seule, AVANT toute suppression ──
    // '*' : les colonnes de fichiers de la fiche servent au relevé (phase 1 bis), sans échouer sur une colonne des
    // migrations absente du schéma de production (id_document_url et portfolio_photos ; id_document_verso_url y est :
    // relevé du 28/11/2026, tests/helpers/colonnes-profiles-artisan.ts).
    const { data: artisan, error: erreurFiche } = await supabaseAdmin
      .from('profiles_artisan')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()
    if (erreurFiche) {
      log.warn('Fiche du compte non relue : suppression refusée, rien n’est effacé', { code: erreurFiche.code })
      return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
    }
    const artisanId: string | null = artisan?.id ?? null

    // Rattachement posé par le serveur à l'acceptation de l'invitation : app_metadata seulement, jamais
    // user_metadata (modifiable par le client).
    const rattachement = user.app_metadata?.company_id
    const sousCompteSociete = user.app_metadata?.role === 'pro_societe'
      && typeof rattachement === 'string' && rattachement !== '' && rattachement !== userId
    const verification = await compteDetientDesDocuments(userId, artisanId, sousCompteSociete)
    if (!verification.ok) return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
    if (verification.documents) {
      return NextResponse.json({ error: MESSAGE_DOCUMENTS_A_CONSERVER, code: 'documents_a_conserver' }, { status: 409 })
    }

    // ── Phase 1 bis : relevé des fichiers du compte dans le stockage, en lecture seule ──
    // Sous-compte d'une société : tout fichier que désigne une fiche de la société reste à la société, même rangé sous
    // son compte (logo ou photo de la société changés par /api/upload). Fiche de la société illisible : refus.
    const refusFichiersNonVerifies = () =>
      NextResponse.json({ error: MESSAGE_FICHIERS_NON_VERIFIES, code: 'fichiers_non_verifies' }, { status: 503 })
    let protegees = new Map<string, Set<string>>()
    if (sousCompteSociete) {
      const fichesSociete = await lirePagesQr<Record<string, unknown>>(() => supabaseAdmin
        .from('profiles_artisan').select('*').eq('user_id', String(rattachement)).order('id', { ascending: true }))
      if (!fichesSociete.ok) {
        log.warn('Fiches de la société non relues : suppression refusée, rien n’est effacé', { code: fichesSociete.erreur.code })
        return refusFichiersNonVerifies()
      }
      protegees = cheminsDesignesParFiches(fichesSociete.valeur)
    }
    // Un seul budget d'appels au stockage pour le relevé et l'effacement (sous-requêtes du Worker Cloudflare).
    const budgetStockage = creerBudgetStockage()
    const releve = await releverFichiersDuCompte(supabaseAdmin, { userId, ficheId: artisanId, sousCompteSociete }, budgetStockage, {
      references: referencesDuCompte(artisan ?? null, user.user_metadata),
      protegees,
    })
    if (!releve.ok) {
      log.warn('Fichiers du compte non relevés : suppression refusée, rien n’est effacé', {
        seau: releve.seau, operation: releve.operation, statut: releve.statut,
      })
      return refusFichiersNonVerifies()
    }
    // Fichiers à vérifier (désignés par une colonne du compte, hors de ses dossiers) qu'une autre fiche désigne encore :
    // ils ne sont pas à lui, le support n'a pas à les effacer. Lecture seule, avant toute écriture.
    await retirerFichiersDesignesAilleurs(supabaseAdmin, releve.releve, artisanId)

    // ── Phase 2 : journal d'audit (avant que le compte n'existe plus), puis suppression du compte EN PREMIER ──
    try {
      const { error: erreurJournal } = await supabaseAdmin.from('audit_logs').insert({
        user_id: userId,
        action: 'DELETE_ACCOUNT',
        table_name: 'auth.users',
        details: { rgpd_article: 'Art. 17' },
        ip_address: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
      })
      if (erreurJournal) log.warn('Journal d’audit de la suppression non écrit', { code: erreurJournal.code })
    } catch (e: unknown) {
      log.warn('Journal d’audit de la suppression non écrit', { message: e instanceof Error ? e.name : 'inconnue' })
    }

    // Une seule opération de la base, qui emporte les données rattachées au compte par cascade : si une référence
    // restante l'en empêche (charges fixes, pointages, candidatures…), rien n'est effacé. Avis laissés, rapports et
    // messages envoyés : sans action dans le relevé du 28/11/2026, ils font refuser la suppression jusqu'à la migration
    // 20261128c, qui efface les deux premiers avec le compte et retire de ses messages leur expéditeur (un message reste
    // dans la conversation d'une autre partie, celle de sa société pour un salarié ; les siennes partent en cascade).
    // Relevé de la production du 28/11/2026 (docs/conformite/sentry-alerts.md, sous la requête 4 bis) : la fiche
    // part aussi en cascade (profiles_artisan.user_id) tant que la migration 20261128b n'est pas appliquée, et ce qui la
    // désigne sans action (réservations reçues, avis, déclarations sociales, filleuls, crédit d'un filleul) fait alors
    // refuser la suppression ; une fois la migration appliquée (SET NULL), la fiche reste, user_id vide, dépubliée par la
    // base dans la même instruction (déclencheur de la migration), et la phase 3 l'efface. Aucune clé sur
    // profiles_client.id : la fiche de particulier reste, la phase 3 l'efface.
    const suppression = await supprimerCompteAuth(userId)
    // Exception de la suppression, compte relu présent : rien n'est effacé, réponse d'une erreur inattendue (ci-dessous).
    if (suppression.etat === 'exception') throw suppression.erreur
    if (suppression.etat === 'refuse') {
      log.warn('Suppression du compte refusée par la base : aucune donnée effacée', { userId: userId.substring(0, 8), status: suppression.statut })
      return NextResponse.json({ error: MESSAGE_SUPPRESSION_IMPOSSIBLE, code: 'suppression_impossible' }, { status: 500 })
    }
    const identifiants = {
      compte: userId,
      fiche: artisanId,
      // Salarié d'une société : le compte du gérant, dont les fiches désignent ce qui reste à la société (requête 1 de
      // la procédure du support) ; plus rien d'autre ne le relie au compte supprimé.
      ...(sousCompteSociete ? { societe: String(rattachement) } : {}),
    }
    const supprimeLe = new Date()

    if (suppression.etat === 'non_confirme') {
      // Le compte a pu être supprimé : le support vérifie et termine la suppression (requêtes 3 et 1 de la procédure).
      // L'e-mail porte aussi ce que le relevé a trouvé et que la requête 1 ne retrouve pas une fois le compte supprimé
      // (fichiers à vérifier, que seules ses colonnes et ses métadonnées désignaient ; dossiers non parcourus ; sessions
      // de suivi non vérifiées) : rien n'a été effacé du stockage.
      log.error('Suppression du compte non confirmée : ni sa réponse ni sa relecture ne sont arrivées', {
        userId: userId.substring(0, 8),
        ...identifiants,
      }, new Error('Suppression de compte RGPD non confirmée'))
      // La fiche est dépubliée dès la demande (relecture adverse du 28/11/2026, cinquième passe) : si le compte existe
      // encore, elle resterait sinon publique jusqu'à l'intervention du support, alors que la personne a demandé la
      // suppression de son compte ; s'il a disparu, la base l'a déjà dépubliée (déclencheur de la migration 20261128b) ou
      // effacée (cascade, avant elle). L'e-mail dit si elle l'est : un échec la laisse peut-être publique.
      // Dépublication puis e-mail dans une seule promesse, confiée à after() dès son lancement (contrôle final du
      // 28/11/2026) : une appli fermée pendant la dépublication ne fait pas perdre l'e-mail. Elle ne rejette jamais :
      // depublierFiche et signalerSuppressionIncomplete attrapent leurs erreurs.
      const fichiers = restesFichiers(releve.releve, { effaces: 0, enEchec: [], horsPlafond: [] })?.journal
      const signalement = (async () => {
        const ficheDepubliee = artisanId ? await depublierFiche(artisanId) : undefined
        await prevenirSupport({
          ...identifiants, supprimeLe, tables: [], fichiers, suppressionNonConfirmee: true,
          ...(ficheDepubliee === undefined ? {} : { ficheDepubliee }),
        })
      })()
      confierAuWorker(signalement)
      await signalement
      return NextResponse.json({ error: MESSAGE_SUPPRESSION_NON_CONFIRMEE, code: 'suppression_non_confirmee' }, { status: 500 })
    }
    deleted.push('auth.users')

    // Fin de la suppression (phases 3 et 4, signalement au support) : une promesse lancée ici, confiée à after() puis
    // attendue par la réponse. Elle ne rejette jamais : une erreur inattendue y est journalisée et signalée au support.
    const fin = (async (): Promise<FinSuppression> => {
      try {
        // Début de la phase 3, avec les identifiants complets : une suppression interrompue se voit au journal du Worker
        // (cette ligne sans « Account deletion completed » ensuite ; docs/conformite/sentry-alerts.md, alerte 8).
        log.info('Compte supprimé : effacement de ses données et de ses fichiers commencé', {
          userId: userId.substring(0, 8),
          ...identifiants,
          ...(suppression.relu ? { suppressionRelue: true } : {}),
        })

        // ── Phase 3 : données sans lien de cascade avec le compte (jamais un devis ni une facture : il n'y en a aucun) ──

        // En tête : la fiche dépubliée (elle reste après la suppression du compte une fois la migration 20261128b
        // appliquée, déjà dépubliée par la base ; avant elle, elle est déjà partie en cascade et la mise à jour ne touche
        // aucune ligne)
        if (artisanId) await depublierFiche(artisanId)

        // 3a. Messages de booking
        await safeDelete('booking_messages', 'sender_id', userId)

        // 3b. Bookings (en tant que client), avant sa fiche de particulier (bookings.client_id la désigne, sans action)
        await safeDelete('bookings', 'client_id', userId)

        // 3c. Tables de la fiche artisan ou société (fiche lue en phase 1)
        if (artisanId) {
          // Séries fiscales portugaises que désignerait la fiche (celles du compte : 3f)
          await safeDelete('pt_fiscal_series', 'artisan_id', artisanId)

          // Photos artisan
          await safeDelete('artisan_photos', 'artisan_id', artisanId)

          // Disponibilités (availability.artisan_id : la fiche, en cascade d'après le relevé du 28/11/2026 ; effacées ici
          // aussi pour le cas B de la procédure, où la fiche reste) et absences
          await safeDelete('availability', 'artisan_id', artisanId)
          await safeDelete('artisan_absences', 'artisan_id', artisanId)

          // Avis reçus par la fiche, avant ses réservations : ceux qu'écrit /api/reviews (booking_reviews, sans clé vers la
          // fiche) et ceux de reviews (artisan_id vers la fiche, sans action à la suppression)
          await safeDelete('booking_reviews', 'artisan_id', artisanId, tableOuColonneAbsente)
          await safeDelete('reviews', 'artisan_id', artisanId, tableOuColonneAbsente)

          // Bookings (en tant qu'artisan), avant les services : une réservation pointe son service
          await safeDelete('bookings', 'artisan_id', artisanId)

          // Services, après les réservations et avant la fiche
          await safeDelete('services', 'artisan_id', artisanId)

          // Tables qui désignent la fiche sans action à la suppression (relevé de la production du 28/11/2026) : sans
          // elles, la base refuserait d'effacer la fiche. Déclarations sociales, journal anti-fraude du parrainage.
          await safeDelete('declarations_sociales', 'artisan_id', artisanId, tableOuColonneAbsente)
          await safeDelete('referral_risk_log', 'artisan_id', artisanId, tableOuColonneAbsente)

          // Parrainage par lequel la fiche s'est inscrite (referrals.filleul_id, en set null : une fois la fiche effacée,
          // plus rien ne le relie à elle), effacé de ce qui la concerne avant la fiche (décision de Frédéric du
          // 28/11/2026) : son journal anti-fraude (clic, revue ou blocage, écrits au nom du parrain : adresse IP,
          // navigateur), ce que le parrainage a noté de son inscription (adresses IP, dates du clic et de l'inscription,
          // identifiants de paiement) et sa fiche nommée dans le crédit du parrain. Le parrainage reste au parrain, sans
          // rien qui la désigne. Si l'une de ces écritures échoue, la fiche est gardée (dépubliée) : l'effacer viderait
          // filleul_id, et plus rien ne relierait le parrainage à elle ; le support reprend la requête 3 avec la fiche de
          // l'e-mail (207).
          const erreursAvantParrainage = errors.length
          await safeEffacerParLien('referral_risk_log', 'referral_id', 'referrals', 'filleul_id', artisanId)
          await safeViderColonnes('referrals', 'filleul_id', artisanId, TRACES_FILLEUL_PARRAINAGE)
          await safeModifierParLien('credits_log', 'referral_id', 'referrals', 'filleul_id', artisanId, { description: DESCRIPTION_CREDIT_PARRAIN })
          const parrainageEfface = errors.length === erreursAvantParrainage

          // Crédits qu'un filleul a reçus d'un parrainage de la fiche : ils restent au filleul, sans leur lien vers le
          // parrainage, que la fiche efface en cascade
          await safeDetacherParLien('credits_log', 'referral_id', 'referrals', 'parrain_id', artisanId)

          // Filleuls de la fiche : ils gardent leur compte et leur fiche, leur lien vers ce parrain est retiré
          await safeDetacher('profiles_artisan', 'referral_parrain_id', artisanId)

          // Profil artisan, par son identifiant (lu en phase 1 : retrouvé même si son lien au compte a été vidé), sauf si
          // le parrainage par lequel il s'est inscrit garde encore ce qui le concerne (ci-dessus)
          if (parrainageEfface) await safeDelete('profiles_artisan', 'id', artisanId)
        }

        // 3d. Fiche de particulier : d'abord ses avis (reviews.client_id la désigne, sans action), puis la fiche, par son
        // identifiant (en production, id = le compte et user_id vide : relevé du 28/11/2026) et par user_id
        await safeDelete('reviews', 'client_id', userId, tableOuColonneAbsente)
        await safeDelete('profiles_client', 'id', userId)
        await safeDelete('profiles_client', 'user_id', userId)
        // Favoris du particulier (/api/favorites : client_id = le compte ; aucune clé vers la fiche mise en favori dans le
        // relevé de la production du 28/11/2026). En production, client_id est en cascade vers le compte (lecture du
        // 28/11/2026) : ils sont déjà partis avec lui ; la ligne vaut pour une base sans cette clé et pour le cas B.
        await safeDelete('client_favorites', 'client_id', userId)

        // 3e. Syndic tables (si syndic/admin). syndic_signalement_messages n'a aucune colonne qui porte l'identifiant d'un
        // compte (migrations 001 et 039 : auteur est un nom ou une adresse e-mail, et aucun code n'écrit deleted_by) : les
        // messages des signalements du syndic partent en cascade avec eux (signalement_id, relevé du 28/11/2026). Ceux
        // d'un copropriétaire ou d'un locataire (auteur : son nom tiré de la fiche du syndic, ou son e-mail) restent dans
        // le dossier de son syndic, comme ses demandes (demandeur_nom, demandeur_email, demandeur_telephone). Un filtre
        // sur une colonne absente rendrait 42703, donc une fausse alerte au support à chaque suppression.
        await safeDelete('syndic_signalements', 'cabinet_id', userId)
        await safeDelete('syndic_missions', 'cabinet_id', userId)
        await safeDelete('syndic_messages', 'cabinet_id', userId)
        await safeDelete('syndic_planning_events', 'cabinet_id', userId)
        await safeDelete('syndic_notifications', 'syndic_id', userId)
        await safeDelete('syndic_artisans', 'cabinet_id', userId)
        await safeDelete('syndic_immeubles', 'cabinet_id', userId)
        await safeDelete('syndic_team_members', 'cabinet_id', userId)

        // Copropriétaire ou locataire : la fiche de son lot est au syndic et reste, tout accès de son adresse est refermé
        try {
          if (!(await fermerAccesDuCompteSupprime(supabaseAdmin, role, user.email))) errors.push('syndic_coproprios.acces_portail: accès non refermé')
        } catch (e: unknown) {
          errors.push(`syndic_coproprios.acces_portail: ${e instanceof Error ? e.message : String(e)}`)
        }

        // Tokens OAuth et emails analysés
        await safeDelete('syndic_oauth_tokens', 'syndic_id', userId)
        await safeDelete('syndic_emails_analysed', 'syndic_id', userId)

        // 3f. Subscriptions, et notifications (artisan_notifications.artisan_id : le compte, en cascade d'après le relevé
        // du 28/11/2026 ; effacées ici aussi pour le cas B de la procédure, où le compte reste)
        await safeDelete('subscriptions', 'user_id', userId)
        await safeDelete('artisan_notifications', 'artisan_id', userId)
        // Séries fiscales portugaises du compte : /api/portugal-fiscal/series les crée avec artisan_id = le compte (au cas B
        // de la procédure, où le compte reste, elles sont gardées avec la numérotation)
        await safeDelete('pt_fiscal_series', 'artisan_id', userId)

        // 3g. Tracking sessions
        await safeDelete('tracking_sessions', 'artisan_id', userId)

        // 3h. BTP : équipe de la société (company_id n'a aucun lien vers le compte), son journal (pro_team_audit_log :
        // adresse e-mail et rôle de chaque invité, acceptations ; aucune clé, en production comme dans la migration 048 :
        // lecture du 28/11/2026) et charges fixes
        // restantes. Le journal d'une société où un salarié a agi reste à cette société.
        await safeDelete('pro_team_members', 'company_id', userId)
        await safeDelete('pro_team_audit_log', 'company_id', userId)
        await safeDelete('charges_fixes', 'owner_id', userId)

        // ── Phase 4 : fichiers relevés en phase 1 bis, effacés seau par seau, par lots (le compte n'existe plus) ──
        const effacement = await effacerFichiersReleves(supabaseAdmin, releve.releve, budgetStockage)
        const restes = restesFichiers(releve.releve, effacement)

        log.info('Account deletion completed', {
          userId: userId.substring(0, 8),
          deletedTables: deleted.length,
          errors: errors.length,
          deletedFiles: effacement.effaces,
          remainingFiles: restes?.restants ?? 0,
        })

        if (errors.length > 0 || restes) {
          // Le compte est supprimé ; les tables restées en échec et les fichiers restés dans le stockage sont à effacer
          // par le support (docs/conformite/sentry-alerts.md, alerte 8), qui l'apprend par l'e-mail de prevenirSupport,
          // attendu avant la réponse. Le journal d'erreur garde le même contexte (ligne JSON du Worker) ; l'objet Error
          // (sans donnée personnelle) fait aussi partir l'alerte Sentry de lib/logger.ts, que le Worker ne sait pas
          // envoyer aujourd'hui. Contexte : identifiants complets du compte et de sa fiche (une fois le compte supprimé,
          // plus rien d'autre ne relie à lui les lignes et les fichiers restés), noms des tables et, s'il en reste, les
          // fichiers (seau/chemin, colonnes, dossiers, sessions de suivi), jamais l'adresse e-mail ni le nom du compte.
          // À plat (journal de restesFichiers étalé) : une liste de chaînes par clé, que Sentry garderait entière et
          // lisible (tests/api/user-delete-account-sentry.test.ts).
          const tables = errors.map((e) => e.split(':')[0])
          log.error('Compte supprimé, données restantes non effacées', {
            userId: userId.substring(0, 8),
            ...identifiants,
            tables,
            ...restes?.journal,
          }, new Error('Suppression de compte RGPD incomplète'))
          await prevenirSupport({ ...identifiants, supprimeLe, tables, fichiers: restes?.journal })
          return {
            statut: 207,
            corps: {
              success: false,
              message: 'Compte supprimé ; certaines données n’ont pas pu être effacées (suppression partielle)',
              deleted,
              errors,
              deleted_files: effacement.effaces,
              fichiers_restants: restes?.restants ?? 0,
            },
          }
        }

        return {
          statut: 200,
          corps: {
            success: true,
            // Même réserve que rgpd.deleteDesc et la page publique : le journal de sécurité reste (1 an).
            message: 'Votre compte et vos données personnelles ont été supprimés (RGPD art. 17), sauf ce que la loi ou la sécurité du service obligent à garder',
            deleted_at: new Date().toISOString(),
            deleted_tables: deleted.length,
            deleted_files: effacement.effaces,
          },
        }
      } catch (err: unknown) {
        log.error('Account deletion failed', { userId: userId.substring(0, 8) }, err instanceof Error ? err : new Error(String(err)))
        // Erreur après la suppression du compte (phases 3 et 4) : ce qui reste n'est pas connu, le support le recherche.
        await prevenirSupport({ ...identifiants, supprimeLe, tables: errors.map((e) => e.split(':')[0]), erreurInattendue: true })
        return { statut: 500, corps: { error: 'Erreur serveur' } }
      }
    })()
    confierAuWorker(fin)
    const { statut, corps } = await fin
    return NextResponse.json(corps, { status: statut })

  } catch (err: unknown) {
    // Erreur avant la suppression du compte, ou exception de sa suppression avec le compte relu présent : rien n'est
    // effacé, aucun signalement.
    log.error('Account deletion failed', { userId: userId.substring(0, 8) }, err instanceof Error ? err : new Error(String(err)))
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
