// tests/helpers/cles-suppression-compte.ts
//
// Clés étrangères qui comptent pour la suppression d'un compte (DELETE /api/user/delete-account, page publique
// components/legal/SuppressionCompte.tsx, procédure du support docs/conformite/sentry-alerts.md, « Suppression faite à
// la main ») : relevés de la production du 28/11/2026, faits en lecture seule (pg_constraint, pg_attribute) par la session
// principale et recopiés ici tels quels. Le schéma de production diffère des migrations du dépôt : ce sont ces relevés
// qui font foi. Seuls des noms de tables, de colonnes et d'actions à la suppression : aucune donnée.
// Relevés en entier : clés vers public.profiles_artisan (14) ; clés vers auth.users hors du schéma auth (aucune action et
// restrict en entier ; set null : 10 des 11 nommées ; cascade : 7 des 82 nommées, dont celle de la fiche) ; clés vers
// bookings, services, referrals, conversations, profiles_client, chantiers_btp et pt_fiscal_series (aucune) ; chaîne
// des signalements de syndic ; fermeture des cascades depuis auth.users (FERMETURE_CASCADES_28_11_2026).
// Après la migration supabase/migrations/20261128b_profiles_artisan_user_id_set_null.sql : CLES_APRES_MIGRATION_20261128B.

export type ActionSuppression = 'cascade' | 'restrict' | 'aucune action' | 'set null'

export interface CleEtrangere {
  /** Table qui porte la clé. */
  table: string
  colonne: string
  /** Table désignée (`auth.users` pour le compte). */
  cible: string
  action: ActionSuppression
  /** Colonne NOT NULL (true) ou nullable (false), quand le relevé le dit ; absent : non relevé. */
  nonNulle?: boolean
}

/** Colonne NOT NULL (« nn » du relevé). */
const NN = { nonNulle: true } as const
/** Colonne nullable, dite telle par le relevé. */
const NULLABLE = { nonNulle: false } as const

const cles = (
  cible: string,
  action: ActionSuppression,
  colonnes: readonly string[],
  nullite: Readonly<Record<string, typeof NN | typeof NULLABLE>> = {},
): CleEtrangere[] => colonnes.map((nom) => {
  const [table, colonne] = nom.split('.')
  return { table, colonne, cible, action, ...nullite[nom] }
})

