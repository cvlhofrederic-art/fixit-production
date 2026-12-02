-- ══════════════════════════════════════════════════════════════════════════════
-- Outillage BTP : responsable d'une viatura (29/11/2026). Demande de Frédéric du 29/11/2026 : « il faut ajouter un
-- responsable des viaturas, que je puisse associer la viatura à l'employé qui en est responsable ».
--
-- outillage_btp.responsavel_id (colonne NOUVELLE, vide pour toutes les lignes existantes) : la fiche employé
-- (membres_btp.id) de la personne responsable du véhicule. Pour un véhicule seulement (contrainte
-- outillage_btp_responsavel_pour_une_viatura) ; un outil n'en a pas.
-- Sans clé étrangère, comme chantier_id : une fiche employé supprimée ne doit ni effacer le véhicule ni faire échouer
-- la suppression ; l'écran montre alors « colaborador já não ativo », jusqu'à ce qu'on choisisse un autre responsable.
-- Que la fiche soit bien de la même société, c'est la route /api/btp/outillage qui le contrôle (lecture sous la société
-- du compte).
--
-- Rien d'autre : une colonne nouvelle (vide) et une contrainte nouvelle ; aucune ligne existante modifiée,
-- aucune policy ni aucun droit changé (RLS déjà active sans policy sur outillage_btp, migration 20261126).
-- Contrôle sur une vraie base : tests/migrations/btp_outillage_viatura_responsavel.execution.test.ts.
-- Retour arrière : docs/rollback-procedures.md, section « Migration 20261129v ».
--
-- Nécessite la migration 20261126 (table outillage_btp). Sans la présente migration, le code tient : la route refuse
-- d'enregistrer un responsable (409 migration_responsavel, l'écran le dit) et enregistre tout le reste.
-- Rejouable : relancée, elle ne change rien.
-- ══════════════════════════════════════════════════════════════════════════════

begin;

set local lock_timeout = '5s';

alter table public.outillage_btp
  add column if not exists responsavel_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'outillage_btp_responsavel_pour_une_viatura' and conrelid = 'public.outillage_btp'::regclass) then
    alter table public.outillage_btp
      add constraint outillage_btp_responsavel_pour_une_viatura check (responsavel_id is null or type = 'vehicule');
  end if;
end
$$;

comment on column public.outillage_btp.responsavel_id is
  'Fiche employé (membres_btp.id, même société) responsable du véhicule ; véhicule seulement, sans clé étrangère (fiche supprimée : gardé, affiché « colaborador já não ativo »).';

commit;
