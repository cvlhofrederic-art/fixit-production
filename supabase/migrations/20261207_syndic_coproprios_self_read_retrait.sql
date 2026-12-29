-- ══════════════════════════════════════════════════════════════════════════════
-- syndic_coproprios : retrait de la policy coproprios_self_read (07/12/2026)
--
-- Suite de 20261104_rls_policies_roles_serveur.sql, même motif que pour
-- audit_logs_super_admin_read et documents_audit_log_super_admin.
--
-- coproprios_self_read (migration 004, réécrite par 20260610_rls_initplan_wrap) compare
-- email_proprietaire / email_locataire à l'e-mail lu dans auth.users. Une policy est évaluée avec
-- les droits de l'utilisateur qui interroge la table, et le rôle authenticated n'a pas le droit
-- SELECT sur auth.users : cette condition ne peut pas servir à une session navigateur.
--
-- Le code ne lit jamais syndic_coproprios avec la session d'un utilisateur : le portail
-- copropriétaire retrouve la fiche côté serveur, en service role (lib/coproprietaire/acces.ts,
-- routes /api/coproprietaire/* et /api/copro-ai), avec ses propres règles (rôle, e-mail confirmé,
-- accès activé par le syndic) ; les routes syndic passent aussi par supabaseAdmin.
--
-- Retrait seul, sans policy de remplacement. Restent : coproprios_owner_all (cabinet_id =
-- auth.uid()), coproprios_team_select et coproprios_team_update (membre actif du cabinet).
-- Les tables, les droits et l'activation de la RLS ne changent pas.
--
-- À appliquer seul (éditeur SQL ou apply_migration). DROP POLICY prend un verrou exclusif sur la
-- table, le temps de l'instruction : lock_timeout évite d'attendre derrière une transaction
-- longue ; en cas d'expiration, rien n'est appliqué, relancer.
-- ══════════════════════════════════════════════════════════════════════════════

set local lock_timeout = '5s';

DROP POLICY IF EXISTS "coproprios_self_read" ON public.syndic_coproprios;
