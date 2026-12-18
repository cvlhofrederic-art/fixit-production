-- ══════════════════════════════════════════════════════════════════════════════
-- Messagerie pro (conversations, conversation_messages) : écritures réservées au serveur (28/11/2026)
--
-- NON APPLIQUÉE. À lancer par Frédéric, seule, APRÈS la lecture de la partie 1 de
-- supabase/tests/messagerie_ecritures_serveur.sql (le schéma de prod n'est pas celui des migrations).
--
-- Faille : les policies du dépôt (20260610_rls_initplan_wrap.sql, reprise des policies réelles de juin 2026)
-- laissent un compte connecté écrire lui-même dans ces tables par PostgREST, avec la clé publique du site :
--   - messages_insert ne vérifie que sender_id = auth.uid() : ni l'appartenance à la conversation, ni metadata,
--     type, ordre_mission ou read. Un client peut insérer un message marqué metadata.cote = 'artisan' (il
--     s'affiche alors comme le prestataire, n'est ni compté ni notifié chez une société BTP et ne passe jamais
--     « lu »), ou forger un ordre de mission ;
--   - messages_update et conversations_update n'ont pas de WITH CHECK : tout participant peut réécrire n'importe
--     quelle colonne d'un message de ses conversations (cote, contenu, statut d'un ordre, sender_id) et un
--     contact peut changer l'artisan_id de sa conversation.
-- Les routes serveur forcent déjà le côté (fix(shared) du 28/11/2026 : booking-messages, livraison-mission ;
-- Canal Pro, Administrateur judiciaire et /api/pro/messagerie le faisaient) ; cette migration ferme la voie qui
-- les contourne.
--
-- Le code n'écrit jamais ces tables avec la session d'un client : toutes les écritures passent par des routes
-- serveur en service role (/api/booking-messages, /api/pro/messagerie, /api/syndic/canal-pro,
-- /api/administrateur-judiciaire/ordres-prestataire, lib/syndic/livraison-mission.ts), que cette migration ne
-- touche pas. Le navigateur ne fait que lire (abonnements Realtime de MessagerieArtisan et useNotifications) :
-- SELECT reste. update_conversation_on_message (déclencheur) et delete_user_data (RGPD) sont SECURITY DEFINER.
--
-- Ce qui change : droits INSERT, UPDATE, DELETE et TRUNCATE retirés aux rôles anon et authenticated sur les deux
-- tables. Aucune policy n'est créée, modifiée ni supprimée (leurs noms en prod restent à constater) : sans le
-- droit de table, une policy d'écriture n'ouvre plus rien. Garde d'existence des tables et des rôles, pour que la
-- migration passe aussi dans le job CI (rôles absents) et sur une base sans ces tables. service_role garde tous
-- ses droits et contourne la RLS.
--
-- Rien d'autre : aucune ligne insérée, modifiée ou supprimée (les messages existants restent tels quels) ; aucune
-- colonne, contrainte, index, déclencheur ni fonction touché.
-- Retour arrière : docs/rollback-procedures.md, section « Migration 20261128m — Messagerie pro ».
--
-- Une seule transaction ; REVOKE prend un verrou bref sur chaque table : lock_timeout évite d'attendre derrière une
-- transaction longue (en cas d'expiration, rien n'est appliqué, relancer). Le bloc final vérifie le résultat : si un
-- droit d'écriture reste à anon ou authenticated, il lève une erreur et rien n'est appliqué.
-- ══════════════════════════════════════════════════════════════════════════════

set local lock_timeout = '5s';

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['conversations', 'conversation_messages'] LOOP
    -- Base où la table n'existe pas (REVOKE y échouerait, 42P01) : rien à retirer.
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'Messagerie pro : table public.% absente, rien à retirer', t;
      CONTINUE;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM anon', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM authenticated', t);
    END IF;

    -- Contrôle du résultat, sur les seuls rôles qui existent ; INSERT et UPDATE aussi colonne par colonne (un droit
    -- de colonne accordé à PUBLIC, que le REVOKE ci-dessus ne retire pas, rouvrirait l'écriture).
    IF EXISTS (
      SELECT 1
      FROM (SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')) AS r
      CROSS JOIN (VALUES ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) AS d(droit)
      WHERE has_table_privilege(r.rolname, 'public.' || t, d.droit)
         OR (d.droit IN ('INSERT', 'UPDATE') AND has_any_column_privilege(r.rolname, 'public.' || t, d.droit))
    ) THEN
      RAISE EXCEPTION 'Messagerie pro : un droit d''écriture reste à anon ou authenticated sur %, rien n''est appliqué (lancer la migration avec le rôle propriétaire de la table)', t;
    END IF;
  END LOOP;
END
$$;