/** Relevé de la production du 28/11/2026 (lecture seule). */
export const CLES_PRODUCTION_28_11_2026: readonly CleEtrangere[] = [
  // Vers public.profiles_artisan (la fiche) : les 14.
  ...cles('profiles_artisan', 'aucune action', [
    'bookings.artisan_id', 'declarations_sociales.artisan_id', 'profiles_artisan.referral_parrain_id',
    'referral_risk_log.artisan_id', 'reviews.artisan_id',
  ], {
    'bookings.artisan_id': NULLABLE, 'declarations_sociales.artisan_id': NN, 'referral_risk_log.artisan_id': NULLABLE,
    'reviews.artisan_id': NULLABLE,
  }),
  ...cles('profiles_artisan', 'cascade', [
    'availability.artisan_id', 'credits_log.artisan_id', 'marches_candidatures.artisan_id', 'photos.artisan_id',
    'referrals.parrain_id', 'services.artisan_id',
  ], { 'credits_log.artisan_id': NN, 'marches_candidatures.artisan_id': NN, 'referrals.parrain_id': NN }),
  ...cles('profiles_artisan', 'restrict', ['devis.artisan_id', 'factures.artisan_id'], {
    'devis.artisan_id': NN, 'factures.artisan_id': NN,
  }),
  ...cles('profiles_artisan', 'set null', ['referrals.filleul_id']),
  // Vers auth.users (le compte), hors du schéma auth.
  ...cles('auth.users', 'aucune action', [
    'booking_reviews.client_id', 'charges_fixes.owner_id', 'conversation_messages.sender_id', 'devis.artisan_user_id',
    'factures.artisan_user_id', 'marches.publisher_user_id', 'marches_candidatures.artisan_user_id', 'rapports_btp.owner_id',
    'ref_taux.updated_by', 'ref_taux_audit.modifie_par', 'syndic_documents.uploaded_by',
    'syndic_emails_analysed.response_approved_by', 'syndic_pdf_generated.generated_by', 'syndic_pdf_templates.created_by',
  ], { 'booking_reviews.client_id': NN, 'conversation_messages.sender_id': NN, 'rapports_btp.owner_id': NN }),
  ...cles('auth.users', 'restrict', [
    'dc4_btp.owner_id', 'depenses_btp.owner_id', 'doc_sequences.artisan_user_id', 'pointages_btp.owner_id',
    'retenues_btp.owner_id', 'situations_btp.owner_id',
  ]),
  ...cles('auth.users', 'set null', [
    'analytics_events.user_id', 'audit_logs.user_id', 'data_requests.user_id', 'devis.cancelled_by_user_id',
    'documents_audit_log.user_id', 'factures.cancelled_by_user_id', 'signalements_qr_gestionnaires.user_id',
    'syndic_alertes.created_by', 'syndic_alertes.resolved_by', 'syndic_automations.created_by',
  ]),
  // La seule clé de la fiche vers le compte, en cascade (colonne nullable) ; la seule de la fiche de particulier vers le
  // compte, en cascade elle aussi : aucune clé sur profiles_client.id.
  ...cles('auth.users', 'cascade', [
    'artisan_notifications.artisan_id', 'chantiers_btp.owner_id', 'conversations.artisan_id', 'conversations.contact_id',
    'factures_recues.artisan_user_id', 'profiles_artisan.user_id', 'profiles_client.user_id',
  ], { 'profiles_artisan.user_id': NULLABLE, 'profiles_client.user_id': NULLABLE }),
  // Vers les réservations, les services, les parrainages, les conversations et les fiches de particulier.
  ...cles('bookings', 'cascade', ['booking_messages.booking_id', 'reviews.booking_id'], { 'booking_messages.booking_id': NN }),
  ...cles('services', 'aucune action', ['bookings.service_id']),
  ...cles('services', 'cascade', ['service_etapes.service_id'], { 'service_etapes.service_id': NN }),
  ...cles('referrals', 'aucune action', ['credits_log.referral_id']),
  ...cles('referrals', 'cascade', ['referral_risk_log.referral_id'], { 'referral_risk_log.referral_id': NN }),
  ...cles('conversations', 'cascade', ['conversation_messages.conversation_id'], { 'conversation_messages.conversation_id': NN }),
  ...cles('profiles_client', 'aucune action', ['bookings.client_id', 'reviews.client_id']),
  // Vers les chantiers (les 9). Vers pt_fiscal_series : aucune clé (pt_fiscal_documents.series_id n'en a pas).
  ...cles('chantiers_btp', 'aucune action', [
    'dc4_btp.chantier_id', 'devis.chantier_id', 'factures.chantier_id', 'rapports_btp.chantier_id', 'retenues_btp.chantier_id',
    'situations_btp.chantier_id',
  ]),
  ...cles('chantiers_btp', 'set null', ['depenses_btp.chantier_id', 'equipes_btp.chantier_id', 'pointages_btp.chantier_id']),
  // Signalements de syndic (comptes syndic seulement, fermés à la suppression en ligne : décision C16).
  ...cles('syndic_cabinets', 'cascade', ['syndic_signalements.cabinet_id'], { 'syndic_signalements.cabinet_id': NN }),
  ...cles('syndic_signalements', 'aucune action', ['syndic_missions.signalement_id']),
  ...cles('syndic_signalements', 'cascade', ['syndic_signalement_messages.signalement_id']),
]

/** Nombre de clés vers auth.users (hors du schéma auth) par action, relevé du 28/11/2026. */
export const NOMBRE_CLES_COMPTE_28_11_2026: Readonly<Record<ActionSuppression, number>> = {
  'aucune action': 14, restrict: 6, 'set null': 11, cascade: 82,
}

/** Colonnes de public.chantiers_btp en production, relevé du 28/11/2026 (25, dans l'ordre du relevé). */
export const COLONNES_CHANTIERS_BTP_PRODUCTION: readonly string[] = [
  'id', 'owner_id', 'titre', 'client', 'adresse', 'latitude', 'longitude', 'geo_rayon_m', 'date_debut', 'date_fin', 'budget',
  'statut', 'description', 'equipe', 'created_at', 'updated_at', 'marge_prevue_pct', 'tva_taux', 'montant_facture',
  'acompte_recu', 'penalite_retard_jour', 'ville', 'code_postal', 'sous_taches', 'membres_ids',
]

/** La clé que change la migration 20261128b : profiles_artisan.user_id vers le compte. */
export const CLE_FICHE_VERS_COMPTE = { table: 'profiles_artisan', colonne: 'user_id', cible: 'auth.users' } as const

const estCleFicheVersCompte = (c: CleEtrangere) =>
  c.table === CLE_FICHE_VERS_COMPTE.table && c.colonne === CLE_FICHE_VERS_COMPTE.colonne && c.cible === CLE_FICHE_VERS_COMPTE.cible

/**
 * Clés de la production une fois appliquée la migration 20261128b_profiles_artisan_user_id_set_null.sql : le relevé du
 * 28/11/2026, avec profiles_artisan.user_id en set null (et rien d'autre de changé ; la colonne y est déjà nullable).
 */
