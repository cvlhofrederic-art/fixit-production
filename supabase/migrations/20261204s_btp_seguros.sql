-- ══════════════════════════════════════════════════════════════════════════════
-- Seguros BTP (04/12/2026) : les assurances d'une société BTP et leur date de renouvellement. Demande de Frédéric du
-- 04/12/2026 : « Crée le module seguros BTP pro logiciel, où on met les véhicules avec les dates de seguros à
-- renouveler, idem les assurances véhicule et société etc. », puis « le même module mais avec 2 options, on clique
-- voiture ou entreprise pour différencier ».
--
-- seguros_btp (une ligne par police d'assurance) :
--   - categorie : 'vehicule' (assurance d'une viatura) ou 'societe' (assurance de l'entreprise : accidents du travail,
--     responsabilité civile, multirisque, chantier…) ; ce sont les deux boutons de l'écran ;
--   - viatura_id : la viatura assurée, prise dans le répertoire Ferramentas e viaturas (outillage_btp, type 'vehicule') ;
--     clé étrangère « on delete set null » : une ligne d'outillage supprimée n'efface pas l'assurance (le répertoire ne
--     supprime d'ailleurs jamais, il retire : retire_le). Que ce soit bien un véhicule de la même société, c'est la route
--     /api/btp/seguros qui le contrôle ;
--   - objet : ce qui est assuré, en clair, quand ce n'est pas une viatura du répertoire (matrícula d'une voiture qui
--     n'y est pas, estaleiro, armazém…) ;
--   - type_assurance : code de la liste tenue par le code (lib/btp/seguros-regles.ts) ; ici seulement sa forme, comme
--     outillage_btp.categorie : un type de plus ne demande pas de migration ;
--   - assureur, numero_police, date_debut, echeance (date de renouvellement, obligatoire), prime (euros, par période),
--     periodicite (annuelle, semestrielle, trimestrielle, mensuelle), intermediaire (mediador ou contact), notes ;
--   - renouvele_le : quand l'échéance a été repoussée par « Renouveler » la dernière fois.
--
-- RLS active SANS policy et droits retirés à anon et authenticated, comme outillage_btp (20261126) : seule la route
-- serveur /api/btp/seguros (service role) lit et écrit, et c'est elle qui vérifie les droits (module `seguros` de
-- lib/permissions.ts : accès complet pour tenir la liste, lecture pour la consulter).
--
-- Rien d'autre : une table NOUVELLE ; aucune table existante modifiée, aucune ligne insérée, modifiée ou supprimée,
-- aucune policy ni aucun droit existant changé.
-- Nécessite la migration 20261126 (table outillage_btp, appliquée le 26/11/2026).
-- Contrôle sur une vraie base : tests/migrations/btp_seguros.execution.test.ts.
-- Retour arrière : docs/rollback-procedures.md, section « Migration 20261204s ».
--
-- Sans elle, le code tient : l'écran le dit et n'écrit rien (GET `disponible: false`, écritures 409 migration_requise).
-- Rejouable : relancée, elle ne change rien.
-- ══════════════════════════════════════════════════════════════════════════════

begin;

set local lock_timeout = '5s';

create table if not exists public.seguros_btp (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users(id) on delete cascade,
  categorie      text not null,
  viatura_id     uuid references public.outillage_btp(id) on delete set null,
  objet          text,
  type_assurance text not null,
  assureur       text not null,
  numero_police  text,
  date_debut     date,
  echeance       date not null,
  prime          numeric(12, 2),
  periodicite    text not null default 'annuelle',
  intermediaire  text,
  notes          text,
  renouvele_le   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint seguros_btp_categorie_valide check (categorie in ('vehicule', 'societe')),
  constraint seguros_btp_viatura_pour_un_vehicule check (viatura_id is null or categorie = 'vehicule'),
  constraint seguros_btp_objet_valide check (objet is null or char_length(objet) <= 120),
  constraint seguros_btp_type_valide check (type_assurance ~ '^[a-z_]{1,40}$'),
  constraint seguros_btp_assureur_valide check (char_length(btrim(assureur)) between 1 and 120),
  constraint seguros_btp_numero_valide check (numero_police is null or char_length(numero_police) <= 60),
  constraint seguros_btp_dates_valides check (date_debut is null or date_debut <= echeance),
  constraint seguros_btp_prime_valide check (prime is null or prime between 0 and 9999999.99),
  constraint seguros_btp_periodicite_valide check (periodicite in ('annuelle', 'semestrielle', 'trimestrielle', 'mensuelle')),
  constraint seguros_btp_intermediaire_valide check (intermediaire is null or char_length(intermediaire) <= 120),
  constraint seguros_btp_notes_valides check (notes is null or char_length(notes) <= 500)
);

create index if not exists seguros_btp_societe_echeance
  on public.seguros_btp (owner_id, echeance);

-- Clé étrangère indexée (on delete set null au retrait d'une ligne d'outillage_btp, comme 20261128e).
create index if not exists seguros_btp_viatura
  on public.seguros_btp (viatura_id) where viatura_id is not null;

alter table public.seguros_btp enable row level security;

comment on table public.seguros_btp is
  'Assurances d''une société BTP (owner_id = compte de la société) : viatura ou entreprise, assureur, police, échéance de renouvellement, prime. Serveur seulement.';

-- Lecture et écriture par la route serveur seulement (service role, qui contourne la RLS).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.seguros_btp from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.seguros_btp from authenticated;
  end if;
end
$$;

commit;
