-- ══════════════════════════════════════════════════════════════════════════════
-- MIGRATION 20261128 — Purge planifiée du journal de sécurité (public.audit_logs) : entrées de plus d'un an
-- Date : 2026-11-28
--
-- À APPLIQUER PAR FRÉDÉRIC EN PRODUCTION (éditeur SQL de Supabase, il clique Run) AVANT de donner à Google Play
-- l'adresse de la page publique de suppression du compte (components/legal/SuppressionCompte.tsx), et au plus tard
-- avant le 19/03/2027 : la plus ancienne ligne de public.audit_logs relevée le 28/11/2026 date du 19/03/2026, elle aura
-- un an ce jour-là.
--
-- Pourquoi : la page publique de suppression du compte, la politique de conservation (docs/data-retention-policy.md)
-- et le registre RGPD (docs/conformite/registre-rgpd.md, traitement 6) annoncent un journal de sécurité gardé 1 an.
-- La tâche audit_logs_cleanup de la migration 042 n'existe pas en production : relevé du 28/11/2026, en lecture seule,
-- pg_cron 1.6.4 installé, tâches actives analytics_events_cleanup, anonymize_old_devis_monthly,
-- anonymize_old_factures_monthly et cleanup-idempotency, aucune ne purge public.audit_logs.
--
-- Rejouable : cron.schedule avec le nom d'une tâche existante la remplace (« This will replace the existing job via
-- upsert », https://supabase.com/docs/guides/cron/quickstart, lue le 28/11/2026). Sans pg_cron (schéma ou fonction
-- absents, droits refusés) : un avertissement, rien d'autre. Même forme que 058_cron_cleanup.sql (délimiteurs nommés
-- $outer$ et $inner$) ; la CI (code-quality.yml) la joue avec son cron.schedule simulé
-- (tests/migrations/audit_logs_cleanup.execution.test.ts).
--
-- Contrôle après exécution (lecture seule) :
--   select jobname, schedule, command, active from cron.job where jobname = 'audit_logs_cleanup';
-- Attendu : une ligne, schedule « 0 3 * * 0 » (chaque dimanche à 3 h, heure de la base : UTC), active à true.
-- ══════════════════════════════════════════════════════════════════════════════

DO $outer$ BEGIN
  PERFORM cron.schedule(
    'audit_logs_cleanup',
    '0 3 * * 0',
    $inner$DELETE FROM public.audit_logs WHERE created_at < NOW() - INTERVAL '1 year'$inner$
  );
EXCEPTION WHEN undefined_function OR invalid_schema_name OR insufficient_privilege THEN
  RAISE WARNING 'pg_cron indisponible : purge du journal de sécurité (audit_logs_cleanup) non planifiée. Activer pg_cron (Supabase > Database > Extensions), puis rejouer cette migration.';
END $outer$;
