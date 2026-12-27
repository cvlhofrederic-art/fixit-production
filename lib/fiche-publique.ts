// Colonnes de profiles_artisan que les pages publiques lisent avec la clé publique du site (rôle anon) : fiche
// (/fr/artisan, /fr/societe, /pt/profissional, /pt/empresa), recherche, réservation, confirmation, métadonnées et
// JSON-LD des fiches, sitemap. Chaque page ne lit plus que les colonnes qu'elle affiche, jamais `select('*')`.
//
// Uniquement des colonnes présentes en production (relevé du 31/10/2026, repris dans
// tests/helpers/colonnes-profiles-artisan.ts) : une seule colonne absente fait échouer toute la lecture (PostgREST
// 42703). portfolio_photos et city, que la fiche sait afficher, n'existent pas en production : la fiche les recevait
// déjà vides, elles restent hors liste.
//
// email et phone : affichés sur la carte de visite de la fiche publique, donc dans la liste tant que la fiche les
// montre (les retirer de la fiche est une décision de produit, pas un correctif).
//
// COLONNES_LECTURE_ANONYME est ce que la migration 20261115_profiles_artisan_lecture_anonyme.sql laisse lire au rôle
// anon : une nouvelle lecture publique doit s'y limiter, ou la migration doit être complétée avant son déploiement.
//
// Les sélections sont écrites en toutes lettres : supabase-js ne type le résultat que d'une chaîne littérale.

/** Fiche publique (app/fr/artisan/[id]/page.tsx, partagée par les quatre adresses de fiche). */
export const SELECT_FICHE_PUBLIQUE = 'id, slug, company_name, bio, categories, legal_form, language, siret, naf_code, naf_label, company_address, company_city, company_postal_code, phone, email, profile_photo_url, rating_avg, rating_count, verified, zone_radius_km, intervention_zones'

/** Recherche (app/fr/recherche/page.tsx) : carte d'un pro, distance, zones, fiche d'annuaire sans compte. */
export const SELECT_RECHERCHE_PUBLIQUE = 'id, user_id, slug, company_name, bio, categories, hourly_rate, rating_avg, rating_count, verified, active, zone_radius_km, profile_photo_url, latitude, longitude, legal_form, intervention_zones, company_city, company_postal_code, phone, language, services(*)'

/** Réservation (app/fr/reserver/page.tsx) : nom du pro, et de quoi lire ses prix TVA comprise (lib/prix-client.ts). */
export const SELECT_RESERVATION_PUBLIQUE = 'id, company_name, legal_form, language'

/** Confirmation de réservation (app/(commun)/confirmation/page.tsx) : nom, métiers, note. */
export const SELECT_CONFIRMATION_PUBLIQUE = 'id, company_name, categories, rating_avg, rating_count'

/**
 * Conditions d'intervention (délai de visite, visite payante, début des travaux, rapport pour l'assurance) de la
 * recherche et de la fiche publique, lues à part de la fiche par lib/conditions-intervention-lecture.ts : la colonne
 * n'existe qu'après la migration 20261128q, et sa lecture en échec ne doit jamais faire tomber la fiche ni la liste.
 */
export const SELECT_CONDITIONS_PUBLIQUES = 'id, conditions_intervention'

/** Colonnes de profiles_artisan d'une sélection (les tables jointes, comme services(*), sont écartées). */
export function colonnesSelection(selection: string): string[] {
  return selection.split(',').map((c) => c.trim()).filter((c) => c && !c.includes('('))
}

export const COLONNES_FICHE_PUBLIQUE = colonnesSelection(SELECT_FICHE_PUBLIQUE)
export const COLONNES_RECHERCHE_PUBLIQUE = colonnesSelection(SELECT_RECHERCHE_PUBLIQUE)
export const COLONNES_RESERVATION_PUBLIQUE = colonnesSelection(SELECT_RESERVATION_PUBLIQUE)
export const COLONNES_CONFIRMATION_PUBLIQUE = colonnesSelection(SELECT_CONFIRMATION_PUBLIQUE)
export const COLONNES_CONDITIONS_PUBLIQUES = colonnesSelection(SELECT_CONDITIONS_PUBLIQUES)

/**
 * Propre fiche du compte connecté, lue avec la session du navigateur (rôle authenticated) par le tableau de bord pro
 * (app/(commun)/pro/dashboard) et l'espace mobile (app/(commun)/pro/mobile) : toutes les colonnes de production sauf
 * les 34 que la migration 20261219_profiles_artisan_lecture_comptes.sql retire aux comptes connectés (pièces
 * justificatives, données extraites ou chiffrées, paiement, contrôles d'identité, parrainage, réglages fiscaux,
 * abonnement, dernière connexion). Ces colonnes se lisent par les routes serveur qui contrôlent le compte
 * (/api/artisan-payment-info, /api/tva/settings, /api/referral/stats, /api/declaration-sociale) ; `select('*')` est
 * refusé en entier (42501) une fois la migration lancée.
 * Une colonne ajoutée plus tard à profiles_artisan n'est lisible par les comptes connectés qu'après un
 * `grant select (colonne)` en production : l'ajouter ici et dans une migration lancée avant le déploiement du code.
 */
export const SELECT_PROPRE_FICHE = 'active, ape_code, auto_accept, auto_block_duration_minutes, auto_reply_message, bio, categories, company_address, company_city, company_name, company_postal_code, conditions_intervention, created_at, decennale_valid, email, hourly_rate, id, insurance_coverage, insurance_expiry, insurance_name, insurance_number, insurance_type, insurance_verified, intervention_zones, language, latitude, legal_form, logo_url, longitude, marches_categories, marches_description, marches_opt_in, marches_tarif_horaire, marches_tarif_journalier, marches_work_mode, mediator_name, mediator_url, naf_code, naf_label, phone, profile_photo_url, qualibat_valid, rating_avg, rating_count, rc_pro_valid, rcs_number, rge_valid, share_capital, siren, siret, slug, tva_intra, type_activite, updated_at, user_id, verified, zone_radius_km'

export const COLONNES_PROPRE_FICHE = colonnesSelection(SELECT_PROPRE_FICHE)

/** Lectures serveur avec la clé publique : métadonnées, JSON-LD et existence des fiches (lib/seo/fiche-artisan.ts),
 * sitemap des fiches (lib/sitemap-fiches-artisans.ts, colonnes lues et filtrées). */
export const COLONNES_LECTURES_SERVEUR_PUBLIQUES: readonly string[] = [
  'id', 'slug', 'language', 'legal_form', 'company_name', 'bio', 'categories', 'company_city', 'rating_avg',
  'rating_count', 'profile_photo_url', 'latitude', 'longitude', 'phone', 'verified', 'active',
]

/**
 * Union des colonnes ci-dessus, triée : ce que le rôle anon peut lire une fois la migration appliquée.
 * Tri par ordre des caractères, identique au tri par défaut (comparateur explicite, SonarCloud S2871).
 */
export const COLONNES_LECTURE_ANONYME: readonly string[] = [...new Set([
  ...COLONNES_FICHE_PUBLIQUE,
  ...COLONNES_RECHERCHE_PUBLIQUE,
  ...COLONNES_RESERVATION_PUBLIQUE,
  ...COLONNES_CONFIRMATION_PUBLIQUE,
  ...COLONNES_CONDITIONS_PUBLIQUES,
  ...COLONNES_LECTURES_SERVEUR_PUBLIQUES,
])].sort((a, b) => { if (a === b) return 0; return a < b ? -1 : 1 })
