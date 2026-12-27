-- 20261219_syndic_signalements_sync_jobs_retrait.sql
--
-- Retire deux politiques ouvertes à tous, relevées par la lecture de contrôle de la production du 19/12/2026
-- (constats N1 et N2 du test d'intrusion simulé) :
-- 1. syndic_signalements_insert (039_fix_security_audit.sql) : WITH CHECK (true) pour tous les rôles, clé publique
--    comprise. Toutes les créations de signalement passent par les routes API avec la clé service
--    (app/api/coproprietaire/signalement, app/api/syndic/…), qui ne dépend pas des politiques. Cette politique ne
--    servait qu'à écrire de faux signalements dans le fil d'un cabinet sans passer par ces routes.
-- 2. sync_jobs_read (031_marches_zones.sql) : lecture par tous du journal des synchronisations de marchés, messages
--    d'erreur compris. Seules les routes /api/sync, avec la clé service, lisent et écrivent cette table.
--
-- Restent : syndic_signalements_read, _update et _delete (cabinet et équipe), sync_jobs_write (service).
-- Rejouable (drop policy if exists). Aucune donnée touchée. Retour arrière : recréer la politique depuis son
-- fichier d'origine.

-- DROP POLICY verrouille la table : attente bornée, à relancer si le délai est dépassé.
set local lock_timeout = '5s';

drop policy if exists "syndic_signalements_insert" on public.syndic_signalements;
drop policy if exists "sync_jobs_read" on public.sync_jobs;
