-- ══════════════════════════════════════════════════════════════════════════════
-- Vitfix Signal (07/12/2026) — proposition du constat amiable dégât des eaux : réglage d'un cabinet client.
--
-- Décision du 07/12/2026 : après un signalement sur un LOGEMENT, de type plomberie ou sinistre, la page de confirmation
-- peut proposer de préparer un constat amiable dégât des eaux (pages en français seulement). L'outil tourne dans le
-- navigateur et n'envoie rien : cette migration ne crée AUCUNE table et n'enregistre RIEN sur un signalement, une
-- personne ou l'usage de l'outil (ni « proposition affichée », ni « clic », ni « document créé »).
-- Elle ne porte que le réglage du cabinet, INACTIF PAR DÉFAUT :
--   - constat_dde_active_le  : date d'activation de la proposition ; NULL : pas de proposition (défaut) ;
--   - constat_dde_logo_le    : date de l'accord du cabinet pour que son logo paraisse sur la PAGE du constat (jamais sur
--                              le document) ; NULL : pas de logo sur cette page (défaut) ;
--   - constat_dde_adresse    : adresse postale du cabinet, inscrite avec son nom dans la rubrique « syndic » du constat ;
--                              exigée pour activer (la page annonce des coordonnées déjà remplies).
-- Deux réglages distincts et datés, parce que la relecture juridique du 07/12/2026 demande deux accords écrits distincts
-- du cabinet (proposer l'outil ; montrer son logo). Ces accords restent à obtenir : rien n'est activé par cette migration.
--
-- Journal : action EXISTANTE cabinet.modifie (ce sont des champs du cabinet), champs parmi {constat_dde_active,
-- constat_dde_logo, constat_dde_adresse}, détails en énumérations seulement ({ constat_dde: active | desactive,
-- constat_dde_logo: accorde | retire }) ; jamais l'adresse. La liste fermée des actions du journal n'est pas touchée.
-- Erreurs levées par la fonction : P0001 (a_reverifier : cabinet introuvable), 22023 (paramètre invalide), 23514
-- (activation sans adresse, adresse hors forme). Jamais renvoyées telles quelles au navigateur.
-- Droits : RLS déjà activée sans politique sur la table (20261111) ; droits de la table retirés de nouveau à anon et
-- authenticated (redit pour les colonnes nouvelles) ; EXECUTE de la fonction à service_role seul.
--
-- Additive et rejouable (modèle 20261114) : ADD COLUMN IF NOT EXISTS, contrainte nommée créée seulement si absente de
-- pg_constraint, en NOT VALID puis VALIDATE, CREATE OR REPLACE FUNCTION ; aucune écriture de données ; aucun DROP.
-- NON APPLIQUÉE. À appliquer (Supabase > SQL Editor) APRÈS 20261111_signalements_qr_gestionnaires.sql (cabinets,
-- journal) ; aucune dépendance avec les migrations 20261113, 20261114, 20261119 ni avec celle du mail de clôture
-- (20261207). D'ici là, le code se replie (42703, PGRST204, PGRST202) : aucune proposition sur les pages publiques,
-- lecture et écriture du réglage 503 base_absente.
-- ══════════════════════════════════════════════════════════════════════════════

-- ── 1. Réglage du cabinet ──
ALTER TABLE signalements_qr_cabinets ADD COLUMN IF NOT EXISTS constat_dde_active_le TIMESTAMPTZ;
ALTER TABLE signalements_qr_cabinets ADD COLUMN IF NOT EXISTS constat_dde_logo_le TIMESTAMPTZ;
ALTER TABLE signalements_qr_cabinets ADD COLUMN IF NOT EXISTS constat_dde_adresse TEXT;

COMMENT ON COLUMN signalements_qr_cabinets.constat_dde_active_le IS 'Constat amiable dégât des eaux : date d''activation de la proposition sur les pages de signalement du cabinet ; NULL : inactive (défaut).';
COMMENT ON COLUMN signalements_qr_cabinets.constat_dde_logo_le IS 'Constat amiable dégât des eaux : date de l''accord du cabinet pour son logo sur la page du constat (jamais sur le document) ; NULL : pas de logo sur cette page (défaut).';
COMMENT ON COLUMN signalements_qr_cabinets.constat_dde_adresse IS 'Constat amiable dégât des eaux : adresse postale du cabinet inscrite dans la rubrique « syndic » ; exigée pour activer.';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'signalements_qr_cabinets_constat_dde_valide'
                 AND conrelid = 'signalements_qr_cabinets'::regclass) THEN
    -- Adresse sur une ligne, de 10 à 200 caractères ; pas d'activation sans adresse.
    ALTER TABLE signalements_qr_cabinets ADD CONSTRAINT signalements_qr_cabinets_constat_dde_valide CHECK (
      (constat_dde_adresse IS NULL
       OR (char_length(constat_dde_adresse) BETWEEN 10 AND 200 AND constat_dde_adresse !~ '[[:cntrl:]]'
           AND constat_dde_adresse = btrim(constat_dde_adresse)))
      AND (constat_dde_active_le IS NULL OR constat_dde_adresse IS NOT NULL)) NOT VALID;
  END IF;
