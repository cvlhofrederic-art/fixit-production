-- ══════════════════════════════════════════════════════════════════════════════
-- Vitfix Signal (09/12/2026) — constat amiable dégât des eaux : liens d'invitation de l'autre partie et réglages de
-- l'outil du cabinet (couleurs, lien).
--
-- Conception validée le 09/12/2026 : l'outil du constat, ouvert depuis les pages de signalement du cabinet (français
-- seulement), prend les couleurs du cabinet et peut créer un lien d'invitation pour que l'autre partie remplisse sa
-- partie (le voisin, par le téléphone du résident ; le syndic, par e-mail). Contenu :
-- 1. Trois colonnes sur signalements_qr_cabinets, nullables, sans valeur par défaut :
--      constat_dde_couleur_principale, constat_dde_couleur_accent : couleur « #rrggbb » en minuscules (le serveur
--        normalise la saisie) ; NULL : couleur par défaut de l'outil ;
--      constat_dde_lien_active_le : date d'activation du lien d'invitation ; NULL : pas de lien (défaut).
--    Rien n'est activé par cette migration.
-- 2. Table signalements_qr_constat_liens, une ligne par invitation, rattachée au signalement (et à sa copropriété) dont
--    la preuve a servi à la créer. Seules les EMPREINTES (SHA-256, hexadécimal minuscule) du jeton du lien et de la clé
--    de suivi de la partie A sont écrites, jamais le jeton ni la clé. instantane : les réponses de la partie A montrées
--    à l'invité (20 000 octets au plus) ; reponse : celle de l'invité, signature comprise (80 000 octets au plus),
--    gardée jusqu'à sa reprise par la partie A. Tailles comptées en octets du texte du jsonb (espace après chaque « : »
--    et chaque « , »). Validité : 30 jours au plus (expire_le) ; annulable (annule_le) ; une seule réponse
--    (repondu_le) ; reprise (repris_le, la réponse effacée par le serveur). Signalement ou copropriété supprimés : leurs
--    liens partent avec eux (ON DELETE CASCADE). Une seule invitation du syndic par signalement, annulée ou reprise
--    comprise : index unique partiel idx_signalements_qr_constat_liens_syndic_unique (signalement_id, pour les lignes
--    dont le rôle est « syndic »). De deux créations simultanées, la seconde échoue en 23505 et le serveur répond 409
--    syndic_deja_invite : l'invitation est déjà enregistrée. Les liens du voisin ne sont pas touchés par cet index
--    (trois liens par signalement, comptés par le serveur).
-- 3. Conservation : signalements_qr_constat_liens_purger() supprime les liens expirés (expire_le <= now()), eux seuls,
--    et rend leur nombre ; lancée chaque jour par le serveur (route du cron des purges de Vitfix Signal), relancée, elle
--    ne trouve plus rien. Une réponse reste donc 30 jours au plus, plus l'attente de la purge suivante. Un lien annulé
--    ou repris reste jusqu'à son expiration, pour rester compté dans les plafonds de création (un signalement ne
--    retrouve ni ses liens ni son invitation en annulant) ; le serveur le vide à l'annulation ou à la reprise : réponse
--    à NULL, instantané à {}, nom du créateur à '' (la contrainte du nom ne fixe qu'un maximum). Elle n'écrit pas de
--    ligne au journal (liste fermée des actions non touchée) ; le serveur note le nombre.
-- 4. Réglage : signalements_qr_regler_constat_signaleau_cabinet(cabinet, couleur principale, couleur accent, lien,
--    acteur) écrit les trois colonnes en une transaction avec son journal, comme signalements_qr_regler_constat_dde_cabinet
--    (20261207d) : couleur '' ou NULL = couleur par défaut ; date du lien gardée si le lien est déjà actif ; rien de
--    changé : ni écriture ni journal. Journal : action EXISTANTE cabinet.modifie, champs parmi
--    {constat_dde_couleur_principale, constat_dde_couleur_accent, constat_dde_lien}, détails en énumérations seulement
--    ({ constat_dde_lien: active | desactive }) ; jamais une couleur. Rend { couleur_principale, couleur_accent,
--    lien_le }. Erreurs levées : P0001 (a_reverifier : cabinet introuvable), 22023 (parametre_invalide), 23514 (couleur
--    hors forme, par la contrainte) ; jamais renvoyées telles quelles au navigateur.
--
-- Droits : RLS activée sur la table des liens, SANS politique, tous ses droits retirés à PUBLIC, anon et authenticated :
-- lue et écrite par la clé service seule (routes app/api/vitfixsignal/constat/*). Droits de la table des cabinets
-- retirés de nouveau à anon et authenticated (redit pour les colonnes nouvelles). Les deux fonctions sont SECURITY
-- INVOKER, retirées à PUBLIC, anon et authenticated, ouvertes à service_role seul.
--
-- Additive et rejouable : CREATE TABLE / INDEX / UNIQUE INDEX IF NOT EXISTS, ADD COLUMN IF NOT EXISTS, contrainte de la table des
-- cabinets créée seulement si absente de pg_constraint, en NOT VALID puis VALIDATE (les lignes existantes ont ces
-- colonnes à NULL), CREATE OR REPLACE FUNCTION ; ni DROP, ni trigger, ni écriture de données. Ni BEGIN ni COMMIT :
-- l'outil qui l'applique ouvre la transaction ; délai de verrou borné (la clé étrangère vers signalements_qr y pose un
-- verrou) : table occupée, la migration échoue sans rien changer et se rejoue.
-- NON APPLIQUÉE. À appliquer en production SEULEMENT sur demande explicite, APRÈS 20261111_signalements_qr_gestionnaires.sql
-- (cabinets, journal) ; sans lien avec 20261113, 20261114, 20261119, 20261207 (clôture) ni 20261207d (constat) : ordre
-- indifférent avec elles. Tant qu'elle manque, le code qui s'en sert doit se replier : colonnes absentes (42703,
-- PGRST204) → couleurs par défaut et pas de lien ; table absente (42P01, PGRST205) → pas de lien ; fonction absente
-- (42883 pour PostgreSQL, PGRST202 pour PostgREST) → réglage des couleurs ou du lien refusé par 409 migration_requise
-- sans rien écrire (le réglage du 07/12/2026 seul reste servi), purge des liens : rien à faire ; replis journalisés.
-- Contrôle : tests/migrations/signalements_qr_constat_liens.test.ts (texte) et
-- tests/migrations/signalements_qr_constat_liens.execution.test.ts (exécution sur PostgreSQL).
-- ══════════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '5s';

-- ── 1. Réglages de l'outil sur le cabinet ──
ALTER TABLE signalements_qr_cabinets ADD COLUMN IF NOT EXISTS constat_dde_couleur_principale TEXT;
ALTER TABLE signalements_qr_cabinets ADD COLUMN IF NOT EXISTS constat_dde_couleur_accent TEXT;
ALTER TABLE signalements_qr_cabinets ADD COLUMN IF NOT EXISTS constat_dde_lien_active_le TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'signalements_qr_cabinets_constat_dde_couleurs'
                 AND conrelid = 'signalements_qr_cabinets'::regclass) THEN
    -- « #rrggbb » en minuscules : une seule écriture par couleur, comparée telle quelle.
    ALTER TABLE signalements_qr_cabinets ADD CONSTRAINT signalements_qr_cabinets_constat_dde_couleurs CHECK (
      (constat_dde_couleur_principale IS NULL OR constat_dde_couleur_principale ~ '^#[0-9a-f]{6}$')
      AND (constat_dde_couleur_accent IS NULL OR constat_dde_couleur_accent ~ '^#[0-9a-f]{6}$')) NOT VALID;
  END IF;
END $$;
ALTER TABLE signalements_qr_cabinets VALIDATE CONSTRAINT signalements_qr_cabinets_constat_dde_couleurs;

COMMENT ON COLUMN signalements_qr_cabinets.constat_dde_couleur_principale IS 'Constat amiable dégât des eaux : couleur principale de l''outil (#rrggbb, minuscules) ; NULL : couleur par défaut.';
COMMENT ON COLUMN signalements_qr_cabinets.constat_dde_couleur_accent IS 'Constat amiable dégât des eaux : couleur d''accent de l''outil (#rrggbb, minuscules) ; NULL : couleur par défaut.';
COMMENT ON COLUMN signalements_qr_cabinets.constat_dde_lien_active_le IS 'Constat amiable dégât des eaux : date d''activation du lien d''invitation de l''autre partie ; NULL : pas de lien (défaut).';

-- ── 2. Liens d'invitation de l'autre partie ──
CREATE TABLE IF NOT EXISTS signalements_qr_constat_liens (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jeton_empreinte  TEXT NOT NULL,                          -- SHA-256 du jeton du lien, jamais le jeton
  suivi_empreinte  TEXT NOT NULL,                          -- SHA-256 de la clé de suivi de la partie A, jamais la clé
  signalement_id   UUID NOT NULL REFERENCES signalements_qr(id) ON DELETE CASCADE,
  copropriete_id   UUID NOT NULL REFERENCES signalements_qr_coproprietes(id) ON DELETE CASCADE,
  role             TEXT NOT NULL,                          -- l'invité : le voisin ou le syndic
  partie           TEXT NOT NULL,                          -- la partie du constat qu'il remplit
  createur_nom     TEXT NOT NULL,                          -- nom de la partie A, montré à l'invité ; '' une fois vidé
  instantane       JSONB NOT NULL,                         -- réponses de la partie A montrées à l'invité
  reponse          JSONB,                                  -- réponse de l'invité, jusqu'à sa reprise
  cree_le          TIMESTAMPTZ NOT NULL DEFAULT now(),
  expire_le        TIMESTAMPTZ NOT NULL,
  annule_le        TIMESTAMPTZ,
  repondu_le       TIMESTAMPTZ,
  repris_le        TIMESTAMPTZ,
  CONSTRAINT signalements_qr_constat_liens_jeton_unique UNIQUE (jeton_empreinte),
  CONSTRAINT signalements_qr_constat_liens_empreintes_format
    CHECK (jeton_empreinte ~ '^[0-9a-f]{64}$' AND suivi_empreinte ~ '^[0-9a-f]{64}$'),
  CONSTRAINT signalements_qr_constat_liens_role_valeurs CHECK (role IN ('voisin', 'syndic')),
  CONSTRAINT signalements_qr_constat_liens_partie_valeurs CHECK (partie IN ('A', 'B')),
  CONSTRAINT signalements_qr_constat_liens_createur_nom_longueur CHECK (char_length(createur_nom) <= 120),
  CONSTRAINT signalements_qr_constat_liens_instantane_taille CHECK (octet_length(instantane::text) <= 20000),
  CONSTRAINT signalements_qr_constat_liens_reponse_taille CHECK (reponse IS NULL OR octet_length(reponse::text) <= 80000),
  CONSTRAINT signalements_qr_constat_liens_duree CHECK (expire_le <= cree_le + interval '30 days')
);
-- Liens d'un signalement (plafond par signalement, suivi) ; clé étrangère de la copropriété (sans index, chaque
-- suppression d'une copropriété parcourrait la table) ; expiration (purge).
CREATE INDEX IF NOT EXISTS idx_signalements_qr_constat_liens_signalement
  ON signalements_qr_constat_liens (signalement_id);
CREATE INDEX IF NOT EXISTS idx_signalements_qr_constat_liens_copropriete
  ON signalements_qr_constat_liens (copropriete_id);
CREATE INDEX IF NOT EXISTS idx_signalements_qr_constat_liens_expire
  ON signalements_qr_constat_liens (expire_le);
-- Une seule invitation du syndic par signalement, quel que soit son état (annulée ou reprise, elle reste jusqu'à son
-- expiration) : la base tranche entre deux créations simultanées (23505 pour la seconde). La table naît dans cette
-- migration : elle est vide quand l'index est créé.
CREATE UNIQUE INDEX IF NOT EXISTS idx_signalements_qr_constat_liens_syndic_unique
  ON signalements_qr_constat_liens (signalement_id) WHERE role = 'syndic';

COMMENT ON TABLE signalements_qr_constat_liens IS 'Vitfix Signal : liens d''invitation de l''autre partie du constat amiable dégât des eaux (empreintes du jeton et de la clé de suivi, jamais les valeurs) ; 30 jours au plus, supprimés à leur expiration ; annulés ou repris : vidés (réponse, instantané) et gardés jusque-là.';
COMMENT ON COLUMN signalements_qr_constat_liens.instantane IS 'Réponses de la partie A montrées à l''invité (20 000 octets au plus, texte du jsonb) ; vidé ({}) à l''annulation ou à la reprise.';
COMMENT ON COLUMN signalements_qr_constat_liens.reponse IS 'Réponse de l''invité, signature comprise (80 000 octets au plus, texte du jsonb) ; effacée à la reprise par la partie A ou à l''annulation.';

-- ── 3. Conservation : liens expirés supprimés (un lien annulé ou repris reste, vidé, jusqu'à son expiration) ──
CREATE OR REPLACE FUNCTION signalements_qr_constat_liens_purger() RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_n integer;
BEGIN
  DELETE FROM signalements_qr_constat_liens
   WHERE expire_le <= now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $fn$;

-- ── 4. Écriture des réglages (route du super admin), en une transaction avec son journal ──
-- L'état demandé est complet : couleurs ('' ou NULL : couleur par défaut), lien actif ou non. Une date de lien déjà posée
-- est gardée (réactiver n'est pas redater un lien resté actif). Rien de changé : rien d'écrit ni de journalisé.
CREATE OR REPLACE FUNCTION signalements_qr_regler_constat_signaleau_cabinet(
  p_cabinet uuid, p_couleur_principale text, p_couleur_accent text, p_lien boolean, p_acteur uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $fn$
DECLARE
  v_principale    text;
  v_accent        text;
  v_lien_le       timestamptz;
  v_n_principale  text := nullif(btrim(coalesce(p_couleur_principale, '')), '');
  v_n_accent      text := nullif(btrim(coalesce(p_couleur_accent, '')), '');
  v_n_lien        timestamptz;
  v_champs        text[] := '{}';
  v_details       jsonb := '{}'::jsonb;
BEGIN
  IF p_cabinet IS NULL OR p_acteur IS NULL OR p_lien IS NULL THEN
    RAISE EXCEPTION 'parametre_invalide' USING ERRCODE = '22023';
  END IF;
  SELECT k.constat_dde_couleur_principale, k.constat_dde_couleur_accent, k.constat_dde_lien_active_le
    INTO v_principale, v_accent, v_lien_le
    FROM signalements_qr_cabinets k WHERE k.id = p_cabinet FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'a_reverifier' USING ERRCODE = 'P0001';
  END IF;

  v_n_lien := CASE WHEN NOT p_lien THEN NULL ELSE coalesce(v_lien_le, now()) END;
  IF v_n_principale IS DISTINCT FROM v_principale THEN
    v_champs := array_append(v_champs, 'constat_dde_couleur_principale');
  END IF;
  IF v_n_accent IS DISTINCT FROM v_accent THEN
    v_champs := array_append(v_champs, 'constat_dde_couleur_accent');
  END IF;
  IF (v_n_lien IS NULL) <> (v_lien_le IS NULL) THEN
    v_champs  := array_append(v_champs, 'constat_dde_lien');
    v_details := v_details || jsonb_build_object('constat_dde_lien', CASE WHEN p_lien THEN 'active' ELSE 'desactive' END);
  END IF;

  IF cardinality(v_champs) > 0 THEN
    UPDATE signalements_qr_cabinets
       SET constat_dde_couleur_principale = v_n_principale, constat_dde_couleur_accent = v_n_accent,
           constat_dde_lien_active_le = v_n_lien
     WHERE id = p_cabinet;                         -- 23514 (contrainte) si une couleur est hors forme
    INSERT INTO signalements_qr_journal (cabinet_id, acteur_id, acteur_profil, action, champs, details)
    VALUES (p_cabinet, p_acteur, 'super_admin', 'cabinet.modifie', v_champs, v_details);
  END IF;
  RETURN jsonb_build_object('couleur_principale', v_n_principale, 'couleur_accent', v_n_accent, 'lien_le', v_n_lien);
END $fn$;

-- ── 5. Droits : RLS sans politique ; clé service seule (table et fonctions, signatures complètes) ──
ALTER TABLE signalements_qr_constat_liens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON signalements_qr_constat_liens FROM PUBLIC, anon, authenticated;
REVOKE ALL ON signalements_qr_cabinets FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION signalements_qr_constat_liens_purger() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION signalements_qr_constat_liens_purger() TO service_role;
REVOKE EXECUTE ON FUNCTION signalements_qr_regler_constat_signaleau_cabinet(uuid, text, text, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION signalements_qr_regler_constat_signaleau_cabinet(uuid, text, text, boolean, uuid) TO service_role;

-- PostgREST relit le schéma : table, colonnes et fonctions utilisables sans redémarrage.
NOTIFY pgrst, 'reload schema';
