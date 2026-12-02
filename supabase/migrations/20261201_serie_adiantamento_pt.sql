-- ── Série portugaise des faturas de adiantamento : AD au lieu de FA (01/12/2026) ──
-- Demande de Frédéric du 01/12/2026 : « Fatura en PT : les faturas de adjudicação sont marquées FA alors qu'en
-- français c'est AC pour acomptes. Fais pareil avec le bon terme PT. » Le document s'appelle « fatura de adiantamento »
-- (titre du PDF portugais, libellé « Adiantamento » des écrans) : AD comme ADiantamento, de même que AC comme ACompte.
-- FA se lisait « FAtura » et se confondait avec FT, la fatura ordinaire.
--
-- Seul change le préfixe de la série 'acompte' d'un titulaire dont une fiche est en portugais : le reste du corps est
-- celui de 20261122b_numerotation_portugaise_artisans.sql (appliquée en production le 22/11/2026), repris à l'identique.
-- Ce qui ne change pas : les compteurs (doc_sequences, par compte, type et année : la série continue sans trou ni
-- doublon, FA-2026-001 puis AD-2026-002) ; les numéros déjà émis (une fatura émise garde son numéro) ; ORC, FT et NC ;
-- la série française (DEV, FACT, AV, AC) ; l'autorisation, SECURITY DEFINER, search_path ; les droits d'exécution et le
-- propriétaire (CREATE OR REPLACE les garde). Ces préfixes servent à la lecture : aucune série n'est communiquée à l'AT
-- par Vitfix (Decreto-Lei n.º 28/2019).
-- Garde reprise de 20261122b : si la fonction ne peut pas lire profiles_artisan sans être filtrée par la RLS, la
-- migration s'arrête sans rien appliquer. Rejouable.

DO $$
DECLARE
  v_proprietaire oid;
BEGIN
  SELECT p.proowner INTO v_proprietaire
  FROM pg_proc p WHERE p.oid = to_regprocedure('public.next_doc_number(uuid,text,integer)');
  IF v_proprietaire IS NULL THEN
    RETURN;
  END IF;
  IF NOT has_table_privilege(v_proprietaire, 'public.profiles_artisan', 'SELECT') THEN
    RAISE EXCEPTION 'Numérotation portugaise : le propriétaire de next_doc_number ne peut pas lire profiles_artisan ; rien n''est appliqué';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.oid = v_proprietaire AND (r.rolsuper OR r.rolbypassrls))
     AND EXISTS (
       SELECT 1 FROM pg_class c
       WHERE c.oid = 'public.profiles_artisan'::regclass
         AND c.relrowsecurity
         AND (c.relowner <> v_proprietaire OR c.relforcerowsecurity)
     ) THEN
    RAISE EXCEPTION 'Numérotation portugaise : next_doc_number serait filtrée par la RLS de profiles_artisan ; rien n''est appliqué';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.next_doc_number(
  p_artisan_user_id uuid,
  p_doc_type        text,
  p_year            integer DEFAULT (EXTRACT(year FROM now()))::integer
)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_seq            INTEGER;
  v_prefix         TEXT;
  v_caller         UUID;
  v_is_authorized  BOOLEAN := false;
  v_portugal       BOOLEAN;
BEGIN
  v_caller := auth.uid();

  IF current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    v_is_authorized := true;
  ELSIF v_caller IS NOT NULL AND v_caller = p_artisan_user_id THEN
    v_is_authorized := true;
  ELSIF v_caller IS NOT NULL AND EXISTS (
    SELECT 1 FROM pro_team_members
    WHERE user_id    = v_caller
      AND company_id = p_artisan_user_id
      AND is_active  = true
  ) THEN
    v_is_authorized := true;
  END IF;

  IF NOT v_is_authorized THEN
    RAISE EXCEPTION 'unauthorized: caller % cannot generate doc number for artisan %',
      v_caller, p_artisan_user_id
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO doc_sequences (artisan_user_id, doc_type, year, last_seq)
  VALUES (p_artisan_user_id, p_doc_type, p_year, 1)
  ON CONFLICT (artisan_user_id, doc_type, year)
  DO UPDATE SET last_seq = doc_sequences.last_seq + 1
  RETURNING last_seq INTO v_seq;

  -- Titulaire de la série dont une fiche est en portugais (artisan ou société) → préfixes portugais.
  v_portugal := EXISTS (
    SELECT 1 FROM profiles_artisan
    WHERE user_id  = p_artisan_user_id
      AND language = 'pt'
  );

  v_prefix := CASE p_doc_type
    WHEN 'devis'   THEN CASE WHEN v_portugal THEN 'ORC' ELSE 'DEV'  END
    WHEN 'facture' THEN CASE WHEN v_portugal THEN 'FT'  ELSE 'FACT' END
    WHEN 'avoir'   THEN CASE WHEN v_portugal THEN 'NC'  ELSE 'AV'   END
    WHEN 'acompte' THEN CASE WHEN v_portugal THEN 'AD'  ELSE 'AC'   END
  END;

  IF v_prefix IS NULL THEN
    RAISE EXCEPTION 'invalid doc_type: %', p_doc_type USING ERRCODE = '22023';
  END IF;

  RETURN v_prefix || '-' || p_year::TEXT || '-' || LPAD(v_seq::TEXT, 3, '0');
END;
$function$;
