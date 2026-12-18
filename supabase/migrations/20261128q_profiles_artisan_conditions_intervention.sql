-- ══════════════════════════════════════════════════════════════════════════════
-- 20261128q_profiles_artisan_conditions_intervention.sql
--
-- Conditions d'intervention affichées au particulier qui cherche un pro (demande de Frédéric du 28/11/2026, côté
-- artisan et côté société BTP) : délai pour venir faire la visite (« Visite sous 48 h »), visite gratuite ou payante
-- (prix TTC, déduit ou non des travaux), date à partir de laquelle un chantier peut démarrer, rapport technique pour
-- l'assurance. Le pro les choisit dans « Mon profil » ; la recherche et la fiche publique les affichent.
--
-- Une colonne jsonb, null tant que le pro n'a rien indiqué :
--   { "delai_visite": { "valeur": 48, "unite": "heures" }, "visite": "payante", "visite_prix_ttc": 50,
--     "visite_deduite": true, "debut_travaux": "2026-12-15", "rapport_assurance": true }
-- Format vérifié à l'écriture par POST /api/artisan-settings (conditionsInterventionSchema, lib/validation.ts) ; relu
-- champ par champ à l'affichage (lib/conditions-intervention.ts), une valeur illisible n'est jamais affichée.
--
-- Ce que fait le script (rejouable, aucune ligne lue ni modifiée) :
--   1. ajoute la colonne, vide pour toutes les fiches ;
--   2. pose une contrainte : un objet JSON de 2 Ko au plus (la colonne est neuve et vide : validée aussitôt) ;
--   3. laisse lire cette colonne aux visiteurs sans compte (anon) et aux comptes connectés : elle est faite pour être
--      affichée sur les pages publiques. Utile si la migration 20261115_profiles_artisan_lecture_anonyme.sql a déjà été
--      lancée (anon ne lit plus alors que les colonnes nommées) ; sans effet sinon. Cette migration 20261115 nomme
--      désormais aussi la colonne : lancée plus tard, elle la laisse lisible.
--
-- Ordre de mise en production : indifférent. Avant ce script, le code déployé n'affiche aucune condition (lecture à part,
-- erreur « colonne inconnue » ignorée) et l'enregistrement dans Mon profil répond que le champ n'est pas encore
-- disponible. Le plus simple : le lancer juste avant ou juste après la fusion.
--
-- Contrôle après exécution (lecture seule) : doit rendre jsonb, true, true, true.
--   select (select data_type from information_schema.columns
--            where table_schema = 'public' and table_name = 'profiles_artisan'
--              and column_name = 'conditions_intervention') as type_colonne,
--          (select convalidated from pg_constraint
--            where conname = 'profiles_artisan_conditions_intervention_objet') as contrainte_validee,
--          has_column_privilege('anon', 'public.profiles_artisan', 'conditions_intervention', 'SELECT') as lisible_sans_compte,
--          has_column_privilege('authenticated', 'public.profiles_artisan', 'conditions_intervention', 'SELECT') as lisible_connecte;
-- ══════════════════════════════════════════════════════════════════════════════

set local lock_timeout = '5s';

alter table public.profiles_artisan
  add column if not exists conditions_intervention jsonb;

comment on column public.profiles_artisan.conditions_intervention is
  'Conditions d''intervention affichées au public (délai de visite, visite gratuite ou payante, début des travaux, rapport pour l''assurance) ; format : lib/conditions-intervention.ts.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_artisan_conditions_intervention_objet'
      and conrelid = 'public.profiles_artisan'::regclass
  ) then
    alter table public.profiles_artisan
      add constraint profiles_artisan_conditions_intervention_objet check (
        conditions_intervention is null
        or (jsonb_typeof(conditions_intervention) = 'object' and pg_column_size(conditions_intervention) <= 2048)
      );
  end if;
end
$$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant select (conditions_intervention) on table public.profiles_artisan to anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant select (conditions_intervention) on table public.profiles_artisan to authenticated';
  end if;
end
$$;