export const CLES_APRES_MIGRATION_20261128B: readonly CleEtrangere[] = CLES_PRODUCTION_28_11_2026
  .map((c) => (estCleFicheVersCompte(c) ? { ...c, action: 'set null' as const } : c))

/** Une clé qui retient la ligne qu'elle désigne : la base refuse de l'effacer tant que la clé la désigne. */
export const retient = (cle: CleEtrangere): boolean => cle.action === 'restrict' || cle.action === 'aucune action'

/** « table.colonne » d'une clé. */
export const nomCle = (cle: Pick<CleEtrangere, 'table' | 'colonne'>): string => `${cle.table}.${cle.colonne}`

/** Clé du relevé désignée par « table.colonne » et sa cible ; lève si le relevé ne l'a pas. */
function cleDuReleve(nom: string, cible: string): CleEtrangere {
  const cle = CLES_PRODUCTION_28_11_2026.find((c) => nomCle(c) === nom && c.cible === cible)
  if (!cle) throw new Error(`Clé absente du relevé du 28/11/2026 : ${nom} → ${cible}`)
  return cle
}

/**
 * Fermeture des cascades depuis auth.users, relevé de la production du 28/11/2026 (lecture seule) : tables que la
 * suppression d'un compte efface en cascade, et clés sans action ou en restrict qui visent l'une d'elles (la base refuse
 * alors la suppression du compte : « Delete user » comme deleteUser de la route).
 */
export const FERMETURE_CASCADES_28_11_2026 = {
  /** Tables effacées en cascade avec un compte : avant la migration 20261128b, et après (fiche en set null). */
  tablesEffaceesEnCascade: { avant: 115, apres: 104 },
  /** Toujours bloquantes, même après la migration 20261128b. */
  bloquantesApres: [
    ...[
      'booking_reviews.client_id', 'charges_fixes.owner_id', 'conversation_messages.sender_id', 'dc4_btp.owner_id',
      'depenses_btp.owner_id', 'devis.artisan_user_id', 'doc_sequences.artisan_user_id', 'factures.artisan_user_id',
      'marches.publisher_user_id', 'marches_candidatures.artisan_user_id', 'pointages_btp.owner_id', 'rapports_btp.owner_id',
      'ref_taux.updated_by', 'ref_taux_audit.modifie_par', 'retenues_btp.owner_id', 'situations_btp.owner_id',
      'syndic_documents.uploaded_by', 'syndic_emails_analysed.response_approved_by', 'syndic_pdf_generated.generated_by',
      'syndic_pdf_templates.created_by',
    ].map((nom) => cleDuReleve(nom, 'auth.users')),
    ...['dc4_btp', 'devis', 'factures', 'rapports_btp', 'retenues_btp', 'situations_btp']
      .map((table) => cleDuReleve(`${table}.chantier_id`, 'chantiers_btp')),
    // profiles_client n'est effacée en cascade que si user_id est rempli : en production, les 5 fiches ont user_id vide
    // et /api/bookings les crée par id seul.
    ...['bookings.client_id', 'reviews.client_id'].map((nom) => cleDuReleve(nom, 'profiles_client')),
    // Comptes syndic seulement.
    cleDuReleve('syndic_missions.signalement_id', 'syndic_signalements'),
  ] as readonly CleEtrangere[],
  /** Bloquantes seulement avant la migration 20261128b, à cause de la cascade de la fiche (profiles_artisan.user_id). */
  bloquantesAvantSeulement: [
    ...[
      'bookings.artisan_id', 'declarations_sociales.artisan_id', 'devis.artisan_id', 'factures.artisan_id',
      'profiles_artisan.referral_parrain_id', 'referral_risk_log.artisan_id', 'reviews.artisan_id',
    ].map((nom) => cleDuReleve(nom, 'profiles_artisan')),
    cleDuReleve('credits_log.referral_id', 'referrals'),
    cleDuReleve('bookings.service_id', 'services'),
  ] as readonly CleEtrangere[],
} as const

/**
 * Tables effacées en cascade depuis `depart`, d'après des clés : la fermeture de la cascade (le départ compris). Seules les
 * clés données comptent : sur le relevé, une partie seulement des 82 clés en cascade vers le compte est nommée.
 */
export function fermetureCascade(clesConnues: readonly CleEtrangere[], depart: string): Set<string> {
  const atteintes = new Set([depart])
  let ajout = true
  while (ajout) {
    ajout = false
    for (const c of clesConnues) {
      if (c.action === 'cascade' && atteintes.has(c.cible) && !atteintes.has(c.table)) {
        atteintes.add(c.table)
        ajout = true
      }
    }
  }
  return atteintes
}
