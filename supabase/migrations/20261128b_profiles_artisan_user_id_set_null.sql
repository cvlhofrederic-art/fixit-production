-- ══════════════════════════════════════════════════════════════════════════════
-- MIGRATION 20261128b — Clé profiles_artisan.user_id vers auth.users : ON DELETE SET NULL au lieu de CASCADE, et fiche
-- dépubliée par la base quand son compte disparaît
-- Date : 2026-11-28
--
-- À APPLIQUER PAR FRÉDÉRIC EN PRODUCTION (éditeur SQL de Supabase, il clique Run) UNE FOIS LE DÉPLOIEMENT de la
-- branche feat/stores-android-v1 TERMINÉ ET VÉRIFIÉ, JAMAIS AVANT : GitHub → Actions → « Deploy to Cloudflare
-- Workers », le run du commit de fusion est vert (environ 7 minutes après la fusion ; un déploiement en échec laisse en
-- ligne la version d'avant). Jusque-là, c'est la route de main (DELETE /api/user/delete-account) qui répond : elle
-- supprime le compte puis efface la fiche sans effacer d'abord ce qui la désigne sans action (avis reçus, déclarations
-- sociales, journal anti-fraude et crédits du parrainage, filleuls), et ne prévient pas le support. Avec cette clé en
-- SET NULL, elle supprimerait le compte et laisserait la fiche, user_id vide, avec ses données et ce qui la désigne,
-- sans que personne ne le sache : pire que le refus d'aujourd'hui. La route de la branche, elle, efface la fiche avec
-- ce qui la désigne, et prévient le support par e-mail de ce qui resterait (réponse 207).
--
-- RETOUR ARRIÈRE : tant que cette clé est en SET NULL, ne jamais remettre en ligne une version du site antérieure à
-- cette branche (retour arrière du Worker dans Cloudflare, annulation de la fusion) sans remettre d'abord la clé en
-- CASCADE (éditeur SQL, Frédéric clique Run ; <nom> : le conname que rend la première requête de contrôle, en fin
-- d'en-tête) :
--   alter table public.profiles_artisan drop constraint <nom>,
--     add constraint <nom> foreign key (user_id) references auth.users (id) on delete cascade;
-- La route de main retrouve alors le refus d'aujourd'hui (500, rien n'est effacé). Le déclencheur peut rester : sous
-- CASCADE, la suppression d'un compte efface sa fiche sans l'appeler.
--
-- Pourquoi : relevé de la production du 28/11/2026, en lecture seule. La clé profiles_artisan.user_id vers auth.users
-- (la seule de la fiche vers le compte) est en ON DELETE CASCADE, colonne nullable. La suppression d'un compte
-- (deleteUser de la route, « Delete user » du tableau de bord) emporte donc la fiche dans la même instruction, et la
-- base la refuse dès qu'une ligne désigne la fiche sans action à la suppression ou en restrict : réservation reçue
-- (bookings.artisan_id : 28 professionnels en production), réservation d'un de ses services (bookings.service_id), avis
-- (reviews.artisan_id), déclaration sociale, filleul (profiles_artisan.referral_parrain_id), journal anti-fraude du
-- parrainage (referral_risk_log.artisan_id), crédit d'un filleul (credits_log.referral_id, par les parrainages effacés en
-- cascade). Réponse 500 suppression_impossible, rien n'est effacé : la phase 3 de la route, qui efface la fiche par son
-- identifiant (lu en phase 1) après tout ce qui la désigne, n'est jamais atteinte pour ces comptes. Avec cette clé en
-- SET NULL, la base n'efface plus la fiche en supprimant le compte : c'est l'hypothèse sur laquelle reposent la route,
-- la page publique de suppression du compte et la procédure du support.
--
-- Ce qui change : l'action de cette seule clé (SET NULL au lieu de CASCADE). Supprimer un compte vide user_id de sa
-- fiche au lieu de l'effacer. Sur une base construite par les migrations du dépôt (CI, poste local), la colonne perd en
-- plus son NOT NULL (posé par la migration 052), sans quoi SET NULL échouerait ; en production, elle est déjà nullable.
-- Ce qui s'ajoute : le déclencheur ab_depublier_fiche_sans_compte (fonction public.depublier_fiche_sans_compte) dépublie
-- la fiche (active à false) dans la même instruction, quand son user_id passe d'un compte à vide. Une fiche active sans
-- compte s'affiche dans la recherche comme une fiche d'annuaire, avec son téléphone (app/fr/recherche/page.tsx), et
-- toute suppression qui ne passe pas par la phase 3 de la route la laisserait publique : « Delete user » du tableau de
-- bord, suppression non confirmée, phase 3 interrompue, route de main après un retour arrière. Il ne touche ni une fiche
-- d'annuaire (user_id déjà vide), ni une fiche passée à un autre compte, ni aucune autre mise à jour. Nommé « ab_… », il
-- passe après le garde des colonnes de la fiche (aa_…, 20261023_garde_profiles_artisan.sql), qui voit donc la ligne
-- telle qu'elle a été envoyée.
-- Ce qui ne change pas : les lignes (aucune n'est lue ni modifiée par la migration), le nom de la contrainte, son action
-- à la mise à jour et son report éventuel, son état de validation (recréée NOT VALID, elle n'est revalidée que si elle
-- l'était : jamais d'échec sur une ligne ancienne, jamais une clé affaiblie), les autres clés (vers la fiche, vers le
-- compte), les droits, les politiques RLS et les autres déclencheurs : le garde des colonnes de la fiche laisse passer
-- l'action SET NULL, que la base exécute sous le rôle propriétaire de la table et sur une colonne qu'il ne garde pas
-- (tests/migrations/profiles_artisan_user_id_set_null.execution.test.ts).
--
-- Une suppression faite hors de la route (« Delete user » du tableau de bord de Supabase) laisse désormais la fiche,
-- user_id vide et dépubliée par le déclencheur, avec ses données et ce qui la désigne, au lieu de l'effacer avec le
-- compte ou d'être refusée. La procédure du support (docs/conformite/sentry-alerts.md, « Suppression faite à la main »)
-- lance donc la requête 3, qui efface la fiche et ce qui la désigne, AVANT « Delete user ».
--
-- Rejouable : la contrainte est retrouvée dans pg_constraint par sa table (public.profiles_artisan), sa colonne
-- (user_id) et sa cible (auth.users), jamais par un nom présumé ; déjà en SET NULL : la clé n'est pas touchée ; table,
-- colonne ou clé absentes : rien à faire, un avis seulement, aucune erreur. Le déclencheur est posé s'il manque, même
-- quand la clé est déjà en SET NULL, et jamais deux fois ; sans colonne active, il n'est pas posé (un avis). Une seule
-- instruction ALTER TABLE retire et recrée la clé. NOT VALID puis VALIDATE : la clé est recréée NOT VALID, puis validée
-- seulement si l'ancienne l'était ; une validation à part, dans une autre transaction, n'apporterait rien ici : le
-- retrait de l'ancienne clé verrouille les deux tables jusqu'à la fin de la transaction, et la table des fiches ne
-- compte que quelques centaines de lignes. lock_timeout : ce verrou porte aussi sur auth.users (connexions) le temps de
-- l'instruction ; s'il n'est pas obtenu en 5 secondes, rien n'est appliqué : relancer. Une erreur, quelle qu'elle soit,
-- annule tout (une seule transaction). Si l'éditeur ouvre la fenêtre « Potential issues detected » (le texte contient
-- drop constraint et drop not null), c'est attendu : la clé est retirée et recréée dans la même instruction. Le job des
-- migrations de la CI (code-quality.yml) la joue sur sa base simulée, comme
-- tests/migrations/profiles_artisan_user_id_set_null.execution.test.ts.
--
-- Contrôle après exécution (lecture seule) :
--   select conname, confdeltype, convalidated from pg_constraint
--   where conrelid = 'public.profiles_artisan'::regclass and contype = 'f' and confrelid = 'auth.users'::regclass;
-- Attendu : une ligne, confdeltype « n » (SET NULL), convalidated à true.
--   select tgname from pg_trigger
--   where tgrelid = 'public.profiles_artisan'::regclass and tgname = 'ab_depublier_fiche_sans_compte';
-- Attendu : une ligne.
-- ══════════════════════════════════════════════════════════════════════════════

set local lock_timeout = '5s';

do $migration$
declare
  table_fiches constant regclass := to_regclass('public.profiles_artisan');
  table_comptes constant regclass := to_regclass('auth.users');
  rang_colonne smallint;
  cle record;
  trouvees integer := 0;
begin
  if table_fiches is null or table_comptes is null then
    raise notice 'Migration 20261128b : public.profiles_artisan ou auth.users absente, rien à faire.';
    return;
  end if;

  select a.attnum into rang_colonne
  from pg_attribute a
  where a.attrelid = table_fiches and a.attname = 'user_id' and not a.attisdropped;
  if rang_colonne is null then
    raise notice 'Migration 20261128b : colonne profiles_artisan.user_id absente, rien à faire.';
    return;
  end if;

  for cle in
    select c.conname, c.confdeltype, c.confupdtype, c.confmatchtype, c.condeferrable, c.condeferred, c.convalidated,
           (select r.attname from pg_attribute r where r.attrelid = c.confrelid and r.attnum = c.confkey[1]) as colonne_cible
    from pg_constraint c
    where c.conrelid = table_fiches and c.contype = 'f' and c.confrelid = table_comptes
      and c.conkey = array[rang_colonne]
    order by c.conname
  loop
    trouvees := trouvees + 1;
    if cle.confdeltype = 'n' then
      raise notice 'Migration 20261128b : % déjà en ON DELETE SET NULL, rien à faire.', cle.conname;
      continue;
    end if;
    execute format(
      'alter table public.profiles_artisan drop constraint %I, '
        || 'add constraint %I foreign key (user_id) references auth.users (%I)%s on delete set null%s%s not valid',
      cle.conname, cle.conname, cle.colonne_cible,
      case when cle.confmatchtype = 'f' then ' match full' else '' end,
      case cle.confupdtype
        when 'c' then ' on update cascade' when 'n' then ' on update set null' when 'd' then ' on update set default'
        when 'r' then ' on update restrict' else '' end,
      case when cle.condeferred then ' deferrable initially deferred' when cle.condeferrable then ' deferrable' else '' end);
    if cle.convalidated then
      execute format('alter table public.profiles_artisan validate constraint %I', cle.conname);
    end if;
    raise notice 'Migration 20261128b : % passée de ON DELETE % à ON DELETE SET NULL.', cle.conname,
      case cle.confdeltype when 'c' then 'CASCADE' when 'r' then 'RESTRICT' when 'd' then 'SET DEFAULT' else 'NO ACTION' end;
  end loop;

  if trouvees = 0 then
    raise notice 'Migration 20261128b : aucune clé de profiles_artisan.user_id vers auth.users, rien à faire.';
    return;
  end if;

  -- SET NULL exige une colonne nullable : déjà le cas en production ; NOT NULL de la migration 052 ailleurs.
  if exists (select 1 from pg_attribute a where a.attrelid = table_fiches and a.attnum = rang_colonne and a.attnotnull) then
    alter table public.profiles_artisan alter column user_id drop not null;
    raise notice 'Migration 20261128b : NOT NULL retiré de profiles_artisan.user_id.';
  end if;

  -- Fiche dépubliée par la base quand l'action SET NULL vide son user_id : posé s'il manque, sur une fiche qui a sa
  -- colonne active (production : oui, relevé du 28/11/2026 ; migration 052 : oui).
  if not exists (select 1 from pg_attribute a where a.attrelid = table_fiches and a.attname = 'active' and not a.attisdropped) then
    raise notice 'Migration 20261128b : colonne profiles_artisan.active absente, déclencheur ab_depublier_fiche_sans_compte non posé.';
    return;
  end if;
  execute $fonction$
    create or replace function public.depublier_fiche_sans_compte()
    returns trigger
    language plpgsql
    set search_path = ''
    as $corps$
    begin
      -- Le compte de la fiche a disparu (action SET NULL de la clé vers auth.users) : la fiche quitte les pages publiques.
      if old.user_id is not null and new.user_id is null then
        new.active := false;
      end if;
      return new;
    end
    $corps$
  $fonction$;
  if not exists (
    select 1 from pg_trigger t
    where t.tgrelid = table_fiches and t.tgname = 'ab_depublier_fiche_sans_compte' and not t.tgisinternal
  ) then
    create trigger ab_depublier_fiche_sans_compte
      before update of user_id on public.profiles_artisan
      for each row execute function public.depublier_fiche_sans_compte();
    raise notice 'Migration 20261128b : déclencheur ab_depublier_fiche_sans_compte posé.';
  end if;
end
$migration$;
