-- ══════════════════════════════════════════════════════════════════════════════
-- Agendas BTP (29/11/2026) : plusieurs agendas par société et événements typés. Demande de Frédéric du 28/11/2026 :
-- « il faut pouvoir plusieurs agendas pour le gérant par exemple / Réunions, Rendez-vous (physique et téléphonique on
-- doit pouvoir différencier sur le même agenda) / Début et fin de chantiers », avec les rappels des rendez-vous.
--
-- 1. agendas_btp (une ligne par agenda) : nom, couleur, employé à qui il appartient (membre_id, facultatif : « Agenda
--    du gérant », « Agenda commercial »…), ordre d'affichage. Un agenda retiré garde sa ligne (archive_le) : ses
--    événements passés restent lisibles dans l'export.
-- 2. evenements_agenda_btp (une ligne par événement) : agenda, type (reunion | rdv_physique | rdv_telephone | autre),
--    titre, date, heure de début et de fin (ou journée entière), interlocuteur, téléphone (rendez-vous téléphonique),
--    adresse (rendez-vous physique, réunion), chantier concerné, notes, rappel (minutes avant le début, vide = aucun),
--    statut (prevu | fait | annule), qui l'a créé.
--    Le début et la fin des chantiers ne sont PAS copiés ici : l'agenda les lit dans chantiers_btp (date_debut,
--    date_fin), une seule source de vérité. chantier_id sans clé étrangère, comme outillage_btp : un chantier supprimé
--    ne doit ni effacer le rendez-vous ni faire échouer la suppression.
--
-- RLS active SANS policy et droits retirés à anon et authenticated, comme outillage_btp (20261126) : seule la route
-- serveur /api/btp/agenda (service role) lit et écrit, et c'est elle qui vérifie les droits (module `calendar` :
-- lecture en READ, écriture en FULL).
--
-- Rien d'autre : deux tables NOUVELLES, aucune table existante touchée, aucune ligne insérée, modifiée ou supprimée,
-- aucune policy ni aucun droit existant changé.
-- Contrôle sur une vraie base : tests/migrations/btp_agendas.execution.test.ts.
-- Retour arrière : docs/rollback-procedures.md, section « Migration 20261129 — Agendas BTP ».
--
-- À lancer dans l'éditeur SQL de Supabase AVANT la mise en ligne du code (sans elle, l'agenda le dit et n'écrit rien).
-- Rejouable : relancée, elle ne change rien.
-- ══════════════════════════════════════════════════════════════════════════════

begin;

set local lock_timeout = '5s';

create table if not exists public.agendas_btp (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  nom         text not null,
  couleur     text not null default '#2563EB',
  membre_id   uuid,
  position    integer not null default 0,
  archive_le  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint agendas_btp_nom_valide check (char_length(btrim(nom)) between 1 and 60),
  constraint agendas_btp_couleur_valide check (couleur ~ '^#[0-9A-Fa-f]{6}$'),
  constraint agendas_btp_position_valide check (position between 0 and 999)
);

create index if not exists agendas_btp_societe
  on public.agendas_btp (owner_id, position)
  where archive_le is null;

create table if not exists public.evenements_agenda_btp (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references auth.users(id) on delete cascade,
  agenda_id       uuid not null references public.agendas_btp(id) on delete cascade,
  type            text not null default 'rdv_physique',
  titre           text not null,
  date            date not null,
  heure_debut     time,
  heure_fin       time,
  journee_entiere boolean not null default false,
  interlocuteur   text,
  telephone       text,
  adresse         text,
  chantier_id     uuid,
  notes           text,
  rappel_minutes  integer,
  statut          text not null default 'prevu',
  cree_par        uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint evenements_agenda_btp_type_valide check (type in ('reunion', 'rdv_physique', 'rdv_telephone', 'autre')),
  constraint evenements_agenda_btp_titre_valide check (char_length(btrim(titre)) between 1 and 120),
  constraint evenements_agenda_btp_heures check (
    journee_entiere or (heure_debut is not null and (heure_fin is null or heure_fin > heure_debut))
  ),
  constraint evenements_agenda_btp_interlocuteur check (interlocuteur is null or char_length(interlocuteur) <= 120),
  constraint evenements_agenda_btp_telephone check (telephone is null or char_length(telephone) <= 40),
  constraint evenements_agenda_btp_adresse check (adresse is null or char_length(adresse) <= 300),
  constraint evenements_agenda_btp_notes check (notes is null or char_length(notes) <= 1000),
  constraint evenements_agenda_btp_rappel check (rappel_minutes is null or rappel_minutes between 0 and 10080),
  constraint evenements_agenda_btp_statut_valide check (statut in ('prevu', 'fait', 'annule'))
);

create index if not exists evenements_agenda_btp_societe_date
  on public.evenements_agenda_btp (owner_id, date, heure_debut);

alter table public.agendas_btp enable row level security;
alter table public.evenements_agenda_btp enable row level security;

comment on table public.agendas_btp is
  'Agendas d''une société BTP (owner_id = compte de la société) : nom, couleur, employé facultatif. Serveur seulement.';
comment on table public.evenements_agenda_btp is
  'Réunions et rendez-vous (physiques, téléphoniques) d''un agenda BTP, avec rappel facultatif. Serveur seulement.';

-- Lecture et écriture par la route serveur seulement (service role, qui contourne la RLS).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.agendas_btp from anon;
    revoke all on public.evenements_agenda_btp from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.agendas_btp from authenticated;
    revoke all on public.evenements_agenda_btp from authenticated;
  end if;
end
$$;

commit;