END $$;
ALTER TABLE signalements_qr_cabinets VALIDATE CONSTRAINT signalements_qr_cabinets_constat_dde_valide;

-- ── 2. Écriture du réglage (route du super admin), en une transaction avec son journal ──
-- L'état demandé est complet : proposition active ou non, logo accordé ou non, adresse ('' ou NULL : aucune). Une date
-- déjà posée est gardée (réactiver n'est pas redater un réglage resté actif). Rien de changé : rien d'écrit ni de
-- journalisé (modifie = false).
CREATE OR REPLACE FUNCTION signalements_qr_regler_constat_dde_cabinet(
  p_cabinet uuid, p_active boolean, p_logo boolean, p_adresse text, p_acteur uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_active_le  timestamptz;
  v_logo_le    timestamptz;
  v_adresse    text;
  v_n_active   timestamptz;
  v_n_logo     timestamptz;
  v_n_adresse  text := nullif(btrim(coalesce(p_adresse, '')), '');
  v_champs     text[] := '{}';
  v_details    jsonb := '{}'::jsonb;
BEGIN
  IF p_cabinet IS NULL OR p_acteur IS NULL OR p_active IS NULL OR p_logo IS NULL THEN
    RAISE EXCEPTION 'parametre_invalide' USING ERRCODE = '22023';
  END IF;
  SELECT k.constat_dde_active_le, k.constat_dde_logo_le, k.constat_dde_adresse
    INTO v_active_le, v_logo_le, v_adresse
    FROM signalements_qr_cabinets k WHERE k.id = p_cabinet FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'a_reverifier' USING ERRCODE = 'P0001';
  END IF;
  IF p_active AND v_n_adresse IS NULL THEN
    RAISE EXCEPTION 'adresse_requise' USING ERRCODE = '23514';
  END IF;

  v_n_active := CASE WHEN NOT p_active THEN NULL ELSE coalesce(v_active_le, now()) END;
  v_n_logo   := CASE WHEN NOT p_logo THEN NULL ELSE coalesce(v_logo_le, now()) END;
  IF (v_n_active IS NULL) <> (v_active_le IS NULL) THEN
    v_champs  := array_append(v_champs, 'constat_dde_active');
    v_details := v_details || jsonb_build_object('constat_dde', CASE WHEN p_active THEN 'active' ELSE 'desactive' END);
  END IF;
  IF (v_n_logo IS NULL) <> (v_logo_le IS NULL) THEN
    v_champs  := array_append(v_champs, 'constat_dde_logo');
    v_details := v_details || jsonb_build_object('constat_dde_logo', CASE WHEN p_logo THEN 'accorde' ELSE 'retire' END);
  END IF;
  IF v_n_adresse IS DISTINCT FROM v_adresse THEN
    v_champs := array_append(v_champs, 'constat_dde_adresse');
  END IF;

  IF cardinality(v_champs) > 0 THEN
    UPDATE signalements_qr_cabinets
       SET constat_dde_active_le = v_n_active, constat_dde_logo_le = v_n_logo, constat_dde_adresse = v_n_adresse
     WHERE id = p_cabinet;                         -- 23514 (contrainte) si l'adresse est hors forme
    INSERT INTO signalements_qr_journal (cabinet_id, acteur_id, acteur_profil, action, champs, details)
    VALUES (p_cabinet, p_acteur, 'super_admin', 'cabinet.modifie', v_champs, v_details);
  END IF;
  RETURN jsonb_build_object('active_le', v_n_active, 'logo_le', v_n_logo, 'adresse', v_n_adresse,
                            'modifie', cardinality(v_champs) > 0);
END $fn$;

-- ── 3. Droits : EXECUTE réservé à service_role (signature complète) ; table redite sans droit pour anon et authenticated ──
REVOKE EXECUTE ON FUNCTION signalements_qr_regler_constat_dde_cabinet(uuid, boolean, boolean, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION signalements_qr_regler_constat_dde_cabinet(uuid, boolean, boolean, text, uuid) TO service_role;
REVOKE ALL ON signalements_qr_cabinets FROM anon, authenticated;

-- PostgREST relit le schéma : colonnes et fonction utilisables sans redémarrage.
NOTIFY pgrst, 'reload schema';
