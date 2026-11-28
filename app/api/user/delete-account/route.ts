import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { refusEffacementGestionnaireQr } from '@/lib/aj-signalement/serveur-compte'
import { lireParValeursQr, lirePagesQr, tableAbsenteQr } from '@/lib/aj-signalement/serveur'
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
 * Le relevé des fichiers du compte a échoué (stockage indisponible) : rien n'a été effacé, et un nouvel essai a des
 * chances d'aboutir, d'où le statut 503 plutôt que le 500 de suppression_impossible (que réessayer ne change pas).
 */
const MESSAGE_FICHIERS_NON_VERIFIES =
  'Vos fichiers n’ont pas pu être vérifiés et aucune donnée n’a été effacée : réessayez dans quelques minutes ou contactez le support.'

/** Clés de la sauvegarde du stockage du navigateur (user_storage) qui portent des devis et des factures, brouillons compris. */
const PREFIXES_DOCUMENTS_STOCKAGE = ['fixit_documents_', 'fixit_drafts_']

/** Une valeur vide (liste vide, texte vide) ne porte aucun document ; toute autre valeur, par prudence, en porte. */
function porteDesDocuments(valeur: unknown): boolean {
  if (valeur === null || valeur === undefined) return false
  if (Array.isArray(valeur)) return valeur.length > 0
  if (typeof valeur === 'string') return !['', '[]'].includes(valeur.trim())
  return true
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
// base : si une référence restante l'en empêche, rien n'est effacé (jamais un compte à moitié vidé) ; ses données sans
// lien de cascade (fiche, réservations, tables syndic, équipe d'une société BTP…) sont effacées ensuite, puis ses
// fichiers relevés ; un échec à ce stade, ou un fichier qui reste (lot refusé, plafond d'appels, fichier ancien hors des
// dossiers du compte, à vérifier avant effacement), rend 207. Le support en est prévenu par un e-mail envoyé AVANT la
// réponse, avec de quoi agir (lib/suppression-compte-signalement.ts ; docs/conformite/sentry-alerts.md, alerte 8) ; même
// e-mail après une erreur inattendue survenue une fois le compte supprimé. L'alerte du journal d'erreur (Sentry) part
// aussi, mais le SDK serveur de Sentry ne sait pas envoyer depuis le Worker (node:https d'unenv) : elle ne suffit pas.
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

  // AJ Signalement (PR 2, SPEC § 2.10) : le compte d'un gestionnaire d'un cabinet client est géré par son employeur
  // (responsable de traitement) : refus AVANT toute suppression (403 demande_au_cabinet), la demande est transmise au
  // super admin. Tout autre compte : null, parcours inchangé (y compris avant les migrations d'AJ Signalement).
  const refusGestionnaire = await refusEffacementGestionnaireQr(user)
  if (refusGestionnaire) return refusGestionnaire

  const userId = user.id
  const errors: string[] = []
  const deleted: string[] = []
  // Compte supprimé (phase 2 passée) : ce qui reste ensuite à effacer est signalé au support, erreur inattendue comprise.
  let compteSupprime: Pick<SignalementSuppression, 'compte' | 'fiche' | 'societe' | 'supprimeLe'> | null = null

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

  // Helper : supprime de manière sécurisée et log le résultat. Une table absente de la base (migration non appliquée)
  // ne contient rien : ce n'est pas un échec (sinon chaque suppression finirait en 207 et l'alerte perdrait son sens).
  const safeDelete = async (table: string, column: string, id: string) => {
    try {
      const { error } = await supabaseAdmin.from(table).delete().eq(column, id)
      if (!error) {
        deleted.push(table)
      } else if (!tableAbsenteQr(error)) {
        errors.push(`${table}: ${error.message}`)
      }
    } catch (e: unknown) {
      errors.push(`${table}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  try {
    // ── Phase 1 : lecture seule, AVANT toute suppression ──
    // '*' : les colonnes de fichiers de la fiche servent au relevé (phase 1 bis), sans échouer sur une colonne absente
    // du schéma de production (id_document_verso_url, portfolio_photos).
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
    // restante l'en empêche (charges fixes, candidatures…), rien n'est effacé.
    const { error: authErr } = await supabaseAdmin.auth.admin.deleteUser(userId)
    if (authErr) {
      log.warn('Suppression du compte refusée par la base : aucune donnée effacée', { userId: userId.substring(0, 8), status: authErr.status })
      return NextResponse.json({ error: MESSAGE_SUPPRESSION_IMPOSSIBLE, code: 'suppression_impossible' }, { status: 500 })
    }
    deleted.push('auth.users')
    const identifiants = {
      compte: userId,
      fiche: artisanId,
      // Salarié d'une société : le compte du gérant, dont les fiches désignent ce qui reste à la société (requête 1 de
      // la procédure du support) ; plus rien d'autre ne le relie au compte supprimé.
      ...(sousCompteSociete ? { societe: String(rattachement) } : {}),
    }
    const supprimeLe = new Date()
    compteSupprime = { ...identifiants, supprimeLe }

    // ── Phase 3 : données sans lien de cascade avec le compte (jamais un devis ni une facture : il n'y en a aucun) ──

    // 3a. Messages de booking
    await safeDelete('booking_messages', 'sender_id', userId)

    // 3b. Bookings (en tant que client)
    await safeDelete('bookings', 'client_id', userId)

    // 3c. Tables de la fiche artisan ou société (fiche lue en phase 1)
    if (artisanId) {
      await safeDelete('pt_fiscal_series', 'artisan_id', artisanId)

      // Photos artisan
      await safeDelete('artisan_photos', 'artisan_id', artisanId)

      // Disponibilité et absences
      await safeDelete('availability_services', 'artisan_id', artisanId)
      await safeDelete('artisan_absences', 'artisan_id', artisanId)
      await safeDelete('artisan_notifications', 'artisan_id', artisanId)

      // Bookings (en tant qu'artisan), avant les services : une réservation pointe son service
      await safeDelete('bookings', 'artisan_id', artisanId)

      // Services, après les réservations et avant la fiche
      await safeDelete('services', 'artisan_id', artisanId)

      // Profil artisan, par son identifiant (lu en phase 1 : retrouvé même si son lien au compte a été vidé)
      await safeDelete('profiles_artisan', 'id', artisanId)
    }

    // 3d. Profil client
    await safeDelete('profiles_client', 'user_id', userId)

    // 3e. Syndic tables (si syndic/admin)
    // Supprimer d'abord les tables dépendantes
    await safeDelete('syndic_signalement_messages', 'syndic_id', userId)
    await safeDelete('syndic_signalements', 'cabinet_id', userId)
    await safeDelete('syndic_missions', 'cabinet_id', userId)
    await safeDelete('syndic_messages', 'cabinet_id', userId)
    await safeDelete('syndic_planning_events', 'cabinet_id', userId)
    await safeDelete('syndic_notifications', 'syndic_id', userId)
    await safeDelete('syndic_artisans', 'cabinet_id', userId)
    await safeDelete('syndic_immeubles', 'cabinet_id', userId)
    await safeDelete('syndic_team_members', 'cabinet_id', userId)

    // Tokens OAuth et emails analysés
    await safeDelete('syndic_oauth_tokens', 'syndic_id', userId)
    await safeDelete('syndic_emails_analysed', 'syndic_id', userId)

    // 3f. Subscriptions
    await safeDelete('subscriptions', 'user_id', userId)

    // 3g. Tracking sessions
    await safeDelete('tracking_sessions', 'artisan_id', userId)

    // 3h. BTP : équipe de la société (company_id n'a aucun lien vers le compte) et charges fixes restantes
    await safeDelete('pro_team_members', 'company_id', userId)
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
      // Le compte est supprimé ; les tables restées en échec et les fichiers restés dans le stockage sont à effacer par
      // le support (docs/conformite/sentry-alerts.md, alerte 8), qui l'apprend par l'e-mail de prevenirSupport, attendu
      // avant la réponse. Le journal d'erreur garde le même contexte (ligne JSON du Worker) ; l'objet Error (sans donnée
      // personnelle) fait aussi partir l'alerte Sentry de lib/logger.ts, que le Worker ne sait pas envoyer aujourd'hui.
      // Contexte : identifiants complets du compte et de sa fiche (une fois le compte supprimé, plus rien d'autre ne
      // relie à lui les lignes et les fichiers restés), noms des tables et, s'il en reste, les fichiers (seau/chemin,
      // colonnes, dossiers, sessions de suivi), jamais l'adresse e-mail ni le nom du compte. À plat (journal de
      // restesFichiers étalé) : une liste de chaînes par clé, que Sentry garderait entière et lisible
      // (tests/api/user-delete-account-sentry.test.ts).
      const tables = errors.map((e) => e.split(':')[0])
      log.error('Compte supprimé, données restantes non effacées', {
        userId: userId.substring(0, 8),
        ...identifiants,
        tables,
        ...restes?.journal,
      }, new Error('Suppression de compte RGPD incomplète'))
      await prevenirSupport({ ...identifiants, supprimeLe, tables, fichiers: restes?.journal })
      return NextResponse.json({
        success: false,
        message: 'Compte supprimé ; certaines données n’ont pas pu être effacées (suppression partielle)',
        deleted,
        errors,
        deleted_files: effacement.effaces,
        fichiers_restants: restes?.restants ?? 0,
      }, { status: 207 })
    }

    return NextResponse.json({
      success: true,
      // Même réserve que rgpd.deleteDesc et la page publique : le journal de sécurité reste (1 an).
      message: 'Votre compte et vos données personnelles ont été supprimés (RGPD art. 17), sauf ce que la loi ou la sécurité du service obligent à garder',
      deleted_at: new Date().toISOString(),
      deleted_tables: deleted.length,
      deleted_files: effacement.effaces,
    })

  } catch (err: unknown) {
    log.error('Account deletion failed', { userId: userId.substring(0, 8) }, err instanceof Error ? err : new Error(String(err)))
    // Erreur après la suppression du compte (phases 3 et 4) : ce qui reste n'est pas connu, le support le recherche.
    if (compteSupprime) {
      await prevenirSupport({ ...compteSupprime, tables: errors.map((e) => e.split(':')[0]), erreurInattendue: true })
    }
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
