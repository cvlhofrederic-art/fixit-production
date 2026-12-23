-- ══════════════════════════════════════════════════════════════════════════════
-- Portail copropriétaire : invitation d'un résident en attente (23/12/2026).
--
-- syndic_coproprios.invitation_portail_expire_le et invitation_portail_locataire_expire_le (colonnes NOUVELLES, vides
-- pour toutes les lignes) : fin de validité du lien envoyé au propriétaire ou au locataire du lot. L'écran Extranet du
-- syndic affiche « Invitation envoyée » jusqu'à cette date ; la colonne se vide quand le résident ouvre son espace, et
-- le lien ne sert alors plus. Aucun secret : la signature du lien n'est pas en base (lib/coproprietaire/invitation.ts).
--
-- Rien d'autre : aucune ligne existante modifiée, aucune policy ni aucun droit changé.
-- Sans cette migration, le code tient : l'invitation part et s'accepte de la même façon, mais « Invitation envoyée »
-- disparaît quand le syndic quitte l'écran, et un lien déjà utilisé rouvrirait, jusqu'à sa date, un accès fermé depuis.
-- Un lien envoyé avant elle est refusé après (colonne vide) : le renvoyer.
-- Rejouable : relancée, elle ne change rien. Retour arrière : docs/rollback-procedures.md, « Migration 20261223 ».
-- ══════════════════════════════════════════════════════════════════════════════

begin;

set local lock_timeout = '5s';

alter table public.syndic_coproprios
  add column if not exists invitation_portail_expire_le timestamptz,
  add column if not exists invitation_portail_locataire_expire_le timestamptz;

comment on column public.syndic_coproprios.invitation_portail_expire_le is
  'Fin de validité de l''invitation du propriétaire au portail, en attente ; vide si aucune, ou si son accès est ouvert.';
comment on column public.syndic_coproprios.invitation_portail_locataire_expire_le is
  'Fin de validité de l''invitation du locataire au portail, en attente ; vide si aucune, ou si son accès est ouvert.';

commit;
