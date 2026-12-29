-- 20261219_storage_politiques_obsoletes.sql
--
-- Retire deux règles de stockage trop larges, relevées par le test d'intrusion simulé du 18/12/2026 et que plus aucune
-- migration ne supprimait. Les règles « propriétaire » qui les ont remplacées restent en place.
--
-- 1. « Public read artisan-documents » (script supabase/archive/supabase-storage-migration.sql) : lecture de tout le
--    seau des pièces KYC (KBIS, pièce d'identité, attestation d'assurance) sans condition de propriétaire, pour tous
--    les rôles, clé anonyme comprise. Le seau est privé et les pièces sont servies par liens signés de 5 minutes ;
--    restent artisan_docs_select (023) et artisan_documents_owner_select (044), limitées au dossier du propriétaire.
-- 2. « artisan_photos_delete » (023_storage_rls.sql) : suppression de n'importe quelle photo du seau public
--    artisan-photos par tout compte connecté. 044 a ajouté artisan_photos_owner_delete (dossier du propriétaire) sans
--    retirer l'ancienne, et deux règles permissives s'additionnent. Le navigateur n'écrit jamais dans ce seau
--    (app/api/artisan-photos passe par la clé service).
--
-- Production : la lecture de contrôle du 19/12/2026 montre les deux règles déjà absentes. Cette migration aligne le
-- dépôt (une base reconstruite depuis les migrations ne doit plus les avoir) ; en production elle ne change rien.
--
-- Rejouable : drop policy if exists. Aucune donnée touchée. Retour arrière : recréer la règle depuis son fichier
-- d'origine (déconseillé).

-- DROP POLICY verrouille storage.objects, très sollicitée : attente bornée, à relancer si le délai est dépassé.
set local lock_timeout = '5s';

drop policy if exists "Public read artisan-documents" on storage.objects;
drop policy if exists "artisan_photos_delete" on storage.objects;
