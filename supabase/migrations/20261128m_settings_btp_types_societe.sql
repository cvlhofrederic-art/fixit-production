-- 20261128m — settings_btp.statut_juridique : tous les types de société du profil fiscal (France ET Portugal).
--
-- La migration 030 limitait la colonne aux formes françaises (sarl, sas, eurl, sasu, ei, micro, sa, scop). Le profil
-- fiscal de Contabilidade IA propose les types de lib/config/companyTypes.ts : une société portugaise qui choisissait
-- « Sociedade Unipessoal por Quotas » était refusée par la base (« valeur non autorisée pour statut_juridique »), comme
-- une société française qui choisissait SNC, SCS ou SCA. Constat du 28/11/2026 (Contabilidade IA de VITFIX
-- CONSTRUÇÕES).
--
-- Nouvelle liste = clés de companyTypes (France et Portugal) + « ei » et « micro » (déjà admises, gardées pour les
-- lignes existantes). tests/lib/btp-pays-societe.test.ts vérifie que cette liste et companyTypes restent d'accord.
--
-- Rejouable : la contrainte sur statut_juridique est retrouvée par sa définition (quel que soit son nom en base), puis
-- recréée. Ajoutée NOT VALID puis validée : si une ligne existante portait une valeur hors liste, la validation
-- échoue et toute la migration est annulée (rien n'est changé) ; la lire alors avant de recommencer.

set local lock_timeout = '5s';

do $$
declare
  contrainte record;
begin
  for contrainte in
    select conname from pg_constraint
    where conrelid = 'public.settings_btp'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%statut_juridique%'
  loop
    execute format('alter table public.settings_btp drop constraint %I', contrainte.conname);
  end loop;
end $$;

alter table public.settings_btp add constraint settings_btp_statut_juridique_check check (
  statut_juridique in (
    'sarl', 'eurl', 'sas', 'sasu', 'sa', 'snc', 'scs', 'sca', 'scop', 'ei', 'micro',
    'lda', 'lda_unipessoal', 'sa_pt', 'eni', 'eirl_pt', 'snc_pt', 'comandita', 'cooperativa'
  )
) not valid;

alter table public.settings_btp validate constraint settings_btp_statut_juridique_check;
