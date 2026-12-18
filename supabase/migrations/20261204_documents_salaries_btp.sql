-- ══════════════════════════════════════════════════════════════════════════════
-- Documents des salariés d'une société BTP : fiches de paie, contrat, avenants, attestations (04/12/2026)
--
-- Demande de Frédéric du 04/12/2026 : chaque employé connecté retrouve ce qui le concerne (fiches de paie, contrat de
-- travail, droits…). Le gérant dépose les documents dans la fiche de l'employé (membres_btp) ; l'employé les lit dans
-- « Mon espace salarié » et peut envoyer un justificatif (absence, arrêt de travail). Le gérant dépose aussi, une seule
-- fois pour tous, les documents de l'entreprise (règlement intérieur, sécurité, notes de service, convention
-- collective) : ligne sans fiche (membre_id vide), lue par tout salarié de la société. Code : lib/btp/documents-salaries.ts,
-- app/api/btp/documents-salaries, app/api/btp/espace-salarie.
--
-- 1. Table documents_salaries_btp, lue et écrite par le serveur SEUL (service role) : RLS activée sans aucune policy,
--    et tous les droits retirés à anon et authenticated. Un salarié ne lit donc jamais la table avec sa session : le
--    serveur décide de ce qu'il voit (sa fiche, reliée à son compte par l'adresse e-mail).
--    - owner_id : la société (compte titulaire), comme les autres tables *_btp ; ON DELETE CASCADE avec le compte.
--    - membre_id : la fiche de l'employé ; vide pour un document de l'entreprise (contrainte « entreprise » : catégories
--      de l'entreprise seulement, jamais déposé par un salarié, sans accusé de lecture). NO ACTION (et non CASCADE) : une fiche qui porte des documents ne se
--      supprime pas, l'écran propose de la désactiver (les fiches de paie sont des pièces à conserver). NO ACTION et non
--      RESTRICT : le contrôle a lieu en fin d'ordre, si bien que la suppression du compte de la société, qui efface
--      par cascade ses fiches ET ses documents, passe sans erreur quel que soit l'ordre des deux cascades.
-- 2. Seau Storage privé documents-salaries (10 Mio, PDF et images) : aucune policy sur storage.objects, seul le serveur
--    y dépose et signe des adresses de 10 minutes.
--
-- Rejouable : create table if not exists, create index if not exists, insert … on conflict do nothing.
-- Rien d'autre n'est touché. Retour arrière : docs/rollback-procedures.md, section « Migration 20261204 ».
-- ══════════════════════════════════════════════════════════════════════════════

set local lock_timeout = '5s';

-- 1. Table
CREATE TABLE IF NOT EXISTS public.documents_salaries_btp (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id           UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  membre_id          UUID REFERENCES public.membres_btp(id) ON DELETE NO ACTION,
  categorie          TEXT NOT NULL CHECK (categorie IN (
                       'fiche_paie', 'contrat', 'avenant', 'attestation', 'sante', 'formation', 'justificatif', 'autre',
                       'reglement', 'securite', 'note_service', 'convention')),
  titre              TEXT NOT NULL CHECK (char_length(titre) BETWEEN 1 AND 160),
  -- Mois d'une fiche de paie : premier jour du mois. Obligatoire pour une fiche de paie.
  periode            DATE CHECK (periode IS NULL OR extract(day FROM periode) = 1),
  chemin             TEXT NOT NULL UNIQUE CHECK (char_length(chemin) BETWEEN 1 AND 200),
  nom_fichier        TEXT NOT NULL CHECK (char_length(nom_fichier) BETWEEN 1 AND 200),
  type_mime          TEXT NOT NULL CHECK (type_mime IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  taille             INTEGER NOT NULL CHECK (taille > 0 AND taille <= 10485760),
  -- Compte qui a déposé le document (gérant, secrétaire, ou l'employé pour un justificatif).
  depose_par         UUID NOT NULL,
  depose_par_salarie BOOLEAN NOT NULL DEFAULT false,
  -- Première ouverture par l'employé (accusé de lecture montré au gérant).
  consulte_le        TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT documents_salaries_btp_periode_paie_check CHECK (categorie <> 'fiche_paie' OR periode IS NOT NULL),
  CONSTRAINT documents_salaries_btp_entreprise_check CHECK (
    membre_id IS NOT NULL
    OR (categorie IN ('reglement', 'securite', 'note_service', 'convention', 'autre')
        AND depose_par_salarie = false AND consulte_le IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_documents_salaries_btp_membre
  ON public.documents_salaries_btp (owner_id, membre_id, created_at DESC);
-- Documents de l'entreprise (membre_id vide) : servis par le premier index (owner_id, membre_id IS NULL).
-- La clé étrangère vers membres_btp : index pour que la suppression d'une fiche ne parcoure pas toute la table.
CREATE INDEX IF NOT EXISTS idx_documents_salaries_btp_membre_id
  ON public.documents_salaries_btp (membre_id);

ALTER TABLE public.documents_salaries_btp ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.documents_salaries_btp FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.documents_salaries_btp FROM authenticated;
  END IF;
END $$;

COMMENT ON TABLE public.documents_salaries_btp IS
  'Documents des salariés BTP (fiches de paie, contrat…). Serveur seul : RLS sans policy (lib/btp/documents-salaries.ts).';

-- 2. Seau Storage privé
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('documents-salaries', 'documents-salaries', false, 10485760,
          ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'storage.buckets : privilèges insuffisants pour créer le seau "documents-salaries" — à créer via Dashboard > Storage > New bucket (privé, public = false, 10 Mo, PDF/JPEG/PNG/WEBP).';
END $$;

-- ── Contrôle (lecture, à lancer après) ──────────────────────────────────────────
-- select
--   (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'documents_salaries_btp') as colonnes,  -- 14
--   (select relrowsecurity from pg_class where oid = 'public.documents_salaries_btp'::regclass) as rls,                                   -- true
--   (select count(*) from pg_policies where schemaname = 'public' and tablename = 'documents_salaries_btp') as policies,                 -- 0
--   has_table_privilege('authenticated', 'public.documents_salaries_btp', 'SELECT') as lecture_client,                                -- false
--   (select public::text from storage.buckets where id = 'documents-salaries') as seau_public;                                         -- false
