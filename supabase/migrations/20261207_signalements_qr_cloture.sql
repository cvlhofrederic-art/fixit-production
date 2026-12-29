-- ══════════════════════════════════════════════════════════════════════════════
-- Vitfix Signal (07/12/2026) — e-mail de clôture au déclarant.
--
-- Décision du 07/12/2026 : quand un signalement passe à « terminee » (traité) ou à « annulee » (classé sans suite par
-- le gestionnaire ; l'e-mail dit « clôturé sans intervention »), le gestionnaire peut prévenir le déclarant par e-mail
-- et y joindre un commentaire, écrit dans l'espace Vitfix Signal. Pour « terminee » seulement, les signalements
-- rattachés au signalement clôturé (signalement_lie_id) et encore ouverts sont clôturés avec lui.
--
-- Contenu :
-- 1. Quatre colonnes sur signalements_qr, toutes nullables, sans valeur par défaut :
--   cloture_le               : date de la dernière clôture (écrite avec le statut) ; c'est d'elle que court la durée de
--                              conservation ci-dessous (statut_modifie_le, de la 20261111, bouge aussi à la réouverture) ;
--   cloture_commentaire      : le commentaire tel qu'il a été adressé au déclarant (texte simple, 1 000 caractères au
--                              plus) ; NULL quand la clôture n'en portait pas ou que l'e-mail n'est pas parti ;
--   cloture_email_envoye_le  : horodatage de l'e-mail de clôture accepté par le service d'e-mail ;
--   cloture_email_erreur     : raison de son absence quand il était demandé (refus du service, limite d'envoi), sans
--                              adresse (la route la masque), 500 caractères au plus.
--   Chaque nouvelle clôture remet les quatre colonnes à l'état de CETTE clôture ; une réouverture n'y touche pas (elles
--   décrivent la dernière clôture). Le changement de statut lui-même reste tracé par statut_modifie_* (20261111) et par
--   le journal (action signalement.statut, existante : la liste fermée des actions n'est pas touchée).
-- 2. Conservation (décision du 07/12/2026) : fonction signalements_qr_cloture_purger(), qui efface cloture_commentaire
--   et cloture_email_erreur 12 mois après la clôture (cloture_le) et rend le nombre de lignes touchées. Le signalement,
--   son statut, la date de la clôture et celle de l'e-mail restent. Lancée par le serveur chaque jour (calendrier :
--   route app/api/cron/vitfixsignal-purge-cloture), et en filet au plus une fois par jour après une clôture ou par la
--   reprise de la diffusion. Relancée, elle ne trouve plus rien. Elle n'écrit pas de ligne au journal : la liste
--   fermée des actions du journal est portée par une contrainte que cette migration ne touche pas ; le serveur note le
--   nombre dans ses journaux. Le trigger updated_at de la table avance cette date sur les lignes purgées (aucun écran
--   ne l'affiche).
--   Index partiel idx_signalements_qr_cloture_le (cloture_le, lignes clôturées au moins une fois) : la purge ne
--   relit pas toute la table.
--
-- Aucun double envoi : la route n'envoie l'e-mail qu'après une écriture du statut conditionnée par le statut attendu
-- (UPDATE … WHERE statut = <statut attendu>), qui ne peut réussir qu'une fois ; ces colonnes n'en sont que la trace.
--
-- Migration additive et rejouable : ADD COLUMN IF NOT EXISTS, contraintes nommées créées seulement si elles manquent,
-- en NOT VALID puis VALIDATE (les lignes existantes ont ces colonnes à NULL : la validation passe), CREATE INDEX IF
-- NOT EXISTS (la colonne vient d'être créée : l'index est vide, sa création est immédiate), CREATE OR REPLACE
-- FUNCTION ; ni DROP, ni trigger, ni écriture de données. Le fichier n'ouvre ni ne ferme de transaction : l'outil qui
-- l'applique s'en charge (comme pour la 20261204) ; délai de verrou borné : si la table est occupée, la migration
-- échoue sans rien changer et se rejoue.
-- Droits : la table garde sa RLS activée sans politique (20261104) : les colonnes nouvelles ne sont lisibles ni
-- modifiables qu'avec la clé service (routes app/api/vitfixsignal/*), comme les autres. La fonction est SECURITY
-- INVOKER, retirée à PUBLIC, anon et authenticated, ouverte à service_role seul (comme les deux autres purges).
--
-- À appliquer en production SEULEMENT sur demande explicite. Elle peut passer avant ou après le code : sans ces
-- colonnes (42703 / PGRST204), la route change le statut, envoie l'e-mail et n'enregistre ni le commentaire ni l'état
-- de l'envoi ; sans la fonction (PGRST202), la purge ne fait rien (replis journalisés une fois par isolat).
-- Contrôle : tests/migrations/signalements_qr_cloture.test.ts (texte) et
-- tests/migrations/signalements_qr_cloture.execution.test.ts (exécution sur PostgreSQL).
-- Retour arrière : docs/rollback-procedures.md, section « Migration 20261207 ».
-- ══════════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '5s';

-- ── 1. Colonnes ──
ALTER TABLE signalements_qr ADD COLUMN IF NOT EXISTS cloture_le TIMESTAMPTZ;
ALTER TABLE signalements_qr ADD COLUMN IF NOT EXISTS cloture_commentaire TEXT;
ALTER TABLE signalements_qr ADD COLUMN IF NOT EXISTS cloture_email_envoye_le TIMESTAMPTZ;
ALTER TABLE signalements_qr ADD COLUMN IF NOT EXISTS cloture_email_erreur TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'signalements_qr_cloture_commentaire_longueur'
      AND conrelid = 'signalements_qr'::regclass
  ) THEN
    -- Même borne que la route (COMMENTAIRE_CLOTURE_MAX_QR) ; jamais une chaîne vide : sans commentaire, NULL.
    ALTER TABLE signalements_qr
      ADD CONSTRAINT signalements_qr_cloture_commentaire_longueur
      CHECK (cloture_commentaire IS NULL OR char_length(cloture_commentaire) BETWEEN 1 AND 1000) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'signalements_qr_cloture_email_erreur_longueur'
      AND conrelid = 'signalements_qr'::regclass
  ) THEN
    -- La route tronque l'erreur à 500 caractères, comme celle de la confirmation.
    ALTER TABLE signalements_qr
      ADD CONSTRAINT signalements_qr_cloture_email_erreur_longueur
      CHECK (cloture_email_erreur IS NULL OR char_length(cloture_email_erreur) BETWEEN 1 AND 500) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'signalements_qr_cloture_email_etat'
      AND conrelid = 'signalements_qr'::regclass
  ) THEN
    -- Envoyé OU en erreur, jamais les deux.
    ALTER TABLE signalements_qr
      ADD CONSTRAINT signalements_qr_cloture_email_etat
      CHECK (cloture_email_envoye_le IS NULL OR cloture_email_erreur IS NULL) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'signalements_qr_cloture_datee'
      AND conrelid = 'signalements_qr'::regclass
  ) THEN
    -- Rien de la clôture sans sa date : la purge, qui part de cloture_le, ne peut donc laisser aucun texte de côté.
    ALTER TABLE signalements_qr
      ADD CONSTRAINT signalements_qr_cloture_datee
      CHECK (cloture_le IS NOT NULL
             OR (cloture_commentaire IS NULL AND cloture_email_envoye_le IS NULL AND cloture_email_erreur IS NULL)) NOT VALID;
  END IF;
