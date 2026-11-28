-- ══════════════════════════════════════════════════════════════════════════════
-- MIGRATION 20261128c — Suppression du compte : avis laissés et rapports effacés avec le compte, messages envoyés
-- détachés de leur expéditeur, avis effacé retiré de la note de sa fiche
-- Date : 2026-11-28
--
-- À APPLIQUER PAR FRÉDÉRIC EN PRODUCTION (éditeur SQL de Supabase, il clique Run), AVANT DE DONNER l'adresse de la page
-- publique de suppression du compte à Google Play. Elle ne dépend d'aucune version du site : ni la route de main ni celle
-- de la branche feat/stores-android-v1 ne lisent ces clés, la suppression d'un compte cesse seulement d'être refusée.
-- Le plus simple : juste après la migration 20261128b, qui, elle, attend la fin du déploiement de la branche.
-- RETOUR ARRIÈRE : aucun n'est nécessaire pour remettre en ligne une version antérieure du site.
--
-- Pourquoi : relevé de la production du 28/11/2026, en lecture seule. Trois clés vers le compte sans action à la
-- suppression (NO ACTION), validées :
--   - booking_reviews.client_id : l'avis qu'un client a laissé sur un professionnel ;
--   - rapports_btp.owner_id : les rapports d'un artisan (menu Rapports) ou d'une société (Rapports de chantier) ;
--   - conversation_messages.sender_id, colonne NOT NULL : chaque message envoyé, même dans les propres conversations du
--     compte (la base vérifie cette clé avant que la cascade des conversations n'efface leurs messages).
-- La base refuse donc de supprimer un compte qui a laissé un avis, écrit un rapport ou envoyé un message : la route
-- répond 500 suppression_impossible, rien n'est effacé, la demande passe au support. La page publique dit effacés les
-- avis laissés, les rapports et les messages envoyés : c'est ce que fait la base une fois la migration appliquée.
--
-- Ce qui change :
--   - booking_reviews.client_id : ON DELETE CASCADE, l'avis part avec le compte ;
--   - rapports_btp.owner_id : ON DELETE CASCADE, les rapports du compte partent avec lui (ceux qu'un salarié écrit pour
--     sa société sont au compte de la société : /api/btp les y range) ;
--   - conversation_messages.sender_id : ON DELETE SET NULL, la colonne devient nullable. Les conversations du compte
--     partent en cascade avec leurs messages (conversations.artisan_id et contact_id) ; un message qu'il a envoyé dans la
--     conversation d'une autre partie (celle de sa société, pour un salarié : /api/pro/messagerie) y reste, sans
--     expéditeur, rangé du côté du prestataire par metadata.cote (lib/messagerie-pro.ts) ;
--   - booking_reviews : le déclencheur retirer_avis_de_la_note (fonction public.retirer_avis_de_la_note) retire chaque
--     avis effacé de la note de sa fiche (profiles_artisan.rating_avg et rating_count), à l'inverse de son ajout par
--     POST /api/reviews, seule écriture de la note : sans lui, la fiche publique et son AggregateRating garderaient l'avis
--     d'un compte supprimé. Une fiche au compteur vide ou nul (note d'un import, sans avis Vitfix) n'est jamais touchée ;
--     la moyenne reste entre 1 et 5 et revient à 0, valeur d'une fiche sans avis, avec le dernier avis. SECURITY DEFINER,
--     search_path vide : un déclencheur s'exécute sous un rôle qui peut n'avoir aucun droit sur profiles_artisan (celui
--     de qui efface l'avis ; dans la cascade du compte, selon la version de PostgreSQL, celui de l'auth de Supabase,
--     supabase_auth_admin, ou le propriétaire de la table, postgres en production, PostgreSQL 17.6 au relevé du
--     28/11/2026) ; il s'exécute ainsi toujours sous le propriétaire de la fonction. Le garde des colonnes de la fiche (20261023) ne retient que les rôles anon et authenticated. Une erreur
--     n'empêche jamais l'effacement de l'avis ni la suppression du compte : un avertissement au journal de la base, la
--     note reste. Exécution retirée à public, anon et authenticated.
-- Ce qui ne change pas : rapports_btp.chantier_id (vers chantiers_btp, que chantiers_btp.owner_id efface en cascade
-- avec le compte) reste sans action : la base la vérifie après les cascades du compte, donc après celle des rapports
-- (essai du 28/11/2026 sur un vrai PostgreSQL : la suppression passe quel que soit l'ordre des clés), et supprimer un
-- chantier qui a un rapport reste refusé, avec le même message à l'écran (lib/btp/erreurs-base-btp.ts). Ni les lignes
-- (aucune n'est lue ni modifiée par la migration), ni le nom de chaque contrainte, son action à la mise à jour, son
-- report et son état de validation (recréée NOT VALID, revalidée seulement si elle l'était : jamais d'échec sur une ligne
-- ancienne, jamais une clé affaiblie), ni les autres clés, les droits, les politiques RLS et les autres déclencheurs
-- (aucun ne s'exécute sur ces actions : conversation_messages n'en a qu'un, après insertion ; celui des rapports,
-- btp_rattachements_meme_compte, avant insertion ou mise à jour, ne voit pas un effacement ; ceux de la fiche, le garde
-- et ab_depublier_fiche_sans_compte, laissent passer la mise à jour de la note).
--
-- Rejouable : chaque contrainte est retrouvée dans pg_constraint par sa table, sa colonne et sa cible (auth.users),
-- jamais par un nom présumé ; déjà dans l'état voulu, elle n'est pas touchée ; table, colonne ou clé absentes : un avis,
-- aucune erreur (base des migrations du dépôt : conversation_messages n'y existe pas, booking_reviews.client_id n'y a pas
-- de clé, rapports_btp.owner_id y est déjà en cascade). Une seule instruction ALTER TABLE retire et recrée chaque clé.
-- Le déclencheur de la note est posé s'il manque, jamais deux fois, sa fonction remplacée à l'identique ; sans les
-- colonnes de la note, il n'est pas posé (un avis).
-- lock_timeout : retirer une clé vers auth.users verrouille aussi auth.users (connexions) le temps de l'instruction ;
-- sans verrou en 5 secondes, rien n'est appliqué : relancer. Une erreur, quelle qu'elle soit, annule tout (une seule
-- transaction). La fenêtre « Potential issues detected » de l'éditeur (le texte contient drop constraint et drop not
-- null) est attendue : chaque clé est retirée et recréée dans la même instruction.
--
-- Contrôle après exécution (lecture seule) :
--   select c.conrelid::regclass::text as table_, a.attname as colonne, c.confdeltype, c.convalidated, a.attnotnull
--   from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
--   where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
--     and c.conrelid in ('public.booking_reviews'::regclass, 'public.conversation_messages'::regclass,
--       'public.rapports_btp'::regclass)
--   order by 1, 2;
-- Attendu : trois lignes, booking_reviews client_id c true true ; conversation_messages sender_id n true false ;
-- rapports_btp owner_id c true true.
--   select t.tgname, t.tgenabled, p.prosecdef from pg_trigger t join pg_proc p on p.oid = t.tgfoid
--   where t.tgrelid = 'public.booking_reviews'::regclass and t.tgname = 'retirer_avis_de_la_note';
-- Attendu : une ligne, retirer_avis_de_la_note O true.
-- ══════════════════════════════════════════════════════════════════════════════

set local lock_timeout = '5s';

do $migration$
declare
  voulue record;
  table_source regclass;
  table_comptes constant regclass := to_regclass('auth.users');
  rang_colonne smallint;
  cle record;
  trouvees integer;
  table_avis regclass;
  table_fiches regclass;
  colonnes_note integer;
begin
  if table_comptes is null then
    raise notice 'Migration 20261128c : auth.users absente, rien à faire.';
    return;
  end if;

  for voulue in
    select * from (values
      ('booking_reviews', 'client_id', 'c'),
      ('rapports_btp', 'owner_id', 'c'),
      ('conversation_messages', 'sender_id', 'n')
    ) as v(nom_table, colonne, action_voulue)
  loop
    table_source := to_regclass(format('public.%I', voulue.nom_table));
    if table_source is null then
      raise notice 'Migration 20261128c : public.% absente, rien à faire.', voulue.nom_table;
      continue;
    end if;

    rang_colonne := null;
    select a.attnum into rang_colonne
    from pg_attribute a
    where a.attrelid = table_source and a.attname = voulue.colonne and not a.attisdropped;
    if rang_colonne is null then
      raise notice 'Migration 20261128c : colonne %.% absente, rien à faire.', voulue.nom_table, voulue.colonne;
      continue;
    end if;

    trouvees := 0;
    for cle in
      select c.conname, c.confdeltype::text as suppression, c.confupdtype, c.confmatchtype, c.condeferrable,
             c.condeferred, c.convalidated,
             (select r.attname from pg_attribute r where r.attrelid = c.confrelid and r.attnum = c.confkey[1]) as colonne_cible
      from pg_constraint c
      where c.conrelid = table_source and c.contype = 'f' and c.confrelid = table_comptes
        and c.conkey = array[rang_colonne]
      order by c.conname
    loop
      trouvees := trouvees + 1;
      if cle.suppression = voulue.action_voulue then
        raise notice 'Migration 20261128c : % déjà en ON DELETE %, rien à faire.', cle.conname,
          case voulue.action_voulue when 'c' then 'CASCADE' else 'SET NULL' end;
        continue;
      end if;
      execute format(
        'alter table public.%I drop constraint %I, '
          || 'add constraint %I foreign key (%I) references auth.users (%I)%s on delete %s%s%s not valid',
        voulue.nom_table, cle.conname, cle.conname, voulue.colonne, cle.colonne_cible,
        case when cle.confmatchtype = 'f' then ' match full' else '' end,
        case voulue.action_voulue when 'c' then 'cascade' else 'set null' end,
        case cle.confupdtype
          when 'c' then ' on update cascade' when 'n' then ' on update set null' when 'd' then ' on update set default'
          when 'r' then ' on update restrict' else '' end,
        case when cle.condeferred then ' deferrable initially deferred' when cle.condeferrable then ' deferrable' else '' end);
      if cle.convalidated then
        execute format('alter table public.%I validate constraint %I', voulue.nom_table, cle.conname);
      end if;
      raise notice 'Migration 20261128c : % passée de ON DELETE % à ON DELETE %.', cle.conname,
        case cle.suppression when 'c' then 'CASCADE' when 'n' then 'SET NULL' when 'r' then 'RESTRICT'
          when 'd' then 'SET DEFAULT' else 'NO ACTION' end,
        case voulue.action_voulue when 'c' then 'CASCADE' else 'SET NULL' end;
    end loop;

    if trouvees = 0 then
      raise notice 'Migration 20261128c : aucune clé de %.% vers auth.users, rien à faire.', voulue.nom_table, voulue.colonne;
      continue;
    end if;

    -- SET NULL exige une colonne nullable : conversation_messages.sender_id est NOT NULL en production.
    if voulue.action_voulue = 'n' and exists (
      select 1 from pg_attribute a where a.attrelid = table_source and a.attnum = rang_colonne and a.attnotnull
    ) then
      execute format('alter table public.%I alter column %I drop not null', voulue.nom_table, voulue.colonne);
      raise notice 'Migration 20261128c : NOT NULL retiré de %.%.', voulue.nom_table, voulue.colonne;
    end if;
  end loop;

  -- Note de la fiche notée : un avis effacé (cascade du compte, procédure du support) en est retiré. Posé s'il manque,
  -- sur des tables qui ont les colonnes de la note (production : oui, relevé du 28/11/2026 ; migration 052 : oui).
  table_avis := to_regclass('public.booking_reviews');
  table_fiches := to_regclass('public.profiles_artisan');
  select count(*) into colonnes_note
  from pg_attribute a
  where not a.attisdropped
    and ((a.attrelid = table_avis and a.attname in ('artisan_id', 'rating'))
      or (a.attrelid = table_fiches and a.attname in ('id', 'rating_avg', 'rating_count')));
  if table_avis is null or table_fiches is null or colonnes_note < 5 then
    raise notice 'Migration 20261128c : colonnes de la note absentes (booking_reviews.artisan_id et rating, profiles_artisan.rating_avg et rating_count), déclencheur retirer_avis_de_la_note non posé.';
    return;
  end if;
  execute $fonction$
    create or replace function public.retirer_avis_de_la_note()
    returns trigger
    language plpgsql
    security definer
    set search_path = ''
    as $corps$
    begin
      -- L'avis effacé quitte la note de sa fiche, à l'inverse de son ajout par POST /api/reviews (moyenne arrondie au
      -- dixième). Une fiche au compteur vide ou nul (note d'un import, sans avis Vitfix) n'est jamais touchée.
      if old.artisan_id is null or old.rating is null then
        return null;
      end if;
      begin
        update public.profiles_artisan p
        set rating_count = p.rating_count - 1,
            rating_avg = case when p.rating_count = 1 then 0
              else least(5, greatest(1, round(
                (coalesce(p.rating_avg, 0)::numeric * p.rating_count - old.rating::numeric) / (p.rating_count - 1), 1)))
              end
        where p.id = old.artisan_id and p.rating_count >= 1;
      exception when others then
        -- Une note qui ne suit pas n'empêche jamais l'effacement de l'avis, ni la suppression du compte.
        raise warning 'Note de la fiche % inchangée après l''effacement d''un avis : %', old.artisan_id, sqlerrm;
      end;
      return null;
    end
    $corps$
  $fonction$;
  execute 'revoke all on function public.retirer_avis_de_la_note() from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.retirer_avis_de_la_note() from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.retirer_avis_de_la_note() from authenticated';
  end if;
  if exists (
    select 1 from pg_trigger t
    where t.tgrelid = table_avis and t.tgname = 'retirer_avis_de_la_note' and not t.tgisinternal
  ) then
    raise notice 'Migration 20261128c : déclencheur retirer_avis_de_la_note déjà posé, rien à faire.';
  else
    create trigger retirer_avis_de_la_note
      after delete on public.booking_reviews
      for each row execute function public.retirer_avis_de_la_note();
    raise notice 'Migration 20261128c : déclencheur retirer_avis_de_la_note posé sur booking_reviews (note de la fiche).';
  end if;
end
$migration$;
