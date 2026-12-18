-- ══════════════════════════════════════════════════════════════════════════════
-- Outillage BTP : points nommés, et outils rangés dans un véhicule (28/11/2026). Demande de Frédéric du 28/11/2026 :
-- « les viaturas doivent être séparées des ferramentas, et chaque viatura peut avoir des ferramentas ; je peux aussi
-- créer un ponto de obra, lui donner le nom que je veux et indiquer sa morada dans la liste, et le supprimer quand je
-- veux ; les ferramentas, je peux les déplacer à l'armazém par exemple. »
--
-- 1. outillage_points_btp (table NOUVELLE) : les points nommés de la société, au nom libre et à l'adresse libre
--    (« Armazém de Águeda », « Estaleiro do Porto », un ponto de obra…). Supprimable à tout moment : la route ramène
--    d'abord au dépôt ce qui s'y trouve ; la clé étrangère (on delete set null) n'en est que le filet.
-- 2. outillage_btp, deux colonnes NOUVELLES, vides pour toutes les lignes existantes :
--      point_id   : le point nommé où se trouve l'outil ou le véhicule ;
--      viatura_id : le véhicule dans lequel l'outil est rangé (un outil seulement : jamais un véhicule dans un véhicule).
--    Un élément est à un seul endroit : un chantier (chantier_id), un point (point_id), un véhicule (viatura_id), ou
--    aucun des trois = au dépôt (armazém), comme avant. Un outil rangé dans un véhicule le suit : il est sur le chantier
--    où se trouve le véhicule, et son encarregado le vérifie le vendredi.
--    Contraintes : num_nonnulls(chantier_id, point_id, viatura_id) <= 1 et viatura_id seulement pour un outil, toutes
--    deux vraies pour les lignes existantes (seul chantier_id peut y être rempli). Que viatura_id désigne bien un
--    véhicule de la même société, et point_id un point de la même société, c'est la route qui le contrôle (comme
--    chantier_id).
--
-- RLS active SANS policy et droits retirés à anon et authenticated, comme outillage_btp (20261126) : seule la route
-- serveur /api/btp/outillage (service role) lit et écrit.
--
-- Rien d'autre : une table nouvelle, deux colonnes nouvelles (vides), deux contraintes et trois index nouveaux ; aucune
-- ligne existante modifiée, aucune policy ni aucun droit existant changé.
-- Contrôle sur une vraie base : tests/migrations/btp_outillage_points_viaturas.execution.test.ts.
-- Retour arrière : docs/rollback-procedures.md, section « Migration 20261128e ».
--
-- Nécessite la migration 20261126 (table outillage_btp). Indépendante de la 20261128d (catégories).
-- Sans elle, le code tient : l'écran dit que les points et le rangement dans un véhicule attendent la mise à jour de la
-- base, et la route refuse (409 migration_points) ce qui en a besoin ; le reste du module marche comme avant.
-- Rejouable : relancée, elle ne change rien.
-- ══════════════════════════════════════════════════════════════════════════════

begin;

set local lock_timeout = '5s';

create table if not exists public.outillage_points_btp (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users(id) on delete cascade,
  nom        text not null,
  adresse    text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint outillage_points_btp_nom_valide check (char_length(btrim(nom)) between 1 and 120),
  constraint outillage_points_btp_adresse_valide check (adresse is null or char_length(adresse) <= 300)
);

create index if not exists outillage_points_btp_societe
  on public.outillage_points_btp (owner_id, created_at);

alter table public.outillage_btp
  add column if not exists point_id uuid references public.outillage_points_btp(id) on delete set null;
alter table public.outillage_btp
  add column if not exists viatura_id uuid references public.outillage_btp(id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'outillage_btp_un_seul_emplacement' and conrelid = 'public.outillage_btp'::regclass) then
    alter table public.outillage_btp
      add constraint outillage_btp_un_seul_emplacement check (num_nonnulls(chantier_id, point_id, viatura_id) <= 1);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'outillage_btp_viatura_pour_un_outil' and conrelid = 'public.outillage_btp'::regclass) then
    alter table public.outillage_btp
      add constraint outillage_btp_viatura_pour_un_outil check (viatura_id is null or (type = 'outil' and viatura_id <> id));
  end if;
end
$$;

-- Ce que contient un véhicule (lecture de l'encarregado, retrait d'un véhicule), et ce qui se trouve à un point
-- (suppression du point : sans index, la remise à vide de la clé étrangère lirait toute la table).
create index if not exists outillage_btp_societe_viatura
  on public.outillage_btp (owner_id, viatura_id)
  where viatura_id is not null;
create index if not exists outillage_btp_point
  on public.outillage_btp (point_id)
  where point_id is not null;

alter table public.outillage_points_btp enable row level security;

comment on table public.outillage_points_btp is
  'Points nommés d''une société BTP (armazém, estaleiro, ponto de obra) où ranger outils et véhicules : nom et adresse libres. Serveur seulement.';
comment on column public.outillage_btp.point_id is
  'Point nommé (outillage_points_btp) où se trouve l''élément ; un seul emplacement parmi chantier_id, point_id, viatura_id ; aucun = au dépôt.';
comment on column public.outillage_btp.viatura_id is
  'Véhicule (outillage_btp de type vehicule, même société) dans lequel l''outil est rangé : il suit le véhicule.';

-- Lecture et écriture par la route serveur seulement (service role, qui contourne la RLS).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.outillage_points_btp from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.outillage_points_btp from authenticated;
  end if;
end
$$;

commit;