END $$;

ALTER TABLE signalements_qr VALIDATE CONSTRAINT signalements_qr_cloture_commentaire_longueur;
ALTER TABLE signalements_qr VALIDATE CONSTRAINT signalements_qr_cloture_email_erreur_longueur;
ALTER TABLE signalements_qr VALIDATE CONSTRAINT signalements_qr_cloture_email_etat;
ALTER TABLE signalements_qr VALIDATE CONSTRAINT signalements_qr_cloture_datee;

COMMENT ON COLUMN signalements_qr.cloture_le IS 'Date de la dernière clôture du signalement (statut terminee ou annulee) ; la durée de conservation du commentaire et de la raison d''échec court de cette date.';
COMMENT ON COLUMN signalements_qr.cloture_commentaire IS 'Commentaire du gestionnaire adressé au déclarant dans l''e-mail de la dernière clôture (texte simple, 1 000 caractères au plus) ; NULL sans commentaire ou sans e-mail parti ; effacé 12 mois après la clôture.';
COMMENT ON COLUMN signalements_qr.cloture_email_envoye_le IS 'Horodatage de l''e-mail de clôture accepté pour le déclarant (dernière clôture) ; NULL s''il n''a pas été demandé ou n''est pas parti.';
COMMENT ON COLUMN signalements_qr.cloture_email_erreur IS 'Raison de l''absence de l''e-mail de clôture quand il était demandé (refus du service, limite d''envoi), sans adresse ; NULL sinon ; effacée 12 mois après la clôture.';

-- Les clôtures par date : lu par la purge ci-dessous. Partiel : un signalement jamais clôturé n'y est pas.
CREATE INDEX IF NOT EXISTS idx_signalements_qr_cloture_le
  ON signalements_qr (cloture_le)
  WHERE cloture_le IS NOT NULL;

-- ── 2. Conservation : 12 mois après la clôture ──
-- Le commentaire adressé au déclarant et la raison d'un e-mail non envoyé sont effacés ; le signalement reste.
CREATE OR REPLACE FUNCTION signalements_qr_cloture_purger() RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_n bigint;
BEGIN
  UPDATE signalements_qr
     SET cloture_commentaire = NULL, cloture_email_erreur = NULL
   WHERE cloture_le < now() - interval '12 months'
     AND (cloture_commentaire IS NOT NULL OR cloture_email_erreur IS NOT NULL);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $fn$;

REVOKE EXECUTE ON FUNCTION signalements_qr_cloture_purger() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION signalements_qr_cloture_purger() TO service_role;

-- PostgREST relit le schéma : les nouvelles colonnes et la fonction sont utilisables sans redémarrage.
NOTIFY pgrst, 'reload schema';
