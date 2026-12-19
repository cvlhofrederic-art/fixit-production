-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
-- Lecture de profiles_artisan par les comptes connectés : colonnes privées retirées (19/12/2026)
--
-- À lancer dans Supabase > SQL Editor APRÈS le déploiement en production du code de la branche
-- fix/securite-f1-colonnes-privees : voir « Ordre de mise en production » plus bas.
--
-- Constat F1 du test d'intrusion simulé du 18/12/2026 : tout compte connecté (rôle authenticated : artisan, société,
-- client, salarié…) lisait, avec la clé publique du site et sa session, toutes les colonnes de toutes les fiches
-- actives, dont les chemins des pièces d'identité et Kbis, les IBAN (paiement_modes), les résultats des contrôles
-- d'identité, le parrainage et les réglages fiscaux. La migration 20261115 n'avait limité que les visiteurs sans compte.
--
-- Ce que fait le script :
--   1. vérifie que la table a toutes les colonnes que lisent le tableau de bord pro et l'espace mobile (colonnes_ecrans,
--      SELECT_PROPRE_FICHE de lib/fiche-publique.ts ; un test compare les deux) ;
--   2. retire au rôle authenticated la lecture de la table entière, puis colonne par colonne (un droit accordé colonne
--      par colonne survit au retrait sur la table) ;
--   3. lui rend la lecture de toutes les colonnes de la table sauf les colonnes privées (colonnes_privees : liste de
--      tests/helpers/colonnes-profiles-artisan.ts, moins auto_reply_message, insurance_number et type_activite, que les
--      écrans du compte lisent : réponse automatique envoyée aux clients, numéro d'assurance et type d'activité imprimés
--      sur les devis) ;
--   4. vérifie le résultat : une colonne privée encore lisible (droit accordé à PUBLIC ou par un autre rôle) ou une
--      colonne des écrans illisible arrête le script en erreur, et rien n'est changé.
-- Inchangés : la politique de lecture des lignes (fiches actives), les droits d'écriture des comptes connectés, ceux des
-- visiteurs sans compte (anon, migration 20261115) et du serveur (service_role). Aucune ligne n'est lue ni modifiée.
-- Rejouable : relancé, il aboutit au même état.
-- Une colonne ajoutée plus tard à la table reste illisible par les comptes connectés tant qu'un
-- `grant select (colonne) on public.profiles_artisan to authenticated` ne l'ouvre pas.
--
-- Ordre de mise en production :
--   1. fusionner et déployer le code (le tableau de bord et l'espace mobile nomment leurs colonnes ; le RIB des PDF BTP
--      passe par /api/artisan-payment-info) ;
--   2. ouvrir le tableau de bord pro (artisan et société BTP) et l'espace mobile : ils doivent s'afficher ;
--   3. lancer ce script ; 4. lancer le contrôle ci-dessous ; 5. rouvrir le tableau de bord, Mon profil et un PDF BTP.
-- Un onglet resté ouvert depuis avant le déploiement garde l'ancien code : après le script, il renvoie vers la page de
-- connexion ou affiche « fiche société indisponible » jusqu'au rechargement de la page.
-- Lancé AVANT le déploiement, il bloquerait tous les comptes pro (l'ancien code lit la fiche entière).
-- Avant tout retour du site à une version antérieure à cette branche (annulation de la fusion, Worker précédent),
-- lancer d'abord le retour arrière : grant select on table public.profiles_artisan to authenticated;
--
-- Contrôle après exécution (lecture seule) : doit rendre 57 et 0.
--   select count(*) filter (where has_column_privilege('authenticated', 'public.profiles_artisan', column_name, 'SELECT'))
--            as colonnes_lisibles_comptes,
--          count(*) filter (where has_column_privilege('authenticated', 'public.profiles_artisan', column_name, 'SELECT')
--                            and column_name in ('kbis_url', 'id_document_verso_url', 'paiement_modes', 'kyc_status',
--                                                'referral_code', 'subscription_tier'))
--            as colonnes_privees_lisibles_comptes
--     from information_schema.columns
--    where table_schema = 'public' and table_name = 'profiles_artisan';
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════

set local lock_timeout = '5s';

do $$
declare
  colonnes_privees constant text[] := array[
    'kbis_url', 'id_document_url', 'id_document_verso_url', 'insurance_url',
    'kbis_extracted', 'kbis_extracted_encrypted', 'certidao_extracted', 'nif_encrypted', 'siret_encrypted',
    'pii_encryption_version', 'insurance_scan_data',
    'paiement_modes', 'paiement_mention_devis', 'paiement_mention_facture',
    'kyc_checks', 'kyc_market', 'kyc_rejection_reason', 'kyc_reviewed_at', 'kyc_reviewed_by', 'kyc_score', 'kyc_status',
    'kyc_verified_at',
    'referral_code', 'referral_flagged', 'referral_parrain_id', 'credit_mois_gratuits', 'total_parrainages_reussis',
    'tva_auto_activate', 'tva_notified_level', 'periodicite_declaration', 'declaration_configuree',
    'acre_actif', 'acre_date_fin', 'subscription_tier', 'last_seen_at'
  ];
  colonnes_ecrans constant text[] := array[
    'active', 'ape_code', 'auto_accept', 'auto_block_duration_minutes', 'auto_reply_message', 'bio', 'categories',
    'company_address', 'company_city', 'company_name', 'company_postal_code', 'conditions_intervention', 'created_at',
    'decennale_valid', 'email', 'hourly_rate', 'id', 'insurance_coverage', 'insurance_expiry', 'insurance_name',
    'insurance_number', 'insurance_type', 'insurance_verified', 'intervention_zones', 'language', 'latitude',
    'legal_form', 'logo_url', 'longitude', 'marches_categories', 'marches_description', 'marches_opt_in',
    'marches_tarif_horaire', 'marches_tarif_journalier', 'marches_work_mode', 'mediator_name', 'mediator_url',
    'naf_code', 'naf_label', 'phone', 'profile_photo_url', 'qualibat_valid', 'rating_avg', 'rating_count',
    'rc_pro_valid', 'rcs_number', 'rge_valid', 'share_capital', 'siren', 'siret', 'slug', 'tva_intra', 'type_activite',
    'updated_at', 'user_id', 'verified', 'zone_radius_km'
  ];
  manquantes text;
  toutes text;
  lisibles text;
  privees_lisibles text;
  ecrans_illisibles text;
begin
  if to_regclass('public.profiles_artisan') is null then
    raise notice 'Table public.profiles_artisan absente : rien à faire.';
    return;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    raise notice 'Rôle authenticated absent : rien à faire.';
    return;
  end if;

  select string_agg(c, ', ' order by c)
    into manquantes
    from unnest(colonnes_ecrans) as c
   where not exists (select 1 from pg_attribute
                      where attrelid = 'public.profiles_artisan'::regclass and attname = c and attnum > 0
                        and not attisdropped);
  if manquantes is not null then
    raise exception 'Colonnes lues par le tableau de bord absentes de la table : %. Rien n''a été changé.', manquantes
      using hint = 'Le code déployé échoue déjà sur ces colonnes (42703) : corriger SELECT_PROPRE_FICHE avant de relancer.';
  end if;

  select string_agg(quote_ident(attname), ', ' order by attnum)
    into toutes
    from pg_attribute
   where attrelid = 'public.profiles_artisan'::regclass and attnum > 0 and not attisdropped;

  select string_agg(quote_ident(attname), ', ' order by attnum)
    into lisibles
    from pg_attribute
   where attrelid = 'public.profiles_artisan'::regclass and attnum > 0 and not attisdropped
     and not (attname = any (colonnes_privees));

  execute 'revoke select on table public.profiles_artisan from authenticated';
  execute format('revoke select (%s) on table public.profiles_artisan from authenticated', toutes);
  execute format('grant select (%s) on table public.profiles_artisan to authenticated', lisibles);

  select string_agg(attname, ', ' order by attnum)
    into privees_lisibles
    from pg_attribute
   where attrelid = 'public.profiles_artisan'::regclass and attnum > 0 and not attisdropped
     and attname = any (colonnes_privees)
     and has_column_privilege('authenticated', 'public.profiles_artisan'::regclass, attname::text, 'SELECT');
  if privees_lisibles is not null then
    raise exception 'Colonnes privées encore lisibles par les comptes connectés après le retrait : %. Rien n''a été changé.', privees_lisibles
      using hint = 'Un droit de lecture vient de PUBLIC ou d''un autre rôle : relever les droits de la table avant de relancer.';
  end if;

  select string_agg(c, ', ' order by c)
    into ecrans_illisibles
    from unnest(colonnes_ecrans) as c
   where not has_column_privilege('authenticated', 'public.profiles_artisan'::regclass, c, 'SELECT');
  if ecrans_illisibles is not null then
    raise exception 'Colonnes du tableau de bord illisibles par les comptes connectés : %. Rien n''a été changé.', ecrans_illisibles
      using hint = 'Une colonne des écrans figure aussi parmi les colonnes privées : corriger les deux listes avant de relancer.';
  end if;
end
$$;
