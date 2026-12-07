-- ══════════════════════════════════════════════════════════════════════════════
-- Vitfix Signal (07/12/2026) — e-mail de clôture au déclarant.
--
-- Décision du 07/12/2026 : quand un signalement passe à « terminee » (traité) ou à « annulee » (classé sans suite), le
-- gestionnaire peut prévenir le déclarant par e-mail et y joindre un commentaire, écrit dans l'espace Vitfix Signal.
-- Les signalements rattachés au signalement clôturé (signalement_lie_id) et encore ouverts sont clôturés avec lui.
--
-- Contenu : 3 colonnes sur signalements_qr, toutes nullables, sans valeur par défaut :
--   cloture_commentaire      : le commentaire tel qu'il a été adressé au déclarant (texte simple, 1 000 caractères au
--                              plus) ; NULL quand la clôture n'en portait pas ou que le déclarant n'a pas été prévenu ;
--   cloture_email_envoye_le  : horodatage de l'e-mail de clôture accepté par le service d'e-mail ;
--   cloture_email_erreur     : raison de son absence quand il était demandé (refus du service, limite d'envoi), sans
--                              adresse (la route la masque), 500 caractères au plus.
-- Chaque nouvelle clôture remet les trois colonnes à l'état de CETTE clôture ; une réouverture n'y touche pas (elles
-- décrivent la dernière clôture). Le changement de statut lui-même reste tracé par statut_modifie_* (20261111) et par
-- le journal (action signalement.statut, existante : la liste fermée des actions n'est pas touchée).
--
-- Aucun double envoi : la route n'envoie l'e-mail qu'après une écriture du statut conditionnée par le statut lu
-- (UPDATE … WHERE statut = <statut lu>), qui ne peut réussir qu'une fois ; ces colonnes n'en sont que la trace.
--
-- Migration additive et rejouable : ADD COLUMN IF NOT EXISTS, contraintes nommées créées seulement si elles manquent,
-- en NOT VALID puis VALIDATE (les lignes existantes ont ces colonnes à NULL : la validation passe) ; ni DROP, ni
-- trigger, ni fonction, ni écriture de données. Une seule transaction, délai de verrou borné : si la table est
-- occupée, la migration échoue sans rien changer et se rejoue.
-- Droits : inchangés. La table garde sa RLS activée sans politique (20261104) : les colonnes nouvelles ne sont
-- lisibles ni modifiables qu'avec la clé service (routes app/api/vitfixsignal/*), comme les autres.
--
-- À appliquer en production SEULEMENT sur demande explicite. Elle peut passer avant ou après le code : sans ces
-- colonnes (42703 / PGRST204), la route change le statut, envoie l'e-mail et n'enregistre ni le commentaire ni l'état
-- de l'envoi (repli journalisé une fois par isolat).
-- Contrôle : tests/migrations/signalements_qr_cloture.test.ts (texte) et
-- tests/migrations/signalements_qr_cloture.execution.test.ts (exécution sur PostgreSQL).
-- Retour arrière : docs/rollback-procedures.md, section « Migration 20261207 ».
-- ══════════════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '5s';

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
END $$;

ALTER TABLE signalements_qr VALIDATE CONSTRAINT signalements_qr_cloture_commentaire_longueur;
ALTER TABLE signalements_qr VALIDATE CONSTRAINT signalements_qr_cloture_email_erreur_longueur;
ALTER TABLE signalements_qr VALIDATE CONSTRAINT signalements_qr_cloture_email_etat;

COMMENT ON COLUMN signalements_qr.cloture_commentaire IS 'Commentaire du gestionnaire adressé au déclarant dans l''e-mail de la dernière clôture (texte simple, 1 000 caractères au plus) ; NULL sans commentaire ou sans e-mail.';
COMMENT ON COLUMN signalements_qr.cloture_email_envoye_le IS 'Horodatage de l''e-mail de clôture accepté pour le déclarant (dernière clôture) ; NULL s''il n''a pas été demandé ou n''est pas parti.';
COMMENT ON COLUMN signalements_qr.cloture_email_erreur IS 'Raison de l''absence de l''e-mail de clôture quand il était demandé (refus du service, limite d''envoi), sans adresse ; NULL sinon.';

COMMIT;

-- PostgREST relit le schéma : les nouvelles colonnes sont utilisables sans redémarrage.
NOTIFY pgrst, 'reload schema';
