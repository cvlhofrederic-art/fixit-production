-- 20261129j_chantiers_btp_jours_travail.sql
--
-- Jours de travail d'une obra (demandes de Frédéric du 29/11/2026) : « Module obras, doit prendre en charge
-- unicamente os dias úteis (também posso escolher manualmente de adicionar ao criar a obra ou depois quando eu quiser
-- de marcar os sábados e domingos) », puis « quand tu crées l'obra, quem vai estar na obra em que dias ».
--
-- Une seule colonne, qui ne garde que ce qui diffère du défaut (du lundi au vendredi, toute l'équipe habituelle) :
--   { "semaine": [1, 2, 3, 4, 5, 6], "membres": { "<uuid membre>": [1, 3, 5] } }
--   semaine : jours de la semaine travaillés sur l'obra (1 = lundi … 7 = dimanche) ;
--   membres : jours de la semaine d'un employé de l'équipe habituelle (membres_ids) qui ne vient pas tous les jours.
-- Lue par l'écran Obras (durée en jours de travail, date de fin tirée du délai du devis, prolongation, avancement,
-- main-d'œuvre jour par jour : lib/btp/calendrier-obra.ts) et par /api/btp (jours passés figés quand elle change).
--
-- Rejouable. Ne touche à aucune ligne existante (valeur par défaut posée par la colonne, sans réécriture) ni aux
-- droits : chantiers_btp garde sa RLS et ses policies ; l'écriture passe par /api/btp, qui en vérifie la forme
-- (lib/btp/schema-tables-btp.ts). Sans elle, l'écran enregistre une obra du lundi au vendredi et refuse (409) un
-- samedi travaillé ou les jours d'un employé.

alter table public.chantiers_btp
  add column if not exists jours_travail jsonb not null default '{}'::jsonb;

comment on column public.chantiers_btp.jours_travail is
  'Semaine de travail de l''obra et jours de chaque employé : { "semaine": [1-7], "membres": { uuid: [1-7] } } ; {} = du lundi au vendredi, toute l''équipe.';

-- Toujours un objet (jamais une liste, un texte ou un nombre). La colonne étant neuve et remplie par sa valeur par
-- défaut, la contrainte se valide sans attendre.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'chantiers_btp_jours_travail_objet' and conrelid = 'public.chantiers_btp'::regclass
  ) then
    alter table public.chantiers_btp
      add constraint chantiers_btp_jours_travail_objet check (jsonb_typeof(jours_travail) = 'object');
  end if;
end $$;

-- Contrôle (lecture) après exécution :
-- select column_name, data_type, is_nullable, column_default from information_schema.columns
--   where table_schema = 'public' and table_name = 'chantiers_btp' and column_name = 'jours_travail';
-- select convalidated from pg_constraint where conname = 'chantiers_btp_jours_travail_objet';
