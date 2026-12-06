-- ══════════════════════════════════════════════════════════════════════════════
-- Contas d'une société BTP : talões de portagem, faturas, recibos des achats de l'équipe (04/12/2026)
--
-- Demande de Frédéric du 04/12/2026 : quand ses employés achètent (portagens, combustível, materiais…), ils prennent en
-- photo la fatura, le recibo ou le talão, choisissent une catégorie, et l'on sait quel jour et quel mois la dépense a
-- été faite. Code : lib/btp/contas.ts, lib/btp/contas-serveur.ts, app/api/btp/contas.
--
-- 1. Table contas_btp : une dépense. Table contas_btp_fichiers : ses justificatifs (photos, PDF), rangés dans le seau.
--    Lues et écrites par le serveur SEUL (service role) : RLS activée sans aucune policy, et tous les droits retirés à
--    anon et authenticated. Le serveur décide de ce que chacun voit : la gestion (module « contas » en Complet) toute la
--    société, un employé ses propres contas.
--    - owner_id : la société (compte titulaire), comme les autres tables *_btp ; ON DELETE CASCADE avec le compte.
--    - auteur_id : le compte qui a enregistré la conta (sans clé étrangère : un employé qui supprime son compte ne fait
--      pas disparaître les dépenses de son employeur).
--    - membre_id : la fiche de l'employé qui a fait la dépense (choisie par la gestion, ou celle du compte de l'employé,
--      reliée par l'adresse e-mail) ; nom_employe garde son nom tel qu'il était. ON DELETE SET NULL : la conta reste.
--    - chantier_id : l'obra, facultative ; ON DELETE SET NULL.
--    - paye_par : « societe » (carte, Via Verde, compte du fournisseur) ou « employe » (avancé de sa poche, à lui
--      rembourser) ; rembourse_le : date du remboursement, seulement pour une dépense avancée par l'employé.
-- 2. Seau Storage privé contas-btp (10 Mio, PDF et images) : aucune policy sur storage.objects, seul le serveur y
--    dépose ({société}/{conta}_{fichier}, à plat) et signe des adresses de 10 minutes.
--
-- Rejouable : create table if not exists, create index if not exists, insert … on conflict do nothing.
-- Exige chantiers_btp et membres_btp (tables d'origine du BTP). Rien d'autre n'est touché.
-- Retour arrière : docs/rollback-procedures.md, section « Migration 20261204c ».
-- ══════════════════════════════════════════════════════════════════════════════

set local lock_timeout = '5s';

-- 1. Tables
CREATE TABLE IF NOT EXISTS public.contas_btp (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id        UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  auteur_id       UUID NOT NULL,
  membre_id       UUID REFERENCES public.membres_btp(id) ON DELETE SET NULL,
  nom_employe     TEXT NOT NULL CHECK (char_length(btrim(nom_employe)) BETWEEN 1 AND 120),
  date_depense    DATE NOT NULL CHECK (date_depense >= DATE '2000-01-01'),
  categorie       TEXT NOT NULL CHECK (categorie IN (
                    'peage', 'carburant', 'materiaux', 'outillage', 'repas', 'hebergement', 'stationnement',
                    'entretien_vehicule', 'transport', 'autre')),
  -- Valeur payée, IVA / TVA comprise, telle qu'imprimée sur le justificatif.
  valeur          NUMERIC(10, 2) NOT NULL CHECK (valeur > 0),
  fournisseur     TEXT CHECK (fournisseur IS NULL OR char_length(fournisseur) <= 120),
  description     TEXT CHECK (description IS NULL OR char_length(description) <= 500),
  chantier_id     UUID REFERENCES public.chantiers_btp(id) ON DELETE SET NULL,
  paye_par        TEXT NOT NULL DEFAULT 'societe' CHECK (paye_par IN ('societe', 'employe')),
  rembourse_le    DATE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT contas_btp_remboursement_check CHECK (rembourse_le IS NULL OR paye_par = 'employe')
);

CREATE TABLE IF NOT EXISTS public.contas_btp_fichiers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conta_id        UUID NOT NULL REFERENCES public.contas_btp(id) ON DELETE CASCADE,
  owner_id        UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  chemin          TEXT NOT NULL UNIQUE CHECK (char_length(chemin) BETWEEN 1 AND 200),
  nom_fichier     TEXT NOT NULL CHECK (char_length(nom_fichier) BETWEEN 1 AND 200),
  type_mime       TEXT NOT NULL CHECK (type_mime IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  taille          INTEGER NOT NULL CHECK (taille > 0 AND taille <= 10485760),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lecture d'un mois de la société, et des contas d'un employé (les siennes, celles enregistrées à son nom).
CREATE INDEX IF NOT EXISTS idx_contas_btp_societe_date ON public.contas_btp (owner_id, date_depense DESC);
CREATE INDEX IF NOT EXISTS idx_contas_btp_auteur ON public.contas_btp (owner_id, auteur_id, date_depense DESC);
-- Clés étrangères : la suppression d'une fiche employé ou d'une obra ne parcourt pas toute la table.
CREATE INDEX IF NOT EXISTS idx_contas_btp_membre ON public.contas_btp (membre_id) WHERE membre_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contas_btp_chantier ON public.contas_btp (chantier_id) WHERE chantier_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contas_btp_fichiers_conta ON public.contas_btp_fichiers (conta_id);
CREATE INDEX IF NOT EXISTS idx_contas_btp_fichiers_owner ON public.contas_btp_fichiers (owner_id);

ALTER TABLE public.contas_btp ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contas_btp_fichiers ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.contas_btp FROM anon;
    REVOKE ALL ON public.contas_btp_fichiers FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.contas_btp FROM authenticated;
    REVOKE ALL ON public.contas_btp_fichiers FROM authenticated;
  END IF;
END $$;

COMMENT ON TABLE public.contas_btp IS
  'Contas BTP : dépenses de l''équipe (portagens, combustível, materiais…). Serveur seul : RLS sans policy (lib/btp/contas.ts).';
COMMENT ON TABLE public.contas_btp_fichiers IS
  'Justificatifs des contas BTP (seau contas-btp). Serveur seul : RLS sans policy (lib/btp/contas.ts).';

-- 2. Seau Storage privé
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('contas-btp', 'contas-btp', false, 10485760,
          ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'storage.buckets : privilèges insuffisants pour créer le seau "contas-btp" — à créer via Dashboard > Storage > New bucket (privé, public = false, 10 Mo, PDF/JPEG/PNG/WEBP).';
END $$;

-- ── Contrôle (lecture, à lancer après) ──────────────────────────────────────────
-- select
--   (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'contas_btp') as colonnes,            -- 15
--   (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'contas_btp_fichiers') as colonnes_f, -- 8
--   (select relrowsecurity from pg_class where oid = 'public.contas_btp'::regclass) as rls,                                               -- true
--   (select count(*) from pg_policies where schemaname = 'public' and tablename in ('contas_btp', 'contas_btp_fichiers')) as policies,    -- 0
--   has_table_privilege('authenticated', 'public.contas_btp', 'SELECT') as lecture_client,                                              -- false
--   (select public::text from storage.buckets where id = 'contas-btp') as seau_public;                                                   -- false
