-- ══════════════════════════════════════════════════════════════════════════════
-- Documents d'une obra pour l'équipe : matériaux à acheter, planning, fiches techniques (18/12/2026)
--
-- Demande de Frédéric du 18/12/2026 : dans l'appli Vitfix Equipa, l'employé ouvre une obra et y trouve les documents
-- envoyés par la direction (matériaux à acheter, planning, PDF sur les matériaux et leur mode d'emploi). La direction
-- (tout compte qui modifie les obras) les dépose depuis l'écran Obras ; les salariés affectés à l'obra les lisent dans
-- l'appli, sans pouvoir les modifier. Code : lib/btp/documents-obra.ts, app/api/btp/documents-obra,
-- app/api/btp/equipa/obra.
--
-- 1. Table documents_obra_btp, lue et écrite par le serveur SEUL (service role) : RLS activée sans aucune policy, et
--    tous les droits retirés à anon et authenticated. Un salarié ne lit jamais la table avec sa session : le serveur
--    décide de ce qu'il voit (les obras « En cours » qui lui sont affectées, la règle du pointage).
--    - owner_id : la société (compte titulaire), comme les autres tables *_btp ; ON DELETE CASCADE avec le compte.
--    - chantier_id : l'obra. NO ACTION (et non CASCADE) : une obra qui porte encore des documents ne se supprime pas
--      (message clair à l'écran, lib/btp/erreurs-base-btp.ts) ; sans cela, la suppression de l'obra laisserait ses
--      fichiers dans le seau, désignés par rien. NO ACTION et non RESTRICT : le contrôle a lieu en fin d'ordre, si bien
--      que la suppression du compte de la société, qui efface par cascade ses obras ET ses documents, passe sans erreur
--      quel que soit l'ordre des deux cascades.
-- 2. Seau Storage privé documents-obra (10 Mio, PDF et images) : aucune policy sur storage.objects, seul le serveur y
--    dépose et signe des adresses de 10 minutes.
--
-- Rejouable : create table if not exists, create index if not exists, insert … on conflict do nothing.
-- Rien d'autre n'est touché. Retour arrière : docs/rollback-procedures.md, section « Migration 20261218 ».
-- ══════════════════════════════════════════════════════════════════════════════

set local lock_timeout = '5s';

-- 1. Table
CREATE TABLE IF NOT EXISTS public.documents_obra_btp (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  chantier_id  UUID NOT NULL REFERENCES public.chantiers_btp(id) ON DELETE NO ACTION,
  categorie    TEXT NOT NULL CHECK (categorie IN ('materiais', 'planeamento', 'fichas_tecnicas', 'outro')),
  titre        TEXT NOT NULL CHECK (char_length(titre) BETWEEN 1 AND 160),
  chemin       TEXT NOT NULL UNIQUE CHECK (char_length(chemin) BETWEEN 1 AND 200),
  nom_fichier  TEXT NOT NULL CHECK (char_length(nom_fichier) BETWEEN 1 AND 200),
  type_mime    TEXT NOT NULL CHECK (type_mime IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  taille       INTEGER NOT NULL CHECK (taille > 0 AND taille <= 10485760),
  -- Compte qui a déposé le document (gérant, co-gérant, secrétaire…).
  depose_par   UUID NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documents_obra_btp_obra
  ON public.documents_obra_btp (owner_id, chantier_id, created_at DESC);
-- La clé étrangère vers chantiers_btp : index pour que la suppression d'une obra ne parcoure pas toute la table.
CREATE INDEX IF NOT EXISTS idx_documents_obra_btp_chantier_id
  ON public.documents_obra_btp (chantier_id);

ALTER TABLE public.documents_obra_btp ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.documents_obra_btp FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.documents_obra_btp FROM authenticated;
  END IF;
END $$;

COMMENT ON TABLE public.documents_obra_btp IS
  'Documents d''une obra pour l''équipe (matériaux, planning, fiches techniques). Serveur seul : RLS sans policy (lib/btp/documents-obra.ts).';

-- 2. Seau Storage privé
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('documents-obra', 'documents-obra', false, 10485760,
          ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'storage.buckets : privilèges insuffisants pour créer le seau "documents-obra" — à créer via Dashboard > Storage > New bucket (privé, public = false, 10 Mo, PDF/JPEG/PNG/WEBP).';
END $$;

-- ── Contrôle (lecture, à lancer après) ──────────────────────────────────────────
-- select
--   (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'documents_obra_btp') as colonnes,  -- 11
--   (select relrowsecurity from pg_class where oid = 'public.documents_obra_btp'::regclass) as rls,                                   -- true
--   (select count(*) from pg_policies where schemaname = 'public' and tablename = 'documents_obra_btp') as policies,                 -- 0
--   has_table_privilege('authenticated', 'public.documents_obra_btp', 'SELECT') as lecture_client,                                -- false
--   (select public::text from storage.buckets where id = 'documents-obra') as seau_public;                                         -- false
