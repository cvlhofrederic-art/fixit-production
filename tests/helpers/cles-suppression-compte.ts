// tests/helpers/cles-suppression-compte.ts
//
// Clés étrangères qui comptent pour la suppression d'un compte (DELETE /api/user/delete-account, page publique
// components/legal/SuppressionCompte.tsx, procédure du support docs/conformite/sentry-alerts.md, « Suppression faite à
// la main ») : relevé de la production du 28/11/2026, fait en lecture seule (pg_constraint) par la session principale et
// recopié ici tel quel. Le schéma de production diffère des migrations du dépôt : c'est ce relevé qui fait foi. Seuls
// des noms de tables, de colonnes et d'actions à la suppression : aucune donnée.
// Relevé en entier : clés vers public.profiles_artisan ; clés vers auth.users hors du schéma auth (aucune action et
// restrict en entier, set null : 10 des 11 nommées, cascade : 6 des 82 nommées) ; quelques autres clés.

export type ActionSuppression = 'cascade' | 'restrict' | 'aucune action' | 'set null'

export interface CleEtrangere {
  /** Table qui porte la clé. */
  table: string
  colonne: string
  /** Table désignée (`auth.users` pour le compte). */
  cible: string
  action: ActionSuppression
}

const cles = (cible: string, action: ActionSuppression, colonnes: readonly string[]): CleEtrangere[] => colonnes.map((nom) => {
  const [table, colonne] = nom.split('.')
  return { table, colonne, cible, action }
})

/** Relevé de la production du 28/11/2026 (lecture seule). */
export const CLES_PRODUCTION_28_11_2026: readonly CleEtrangere[] = [
  // Vers public.profiles_artisan (la fiche).
  ...cles('profiles_artisan', 'aucune action', [
    'bookings.artisan_id', 'declarations_sociales.artisan_id', 'profiles_artisan.referral_parrain_id',
    'referral_risk_log.artisan_id', 'reviews.artisan_id',
  ]),
  ...cles('profiles_artisan', 'cascade', [
    'availability.artisan_id', 'credits_log.artisan_id', 'marches_candidatures.artisan_id', 'photos.artisan_id',
    'referrals.parrain_id', 'services.artisan_id',
  ]),
  ...cles('profiles_artisan', 'restrict', ['devis.artisan_id', 'factures.artisan_id']),
  ...cles('profiles_artisan', 'set null', ['referrals.filleul_id']),
  // Vers auth.users (le compte), hors du schéma auth.
  ...cles('auth.users', 'aucune action', [
    'booking_reviews.client_id', 'charges_fixes.owner_id', 'conversation_messages.sender_id', 'devis.artisan_user_id',
    'factures.artisan_user_id', 'marches.publisher_user_id', 'marches_candidatures.artisan_user_id', 'rapports_btp.owner_id',
    'ref_taux.updated_by', 'ref_taux_audit.modifie_par', 'syndic_documents.uploaded_by',
    'syndic_emails_analysed.response_approved_by', 'syndic_pdf_generated.generated_by', 'syndic_pdf_templates.created_by',
  ]),
  ...cles('auth.users', 'restrict', [
    'dc4_btp.owner_id', 'depenses_btp.owner_id', 'doc_sequences.artisan_user_id', 'pointages_btp.owner_id',
    'retenues_btp.owner_id', 'situations_btp.owner_id',
  ]),
  ...cles('auth.users', 'set null', [
    'analytics_events.user_id', 'audit_logs.user_id', 'data_requests.user_id', 'devis.cancelled_by_user_id',
    'documents_audit_log.user_id', 'factures.cancelled_by_user_id', 'signalements_qr_gestionnaires.user_id',
    'syndic_alertes.created_by', 'syndic_alertes.resolved_by', 'syndic_automations.created_by',
  ]),
  ...cles('auth.users', 'cascade', [
    'artisan_notifications.artisan_id', 'chantiers_btp.owner_id', 'conversations.artisan_id', 'conversations.contact_id',
    'factures_recues.artisan_user_id', 'profiles_client.user_id',
  ]),
  // Autres clés relevées.
  ...cles('profiles_client', 'aucune action', ['bookings.client_id', 'reviews.client_id']),
  ...cles('services', 'aucune action', ['bookings.service_id']),
  ...cles('bookings', 'cascade', ['reviews.booking_id']),
  ...cles('conversations', 'cascade', ['conversation_messages.conversation_id']),
  ...cles('chantiers_btp', 'aucune action', ['rapports_btp.chantier_id']),
  ...cles('referrals', 'cascade', ['referral_risk_log.referral_id']),
]

/** Nombre de clés vers auth.users (hors du schéma auth) par action, relevé du 28/11/2026. */
export const NOMBRE_CLES_COMPTE_28_11_2026: Readonly<Record<ActionSuppression, number>> = {
  'aucune action': 14, restrict: 6, 'set null': 11, cascade: 82,
}

/**
 * Clés des migrations du dépôt vers les chantiers et les séries fiscales portugaises, que le relevé du 28/11/2026 ne
 * couvre pas (à relever en production par la requête 4 bis de la procédure, sur public.chantiers_btp et
 * public.pt_fiscal_series) : sans action à la suppression (REFERENCES sans ON DELETE), ou en set null (029).
 */
export const CLES_MIGRATIONS_A_RELEVER: readonly CleEtrangere[] = [
  ...cles('chantiers_btp', 'aucune action', ['devis.chantier_id', 'factures.chantier_id']), // 060_interconnexion_rentabilite.sql
  ...cles('chantiers_btp', 'aucune action', ['situations_btp.chantier_id', 'retenues_btp.chantier_id', 'dc4_btp.chantier_id']), // 061_chantier_fk_interconnection.sql
  ...cles('chantiers_btp', 'set null', ['depenses_btp.chantier_id', 'pointages_btp.chantier_id']), // 029_btp_data_migration.sql
  ...cles('pt_fiscal_series', 'aucune action', ['pt_fiscal_documents.series_id']), // 040_portugal_fiscal.sql
]

/**
 * Clés vers le compte dont le relevé du 28/11/2026 ne donne pas l'action (il ne nomme que 6 des 82 clés en cascade et
 * 10 des 11 en set null), et qui décident du succès de « Delete user » comme de deleteUser dans la route : si la fiche,
 * ou la fiche de particulier, part en cascade avec le compte, ce qui la désigne sans action (réservations, avis,
 * déclarations sociales, filleuls) fait refuser la suppression du compte. Actions supposées : celle que déclare la
 * migration 052 (profiles_artisan.user_id en cascade) ; pour profiles_client.id, la forme courante d'un profil de
 * Supabase (id vers auth.users, en cascade), qu'aucune migration ne déclare. À relever en production (requête 4 de la
 * procédure) ; les tests jouent la procédure avec et sans chacune.
 */
export const CLES_COMPTE_A_RELEVER: readonly CleEtrangere[] = [
  ...cles('auth.users', 'cascade', ['profiles_artisan.user_id']), // 052_baseline_missing_tables.sql
  ...cles('auth.users', 'cascade', ['profiles_client.id']),
]

/** Une clé qui retient la ligne qu'elle désigne : la base refuse de l'effacer tant que la clé la désigne. */
export const retient = (cle: CleEtrangere): boolean => cle.action === 'restrict' || cle.action === 'aucune action'
