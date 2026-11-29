-- ══════════════════════════════════════════════════════════════════════════════
-- Messagerie pro : écritures réservées au serveur (migration 20261128m_messagerie_ecritures_serveur.sql)
-- À lancer dans Supabase > SQL Editor. Lecture seule : aucune ligne écrite.
--
-- Avant la migration : constater les policies, les droits et les fonctions qui écrivent ces tables. Garder le
--   résultat : un retour arrière rend exactement les droits relevés ici (docs/rollback-procedures.md).
--   NE PAS appliquer la migration si fonctions_ecrivant_les_tables contient une fonction avec
--   security_definer = false appelée par un client (elle perdrait son droit d'écrire).
-- Après la migration, attendu : anon et authenticated : select = true, insert, update, delete et truncate = false
--   sur les deux tables ; service_role : tout à true ; policies inchangées.
-- Une table absente est omise de rls_active, droits et declencheurs (to_regclass), comme dans la migration ; le
--   compte contact_marque_artisan suppose les deux tables présentes (cas de la prod).
-- Droits : has_table_privilege (droits de table) ; insert_colonne et update_colonne disent en plus si un droit est
--   accordé sur une colonne seulement (has_any_column_privilege), que le contrôle de la migration refuse aussi.
-- Une seule requête (l'éditeur n'affiche que le dernier résultat), qui renvoie un objet JSON sans définition de
-- policy (booléens et comptes seulement : les définitions sont masquées par l'éditeur).
-- ══════════════════════════════════════════════════════════════════════════════

select json_build_object(
  'rls_active', (
    select json_object_agg(relname, relrowsecurity) from pg_class
    where oid in (to_regclass('public.conversations'), to_regclass('public.conversation_messages'))
  ),
  'policies', (
    select json_agg(json_build_object(
      'table', tablename, 'nom', policyname, 'cmd', cmd, 'roles', roles::text, 'permissive', permissive,
      'using_participant', coalesce(qual ilike '%auth.uid()%', false),
      'check_present', with_check is not null,
      'check_sender', coalesce(with_check ilike '%sender_id%', false),
      'check_participant', coalesce(with_check ilike '%conversations%', false)
    ) order by tablename, policyname)
    from pg_policies where schemaname = 'public' and tablename in ('conversations', 'conversation_messages')
  ),
  'droits', (
    select json_agg(json_build_object(
      'table', t.nom, 'role', r.rolname,
      'select', has_table_privilege(r.rolname, 'public.' || t.nom, 'SELECT'),
      'insert', has_table_privilege(r.rolname, 'public.' || t.nom, 'INSERT'),
      'update', has_table_privilege(r.rolname, 'public.' || t.nom, 'UPDATE'),
      'delete', has_table_privilege(r.rolname, 'public.' || t.nom, 'DELETE'),
      'truncate', has_table_privilege(r.rolname, 'public.' || t.nom, 'TRUNCATE'),
      'insert_colonne', has_any_column_privilege(r.rolname, 'public.' || t.nom, 'INSERT'),
      'update_colonne', has_any_column_privilege(r.rolname, 'public.' || t.nom, 'UPDATE')
    ) order by t.nom, r.rolname)
    from (values ('conversations'), ('conversation_messages')) as t(nom)
    cross join (select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')) as r
    where to_regclass('public.' || t.nom) is not null
  ),
  'declencheurs', (
    select json_agg(json_build_object('table', c.relname, 'nom', tg.tgname, 'fonction', p.proname, 'security_definer', p.prosecdef))
    from pg_trigger tg join pg_class c on c.oid = tg.tgrelid join pg_proc p on p.oid = tg.tgfoid
    where c.oid in (to_regclass('public.conversations'), to_regclass('public.conversation_messages')) and not tg.tgisinternal
  ),
  'fonctions_ecrivant_les_tables', (
    select json_agg(json_build_object('fonction', p.oid::regprocedure::text, 'security_definer', p.prosecdef))
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosrc ~* '(insert\s+into|update|delete\s+from)\s+(public\.)?(conversations|conversation_messages)\M'
  ),
  -- Messages écrits par le contact (sender = contact_id, distinct du prestataire) mais marqués côté prestataire :
  -- traces d'un côté usurpé. Les messages existants ne sont pas repris sans l'accord de Frédéric.
  'contact_marque_artisan', (
    select count(*) from public.conversation_messages m join public.conversations c on c.id = m.conversation_id
    where m.sender_id = c.contact_id and m.sender_id <> c.artisan_id and m.metadata->>'cote' = 'artisan'
  )
) as releve;
