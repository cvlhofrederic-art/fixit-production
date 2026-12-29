# Procedures de Rollback — Migrations SQL

Chaque migration est idempotente (IF NOT EXISTS / IF EXISTS) et peut etre re-executee sans risque.
En cas de probleme, voici les procedures de rollback manuelles pour chaque migration.

---

## Principes generaux

1. **Toujours faire un snapshot** avant d'appliquer une migration en prod :
   - Supabase Dashboard > Database > Backups > Create backup
   - Ou noter l'heure exacte pour utiliser le PITR

2. **Tester sur un projet Supabase de staging** avant la prod.

3. **Les rollbacks des migrations de creation de table** ne sont necessaires que si la table cause des problemes. Les `CREATE TABLE IF NOT EXISTS` ne modifient pas les tables existantes.

---

## Migration 052 — Baseline tables manquantes

```sql
-- Rollback : ne PAS executer sauf si les tables ont ete creees par erreur
-- en plus des tables existantes. Ces tables existent deja en prod.
-- Rien a rollback — migration purement documentaire.
```

## Migration 053 — Consolidation messagerie

```sql
-- Rollback : restaurer les policies supprimees
-- ATTENTION: ceci ROUVRE les failles de securite DB-08/DB-09

-- Restaurer policy booking_messages_service_insert
CREATE POLICY "booking_messages_service_insert" ON booking_messages
  FOR INSERT WITH CHECK (true);

-- Restaurer policies conversations_service et messages_service
CREATE POLICY "conversations_service" ON conversations
  FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "messages_service" ON conversation_messages
  FOR ALL USING (true) WITH CHECK (true);

-- Rollback trigger (restaurer sans search_path)
CREATE OR REPLACE FUNCTION update_conversation_on_message()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE conversations SET last_message_at = NEW.created_at WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

-- Rollback FK booking_messages
ALTER TABLE booking_messages DROP CONSTRAINT IF EXISTS fk_booking_messages_booking;
```

## Migration 055 — Integrite referentielle

```sql
-- Rollback NOT NULL
ALTER TABLE syndic_signalements ALTER COLUMN cabinet_id DROP NOT NULL;
ALTER TABLE syndic_missions ALTER COLUMN cabinet_id DROP NOT NULL;

-- Rollback FK
ALTER TABLE offers DROP CONSTRAINT IF EXISTS fk_offers_supplier;
ALTER TABLE offer_items DROP CONSTRAINT IF EXISTS fk_offer_items_rfq_item;

-- Rollback colonnes artisan UUID
ALTER TABLE syndic_signalements DROP COLUMN IF EXISTS artisan_assigne_id;
ALTER TABLE syndic_missions DROP COLUMN IF EXISTS artisan_id;

-- Rollback increment_listing_vues (retour sans search_path)
CREATE OR REPLACE FUNCTION increment_listing_vues(listing_id UUID)
RETURNS void LANGUAGE sql SECURITY DEFINER AS $$
  UPDATE marketplace_listings SET vues = COALESCE(vues, 0) + 1 WHERE id = listing_id;
$$;
```

## Migration 056 — Triggers updated_at

```sql
-- Rollback : supprimer tous les triggers
DROP TRIGGER IF EXISTS trg_syndic_immeubles_updated_at ON syndic_immeubles;
DROP TRIGGER IF EXISTS trg_syndic_signalements_updated_at ON syndic_signalements;
DROP TRIGGER IF EXISTS trg_syndic_missions_updated_at ON syndic_missions;
DROP TRIGGER IF EXISTS trg_devis_updated_at ON devis;
DROP TRIGGER IF EXISTS trg_factures_updated_at ON factures;
DROP TRIGGER IF EXISTS trg_subscriptions_updated_at ON subscriptions;
DROP TRIGGER IF EXISTS trg_rfqs_updated_at ON rfqs;
DROP TRIGGER IF EXISTS trg_situations_btp_updated_at ON situations_btp;
DROP TRIGGER IF EXISTS trg_retenues_btp_updated_at ON retenues_btp;
DROP TRIGGER IF EXISTS trg_dc4_btp_updated_at ON dc4_btp;
DROP TRIGGER IF EXISTS trg_dpgf_btp_updated_at ON dpgf_btp;
DROP TRIGGER IF EXISTS trg_profiles_artisan_updated_at ON profiles_artisan;
DROP TRIGGER IF EXISTS trg_profiles_client_updated_at ON profiles_client;
DROP TRIGGER IF EXISTS trg_syndic_cabinets_updated_at ON syndic_cabinets;
DROP TRIGGER IF EXISTS trg_syndic_oauth_updated_at ON syndic_oauth_tokens;
DROP FUNCTION IF EXISTS set_updated_at();
```

## Migration 057 — RGPD

```sql
-- Rollback
DROP FUNCTION IF EXISTS export_user_data(UUID);
DROP FUNCTION IF EXISTS delete_user_data(UUID);
DROP TABLE IF EXISTS data_requests;
```

## Migration 058 — Cron cleanup

```sql
-- Rollback
SELECT cron.unschedule('cleanup-idempotency');
```

## Migration 20261114 — Équipe syndic : écritures réservées au serveur (T20)

Recrée les trois policies d'écriture de la production telles que constatées le 14/11/2026 et rend aux rôles
`anon` et `authenticated` les droits retirés. À n'employer que si une écriture légitime depuis le navigateur était
découverte (aucune au 14/11/2026 : le code passe par les routes serveur en service role). Sur un projet de test
construit depuis le dépôt, les policies portaient les noms du dépôt (`syndic_team_members_cabinet_full_access`,
`syndic_team_cabinet_write`) : les recréer d'après `20260527_syndic_team_members.sql` et `041_rls_complete_audit.sql`.
Après le retour arrière, relancer la partie 1 de `supabase/tests/syndic_equipe_ecritures_serveur.sql`.

```sql
-- Rollback (production)
CREATE POLICY "syndic_team_insert" ON public.syndic_team_members FOR INSERT WITH CHECK (cabinet_id = auth.uid());
CREATE POLICY "syndic_team_update" ON public.syndic_team_members FOR UPDATE USING (cabinet_id = auth.uid());
CREATE POLICY "syndic_team_delete" ON public.syndic_team_members FOR DELETE USING (cabinet_id = auth.uid());
GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.syndic_team_members TO anon, authenticated;
```

---

## Migration 20261115 — Équipe BTP : écritures réservées au serveur (suite de R36)

Recrée les trois policies d'écriture de `pro_team_members` (mêmes noms en production, constatés le 14/11/2026, et dans
`048_pro_team_rbac.sql` ; forme de `20260610_rls_initplan_wrap.sql`, où `(select auth.uid())` équivaut à `auth.uid()`)
et rend aux rôles `anon` et `authenticated` les droits retirés. ATTENTION : ceci ROUVRE la faille R36 (lignes d'équipe
posées pour le compte d'un autre, rôle d'une invitation réécrit hors de l'application). À n'employer que si une
écriture légitime depuis le navigateur était découverte (aucune au 14/11/2026 : le code passe par les routes serveur en
service role). Après le retour arrière, relancer la partie 1 de `supabase/tests/pro_equipe_ecritures_serveur.sql`.

```sql
-- Rollback (production et projet construit depuis le dépôt)
CREATE POLICY "pro_team_insert" ON public.pro_team_members FOR INSERT WITH CHECK (company_id = (select auth.uid()));
CREATE POLICY "pro_team_update" ON public.pro_team_members FOR UPDATE USING (company_id = (select auth.uid()));
CREATE POLICY "pro_team_delete" ON public.pro_team_members FOR DELETE USING (company_id = (select auth.uid()));
GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.pro_team_members TO anon, authenticated;
```

---

## Migration 20261115 — BTP : rattachements au même compte (`20261115_btp_rattachements_meme_compte.sql`)

À ne pas confondre avec la migration 20261115 de l'équipe BTP, juste au-dessus. Retire les dix déclencheurs posés par
la migration (`btp_rattachements_meme_compte` sur `chantiers_btp`, `pointages_btp`, `depenses_btp`, `equipes_btp`,
`membres_btp`, `situations_btp`, `retenues_btp`, `dc4_btp` et `rapports_btp` ; `btp_membre_equipe_meme_compte` sur
`equipe_membres_btp`), puis leurs deux fonctions. Aucune ligne n'est lue, modifiée ni supprimée ; rejouable. Après le
retour arrière, la base ne vérifie plus qu'une fiche désigne un chantier, un membre ou une équipe du même compte ; la
route `/api/btp` continue de le refuser avec un message clair. À n'employer que si un enregistrement légitime était
refusé à tort (« la fiche liée (chantier, membre ou équipe) est introuvable »). Comme pour la migration,
`lock_timeout` évite d'attendre derrière une transaction longue : en cas d'expiration, rien n'est retiré, relancer.
Joué sur PGlite par `tests/securite/btp-rattachements-meme-compte.test.ts`.

```sql
-- Rollback
set local lock_timeout = '5s';
DROP TRIGGER IF EXISTS btp_rattachements_meme_compte ON public.chantiers_btp;
DROP TRIGGER IF EXISTS btp_rattachements_meme_compte ON public.pointages_btp;
DROP TRIGGER IF EXISTS btp_rattachements_meme_compte ON public.depenses_btp;
DROP TRIGGER IF EXISTS btp_rattachements_meme_compte ON public.equipes_btp;
DROP TRIGGER IF EXISTS btp_rattachements_meme_compte ON public.membres_btp;
DROP TRIGGER IF EXISTS btp_rattachements_meme_compte ON public.situations_btp;
DROP TRIGGER IF EXISTS btp_rattachements_meme_compte ON public.retenues_btp;
DROP TRIGGER IF EXISTS btp_rattachements_meme_compte ON public.dc4_btp;
DROP TRIGGER IF EXISTS btp_rattachements_meme_compte ON public.rapports_btp;
DROP TRIGGER IF EXISTS btp_membre_equipe_meme_compte ON public.equipe_membres_btp;
DROP FUNCTION IF EXISTS public.btp_rattachements_meme_compte();
DROP FUNCTION IF EXISTS public.btp_membre_equipe_meme_compte();
```

---

## Migration 20261116 — Pointage BTP : employés affectés aux chantiers

Retire l'index « un pointage en cours par employé », la table `pointage_reglages_btp` puis la colonne
`chantiers_btp.membres_ids`. ATTENTION : retirer la colonne EFFACE les affectations individuelles enregistrées depuis
(les équipes, `equipes_btp.chantier_id`, restent) ; retirer la table efface l'activation du pointage automatique et la
trace de la confirmation des gérants (date, auteur), et coupe le mode automatique partout. Le code continue de marcher
sans elles : l'écran Pointage n'affecte plus que des équipes, le pointage se fait à la main, et il le signale ;
`/api/btp` enregistre les chantiers sans leurs employés. Aucun pointage n'est touché.

```sql
-- Rollback
DROP INDEX IF EXISTS public.pointages_btp_un_ouvert_par_membre;
DROP TABLE IF EXISTS public.pointage_reglages_btp;
ALTER TABLE public.chantiers_btp DROP COLUMN IF EXISTS membres_ids;
```

---

## Migration 20261117 — Pointage BTP en arrière-plan

Retire les tables `pointage_lignes_appareil_btp` (pointages écrits par un téléphone), `pointage_evenements_btp`
(journal des envois) et `pointage_appareils_btp` (téléphones qui pointent en arrière-plan, appli Vitfix Pro).
ATTENTION : cela coupe le pointage téléphone en poche de tous les employés. Leurs téléphones continuent d'envoyer leurs
arrivées et départs, que `/api/btp/pointage/evenement` ignore (réponse 200, file du téléphone vidée) ; l'onglet Pointer
de l'appli indique que la base de données doit être mise à jour, et chaque téléphone y retire ses zones à l'ouverture.
Le pointage page ouverte et le pointage à la main continuent. Les pointages déjà écrits par les téléphones restent
dans `pointages_btp` (mode automatique), comme les autres : aucun pointage n'est touché.

```sql
-- Rollback
DROP TABLE IF EXISTS public.pointage_lignes_appareil_btp;
DROP TABLE IF EXISTS public.pointage_evenements_btp;
DROP TABLE IF EXISTS public.pointage_appareils_btp;
```

---

## Migration 20261119 — Vitfix Signal : bureaux des cabinets

Script complet, relu et exécuté dans les tests (PGlite) : `supabase/retours-arriere/20261119_signalements_qr_bureaux.retour.sql`
(hors de `supabase/migrations` : jamais appliqué par la chaîne). Il retire les triggers et les deux fonctions des bureaux,
remet `signalements_qr_inviter_gestionnaire` dans son texte de la 20261112 (même signature, mêmes droits), retire les
clés étrangères, le contrôle et les colonnes `bureau_id` (fiche gestionnaire, copropriété), puis la table
`signalements_qr_bureaux`. ATTENTION : les bureaux et les rattachements sont perdus ; les lignes du journal restent
(actions existantes). Relever avant, en nombres seulement : bureaux, fiches rattachées, copropriétés rattachées (relevé
décrit en tête du script), par cette requête :

```sql
SELECT (SELECT count(*) FROM signalements_qr_bureaux) AS bureaux,
       (SELECT count(*) FROM signalements_qr_gestionnaires WHERE bureau_id IS NOT NULL) AS fiches_rattachees,
       (SELECT count(*) FROM signalements_qr_coproprietes WHERE bureau_id IS NOT NULL) AS coproprietes_rattachees;
```

Le code de la PR se replie sans ces objets (listes sans bureau, actions sur les bureaux 503).

---

## Procedure de restore complete (PITR)

En cas de probleme majeur :

1. Aller dans Supabase Dashboard > Database > Backups
2. Selectionner "Point in time recovery"
3. Choisir un timestamp AVANT l'execution de la migration problematique
4. Confirmer la restauration
5. Verifier que l'application fonctionne
6. Re-appliquer les migrations qui etaient correctes

**Temps de restore estime :** 5-15 minutes selon la taille de la base.

---

## Migration 20261115 — Équipe syndic : rôles et unicité de l'adresse par cabinet

Remet la contrainte `syndic_team_members_role_check` de la production à ses 5 rôles du 14/11/2026 et retire l'unicité
`(cabinet_id, email)`. À n'employer que si un problème était constaté après la migration : ensuite, les invitations
« Technicien » et « Juriste » échouent de nouveau (500), `/api/admin/init-team-table` aussi (42P10), et deux invitations
simultanées de la même adresse peuvent de nouveau créer deux lignes. Un seul bloc, tout ou rien, à lancer en entier dans
l'éditeur SQL : il s'arrête sans rien changer si une ligne porte déjà `syndic_technicien` ou `syndic_juriste` (lignes à
examiner avec Frédéric, jamais à modifier pour faire passer le retour arrière). Sur un projet construit depuis le dépôt,
ajouter `'syndic_juriste'` aux deux listes (les 6 rôles de `20260527_syndic_team_members.sql`). Après le retour arrière,
relancer `supabase/tests/syndic_equipe_roles_unicite.sql`.

```sql
-- Rollback (production)
DO $$
DECLARE
  lignes integer;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  LOCK TABLE public.syndic_team_members IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO lignes
  FROM public.syndic_team_members
  WHERE role NOT IN ('syndic_admin', 'syndic_tech', 'syndic_secretaire', 'syndic_gestionnaire', 'syndic_comptable');
  IF lignes > 0 THEN
    RAISE EXCEPTION 'Retour arrière impossible : % ligne(s) portent un rôle que l''ancienne contrainte refuse. Rien n''est appliqué.', lignes;
  END IF;
  ALTER TABLE public.syndic_team_members DROP CONSTRAINT IF EXISTS syndic_team_members_cabinet_id_email_key;
  ALTER TABLE public.syndic_team_members DROP CONSTRAINT IF EXISTS syndic_team_members_role_check;
  ALTER TABLE public.syndic_team_members ADD CONSTRAINT syndic_team_members_role_check
    CHECK (role IN ('syndic_admin', 'syndic_tech', 'syndic_secretaire', 'syndic_gestionnaire', 'syndic_comptable'));
END
$$;
```

---

## Migration 20261125 — Équipe BTP : catégorie professionnelle (`20261125_pro_team_members_job_title.sql`)

Retire la colonne `job_title` de `pro_team_members` (et sa contrainte de longueur). ATTENTION : les catégories saisies
sont perdues, et le code qui la lit doit être retiré AVANT : `GET /api/pro/team` retombe seul sur une lecture sans la
colonne (code 42703), mais l'export RGPD (`app/api/user/export-data`) la sélectionne et échouerait.

```sql
ALTER TABLE public.pro_team_members DROP CONSTRAINT IF EXISTS pro_team_members_job_title_longueur;
ALTER TABLE public.pro_team_members DROP COLUMN IF EXISTS job_title;
```

---

## Migration 20261125b — Équipe BTP : dérogations de droits réservées au serveur

Recrée les trois policies d'écriture de `pro_role_permissions` (forme de `20260610_rls_initplan_wrap.sql`) et rend aux
rôles `anon` et `authenticated` les droits retirés. ATTENTION : ceci ROUVRE la faille (un salarié connecté s'écrit
lui-même une dérogation FULL). À n'employer que si une écriture légitime depuis le navigateur était découverte (aucune
au 25/11/2026 : invitation et « Enregistrer les permissions » passent par `/api/pro/team` en service role).

```sql
CREATE POLICY "pro_perms_insert" ON public.pro_role_permissions FOR INSERT WITH CHECK (company_id = (select auth.uid()));
CREATE POLICY "pro_perms_update" ON public.pro_role_permissions FOR UPDATE USING (company_id = (select auth.uid()));
CREATE POLICY "pro_perms_delete" ON public.pro_role_permissions FOR DELETE USING (company_id = (select auth.uid()));
GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.pro_role_permissions TO anon, authenticated;
```

---

## Migration 20261126 — Outillage BTP : répertoire et vérification du vendredi (`20261126_btp_outillage.sql`)

Retire les deux tables créées par la migration. ATTENTION : cela EFFACE le répertoire des outils et véhicules saisi
depuis, et l'historique des vérifications du vendredi (qui a validé, ce qui manquait). Faire d'abord un export si ces
données comptent (`select * from public.outillage_btp` et `public.verifications_outillage_btp`, ou l'export RGPD
de la société, qui les contient). Le code continue de marcher sans elles : l'écran « Outillage et véhicules » indique
que la base doit être mise à jour, `/api/btp/outillage` répond `disponible: false` et refuse toute écriture (409).
Aucune autre table n'est touchée.

```sql
-- Rollback
DROP TABLE IF EXISTS public.verifications_outillage_btp;
DROP TABLE IF EXISTS public.outillage_btp;
```

## Migration 20261126b — Vitfix Signal : renommage (`20261126b_vitfixsignal_renommage.sql`)

La migration ne fait que deux choses : elle repose les commentaires (COMMENT ON) de 13 tables et d'une colonne
`signalements_qr_*` avec le nouveau nom du produit, et elle renomme la clé du repère de routage des comptes des
gestionnaires dans `auth.users.raw_app_meta_data` (ancienne clé → `vitfixsignal_cabinet`, même valeur). Aucune table,
aucune ligne des tables `signalements_qr_*`, aucune fonction, aucune policy ni aucun droit n'est touché.

Aucun retour arrière n'est nécessaire tant que le code du renommage est en production : il lit la nouvelle clé et, à
défaut, l'ancienne (`lib/vitfixsignal/ancien-nom.ts`, bloc E), et les commentaires n'ont aucun effet. Un retour n'a de
sens que si l'on redéploie le code d'AVANT le renommage, qui ne lit que l'ancienne clé : sans lui, les gestionnaires ne
seraient plus aiguillés vers l'espace de leur cabinet (ils ne perdent aucun droit : chaque route relit leur fiche).
Dans ce cas seulement, rejouer l'`UPDATE` de la migration en ÉCHANGEANT les deux noms de clé (l'ancien nom est écrit
dans le fichier de la migration), sur le modèle ci-dessous où `<ancienne_cle>` est à remplacer. Les commentaires
peuvent rester tels quels.

```sql
-- Rollback (seulement avec le code d'avant le renommage) : nouvelle clé → ancienne clé, même valeur.
UPDATE auth.users
   SET raw_app_meta_data = (raw_app_meta_data - 'vitfixsignal_cabinet')
       || jsonb_build_object('<ancienne_cle>', raw_app_meta_data -> 'vitfixsignal_cabinet')
 WHERE raw_app_meta_data -> 'vitfixsignal_cabinet' IS NOT NULL;
```

### Retour du Worker à une version d'avant le renommage : à éviter

**Corriger en avant plutôt que revenir en arrière.** La compatibilité ne joue que dans un sens : le code du renommage
accepte tout ce qui existait sous l'ancien nom, mais le code d'AVANT ne connaît rien de ce qui porte le nouveau. Après
un retour du Worker (rollback Cloudflare) à une version d'avant le renommage, même pour un incident sans rapport, ce
qui a été émis ou enregistré DEPUIS le déploiement du renommage cesse de marcher jusqu'au redéploiement du code du
renommage. Rien n'est détruit en base : tout remarche dès ce redéploiement, sauf les oppositions reçues entre-temps.

| Émis ou fait depuis le déploiement du renommage | Sous le code d'avant | À faire |
|---|---|---|
| Invitation d'un gestionnaire (signée sous le nouveau nom d'espace) | Lien refusé | Renvoyer chaque invitation en attente depuis l'écran des gestionnaires : elle est signée par le code en ligne |
| Accès accepté par un gestionnaire (seule la clé `vitfixsignal_cabinet` est posée) ; tous les comptes si la migration 20261126b est appliquée | Le gestionnaire n'est plus aiguillé vers l'espace de son cabinet (aucun droit perdu) | Rejouer l'`UPDATE` ci-dessus (nouvelle clé → ancienne clé) |
| Message de diffusion : lien de la page (signé sous le nouveau contexte) | « Lien inconnu » | Rien : le lien revaut au redéploiement |
| Message de diffusion : en-tête « un clic » (nouvelle route d'API) | 404 : **l'opposition est perdue, sans aucun signal** | Relever dans le journal des requêtes du Worker les `POST` reçus en 404 sur `/api/vitfixsignal/desinscription/un-clic/…` pendant le retour ; après le redéploiement, rejouer chacun à l'identique (même adresse, corps `List-Unsubscribe=One-Click`) : la route vérifie la signature et enregistre l'opposition. Si le journal ne les a pas gardés, le signaler au référent métier : des oppositions ont pu ne pas être enregistrées |
| Plainte reçue par Resend sur un message envoyé depuis le déploiement (nouvelle étiquette) | Non convertie en opposition | Relever dans Resend les plaintes de la période et enregistrer chaque opposition |
| Pages de l'espace sous `/vitfixsignal/` (favoris, liens reçus) | 404 | Rien : elles reviennent au redéploiement |
| Filet de reprise (`vitfixsignal-diffusion-reprise.yml`) | Continue de marcher tant que le workflow appelle l'ancienne adresse | Rien |

Trois précautions rendent ce retour moins coûteux :

- ne supprimer les anciens secrets du Worker (`wrangler secret delete`) et l'ancienne variable de dépôt GitHub qu'une
  fois le retour arrière exclu : le code d'avant ne lit que les anciens noms, et sans eux aucune diffusion ne part
  (les liens de désinscription répondent 503) ;
- ne pas faire appeler la nouvelle route par le workflow du filet de reprise avant cette même échéance ;
- jamais de retour (ni de déploiement) pendant qu'une diffusion est en cours d'envoi : un lot à l'issue incertaine
  serait rejoué sous une autre clé d'idempotence, donc envoyé deux fois.

---

## Migration 20261128d — Catégorie des outils BTP (`20261128d_btp_outillage_categorie.sql`)

Retire la colonne `categorie` d'`outillage_btp`. ATTENTION : cela EFFACE la catégorie choisie pour chaque outil (les
outils eux-mêmes, leur emplacement et les vérifications du vendredi restent). Le code continue de marcher sans elle :
l'écran range toutes les ferramentas sous « Sem categoria » (les viaturas restent sous « Viaturas »), et
`/api/btp/outillage` refuse alors toute création ou
modification (409 `migration_categorie`, l'écran le dit) ; la vérification du vendredi et le retrait d'un outil
marchent toujours. Aucune autre table n'est touchée.

```sql
-- Rollback
ALTER TABLE public.outillage_btp DROP CONSTRAINT IF EXISTS outillage_btp_categorie_valide;
ALTER TABLE public.outillage_btp DROP COLUMN IF EXISTS categorie;
```

---

## Migration 20261128e — Outillage BTP : pontos de obra et ferramentas dans les viaturas (`20261128e_btp_outillage_points_viaturas.sql`)

Retire la table `outillage_points_btp` et les colonnes `point_id` et `viatura_id` d'`outillage_btp`. ATTENTION : cela
EFFACE les pontos de obra créés (nom, morada) et l'emplacement de tout ce qui y était rangé ou était rangé dans une
viatura : ces éléments reviennent alors au dépôt (armazém), sans perte des éléments eux-mêmes, de leurs catégories ni
des vérifications du vendredi. Noter d'abord où ils étaient si cela compte (`select id, nom, point_id, viatura_id from
public.outillage_btp where point_id is not null or viatura_id is not null`, et `select * from
public.outillage_points_btp`, ou l'export RGPD de la société). Le code continue de marcher sans elle : l'écran dit que
les pontos de obra et les ferramentas dans les viaturas attendent la mise à jour de la base, `/api/btp/outillage` rend
`pointsDisponibles: false` et refuse ce qui en a besoin (409 `migration_points`) ; le dépôt, les obras et la
vérification du vendredi marchent comme avant. Aucune autre table n'est touchée.

```sql
-- Rollback
ALTER TABLE public.outillage_btp DROP CONSTRAINT IF EXISTS outillage_btp_un_seul_emplacement;
ALTER TABLE public.outillage_btp DROP CONSTRAINT IF EXISTS outillage_btp_viatura_pour_un_outil;
DROP INDEX IF EXISTS public.outillage_btp_societe_viatura;
DROP INDEX IF EXISTS public.outillage_btp_point;
ALTER TABLE public.outillage_btp DROP COLUMN IF EXISTS viatura_id;
ALTER TABLE public.outillage_btp DROP COLUMN IF EXISTS point_id;
DROP TABLE IF EXISTS public.outillage_points_btp;
```

---

## Migration 20261128m — Messagerie pro : écritures réservées au serveur (`20261128m_messagerie_ecritures_serveur.sql`)

Rend aux rôles `anon` et `authenticated` les droits d'écriture retirés sur `conversations` et `conversation_messages`.
ATTENTION : ceci ROUVRE la faille (un compte connecté écrit lui-même un message marqué côté prestataire, réécrit le côté
ou le contenu d'un message de ses conversations, change l'`artisan_id` d'une conversation). À n'employer que si une
écriture légitime depuis le navigateur était découverte (aucune au 28/11/2026 : le code passe par les routes serveur en
service role). Aucune policy n'a été touchée par la migration : rien à recréer. Rendre exactement les droits relevés
par la lecture faite AVANT la migration (`supabase/tests/messagerie_ecritures_serveur.sql`, champ `droits`) : le GRANT
ci-dessous correspond aux droits par défaut de Supabase (tout accordé à `anon` et `authenticated`) ; retirer de la liste
tout droit qui était déjà à `false` avant. Après le retour arrière, relancer la même lecture.

```sql
-- Rollback (droits par défaut de Supabase ; à ajuster sur la lecture d'avant)
GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.conversations TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.conversation_messages TO anon, authenticated;
```

---

## Migration 20261129 — Agendas BTP : plusieurs agendas, réunions et rendez-vous (`20261129_btp_agendas.sql`)

Retire les deux tables créées par la migration. ATTENTION : cela EFFACE les agendas de chaque société et toutes leurs
réunions et rendez-vous (sur place, téléphoniques), avec leurs rappels. Faire d'abord un export si ces données comptent
(`select * from public.agendas_btp` et `public.evenements_agenda_btp`, ou l'export RGPD de la société, qui les
contient). Le code continue de marcher sans elles : l'agenda de la société indique que la base doit être mise à jour,
`/api/btp/agenda` répond `disponible: false` (les réservations clients et les débuts et fins de chantier restent
affichés) et refuse toute écriture (409 `migration_requise`). Les notifications déjà programmées sur un téléphone sont
annulées au passage suivant de l'appli. Aucune autre table n'est touchée.

```sql
-- Rollback
DROP TABLE IF EXISTS public.evenements_agenda_btp;
DROP TABLE IF EXISTS public.agendas_btp;
```

---

## Migration 20261129v — Outillage BTP : responsable d'une viatura (`20261129v_btp_outillage_viatura_responsavel.sql`)

Retire la colonne `responsavel_id` d'`outillage_btp`. ATTENTION : cela EFFACE le responsable choisi pour chaque viatura
(les viaturas, leurs ferramentas, leurs emplacements et les vérifications du vendredi restent). Le code continue de
marcher sans elle : chaque viatura s'affiche « sans responsable » et `/api/btp/outillage` refuse d'en enregistrer un
(409 `migration_responsavel`, l'écran le dit). Aucune autre table n'est touchée.

```sql
-- Rollback
ALTER TABLE public.outillage_btp DROP CONSTRAINT IF EXISTS outillage_btp_responsavel_pour_une_viatura;
ALTER TABLE public.outillage_btp DROP COLUMN IF EXISTS responsavel_id;
```

---

## Migration 20261204 — Documents des salariés BTP : fiches de paie, contrat, justificatifs (`20261204_documents_salaries_btp.sql`)

Retire la table `documents_salaries_btp` et le seau privé `documents-salaries`. ATTENTION : cela EFFACE tous les
documents déposés pour les employés (fiches de paie, contrats, avenants, attestations, justificatifs envoyés par les
salariés) et leur date d'ouverture. Ce sont des pièces que l'employeur doit pouvoir produire : les télécharger avant
(Équipes › Documents de chaque employé, ou Storage › `documents-salaries` dans Supabase). Le code continue de marcher
sans eux : « Mon espace salarié » affiche la fiche, les heures et les droits, et indique que les documents ne sont pas
encore activés ; `/api/btp/documents-salaries` refuse tout dépôt (503 `migration_requise`). Aucune autre table n'est
touchée.

1. Vider puis supprimer le seau dans Supabase : Storage › `documents-salaries` › tout sélectionner › Delete, puis
   « Delete bucket ». Supabase refuse la suppression directe des fichiers par SQL (`storage.objects`) : passer par
   l'écran ou l'API Storage.
2. Puis, dans l'éditeur SQL :

```sql
-- Rollback
DROP TABLE IF EXISTS public.documents_salaries_btp;
```

---

## Migration 20261204s — Seguros BTP : assurances des viaturas et de la société (`20261204s_btp_seguros.sql`)

Supprime la table `seguros_btp`. ATTENTION : cela EFFACE toutes les assurances saisies dans le module Seguros (viaturas
et entreprise : assureur, police, échéances, primes). Les viaturas du répertoire Ferramentas e viaturas
(`outillage_btp`) ne sont pas touchées. Le code continue de marcher sans elle : l'écran Seguros affiche « Disponível após
a atualização da base de dados » et `/api/btp/seguros` refuse toute écriture (409 `migration_requise`). Exporter d'abord
les lignes si elles doivent être gardées (`select * from public.seguros_btp`).

```sql
-- Rollback
DROP TABLE IF EXISTS public.seguros_btp;
```

---

## Migration 20261204c — Contas BTP : talões, faturas et recibos de l'équipe (`20261204c_btp_contas.sql`)

Retire les tables `contas_btp` et `contas_btp_fichiers` et le seau privé `contas-btp`. ATTENTION : cela EFFACE toutes les
contas enregistrées (dates, catégories, valeurs, remboursements) et leurs justificatifs (photos des talões, faturas,
recibos). Ce sont des pièces comptables : télécharger d'abord chaque mois (Contas › « Descarregar o mês », archive ZIP
avec le tableau CSV), ou Storage › `contas-btp` dans Supabase. Le code continue de marcher sans elles : l'écran Contas
indique que le module n'est pas encore activé et `/api/btp/contas` refuse toute écriture (503 `migration_requise`).
Aucune autre table n'est touchée.

1. Vider puis supprimer le seau dans Supabase : Storage › `contas-btp` › tout sélectionner › Delete, puis
   « Delete bucket » (Supabase refuse la suppression directe des fichiers par SQL).
2. Puis, dans l'éditeur SQL :

```sql
-- Rollback
DROP TABLE IF EXISTS public.contas_btp_fichiers;
DROP TABLE IF EXISTS public.contas_btp;
```

## Migration 20261206c — Contas BTP : fatura au NIF de la société (`20261206c_btp_contas_nif_empresa.sql`)

Retire la colonne `contas_btp.nif_empresa`. ATTENTION : les marques « Sem NIF da empresa » sont perdues, et ces contas
recomptent leur IVA comme récupérable dans la rentabilité des obras (noter d'abord les contas concernées : le CSV du mois
en a la colonne). Le code continue de marcher sans elle : toutes les contas sont lues « avec NIF », et décocher la case
répond 503 `nif_indisponible`. Aucune autre colonne ni table n'est touchée.

```sql
-- Rollback
ALTER TABLE public.contas_btp DROP COLUMN IF EXISTS nif_empresa;
```

## Migration 20261207 — Vitfix Signal : e-mail de clôture au déclarant (`20261207_signalements_qr_cloture.sql`)

Retire de `signalements_qr` les quatre colonnes de la clôture, leurs contraintes, l'index partiel
`idx_signalements_qr_cloture_le` et la fonction de purge `signalements_qr_cloture_purger()`. ATTENTION : la date des clôtures, le texte des commentaires adressés aux déclarants
et la trace des e-mails de clôture (date d'envoi, raison d'un échec) sont perdus ; les exporter d'abord s'ils doivent
être gardés (`select id, cloture_le, cloture_commentaire, cloture_email_envoye_le, cloture_email_erreur from
public.signalements_qr where cloture_le is not null`). Le code continue de marcher sans elles : le statut change,
l'e-mail de clôture part (l'envoi unique repose sur l'écriture conditionnée du statut, pas sur ces colonnes), ni le
commentaire ni l'état de l'envoi ne sont enregistrés, et la purge quotidienne ne fait rien (le job
`vitfixsignal-purge-cloture` de `crons.yml` répond 200 « migration absente » ; replis journalisés une fois par isolat ;
le journal `signalement.statut` garde la demande). Aucune autre colonne ni table n'est touchée ; les
signalements, leurs statuts et le journal restent tels quels.

Pour arrêter seulement la purge des 12 mois en gardant les colonnes : `DROP FUNCTION IF EXISTS
public.signalements_qr_cloture_purger();` suffit (les commentaires ne sont alors plus effacés : à ne faire qu'en accord
avec la durée de conservation annoncée par le cabinet).

```sql
-- Rollback
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP FUNCTION IF EXISTS public.signalements_qr_cloture_purger();
DROP INDEX IF EXISTS public.idx_signalements_qr_cloture_le;
ALTER TABLE public.signalements_qr DROP CONSTRAINT IF EXISTS signalements_qr_cloture_datee;
ALTER TABLE public.signalements_qr DROP CONSTRAINT IF EXISTS signalements_qr_cloture_email_etat;
ALTER TABLE public.signalements_qr DROP CONSTRAINT IF EXISTS signalements_qr_cloture_email_erreur_longueur;
ALTER TABLE public.signalements_qr DROP CONSTRAINT IF EXISTS signalements_qr_cloture_commentaire_longueur;
ALTER TABLE public.signalements_qr DROP COLUMN IF EXISTS cloture_email_erreur;
ALTER TABLE public.signalements_qr DROP COLUMN IF EXISTS cloture_email_envoye_le;
ALTER TABLE public.signalements_qr DROP COLUMN IF EXISTS cloture_commentaire;
ALTER TABLE public.signalements_qr DROP COLUMN IF EXISTS cloture_le;
COMMIT;
NOTIFY pgrst, 'reload schema';
```

## Migration 20261218 — Documents d'obra pour l'équipe : matériaux, planning, fiches techniques (`20261218_documents_obra_btp.sql`)

Retire la table `documents_obra_btp` et le seau privé `documents-obra`. ATTENTION : cela EFFACE tous les documents
déposés dans les obras pour l'équipe (listes de matériaux, plannings, fiches techniques). Les télécharger avant si
nécessaire (Obras › « Documentos para a equipa » de chaque obra, ou Storage › `documents-obra` dans Supabase). Le code
continue de marcher sans eux : la fiche Obra de l'appli Vitfix Equipa affiche le planning et dit qu'aucun document n'a
encore été envoyé ; `/api/btp/documents-obra` refuse tout dépôt (503 `migration_requise`). Aucune autre table n'est
touchée ; une obra n'est plus retenue par ses documents.

1. Vider puis supprimer le seau dans Supabase : Storage › `documents-obra` › tout sélectionner › Delete, puis
   « Delete bucket ». Supabase refuse la suppression directe des fichiers par SQL (`storage.objects`) : passer par
   l'écran ou l'API Storage.
2. Puis, dans l'éditeur SQL :

```sql
-- Rollback
DROP TABLE IF EXISTS public.documents_obra_btp;
```

## Migration 20261223 — Portail copropriétaire : invitation d'un résident en attente (`20261223_invitation_portail_residents.sql`)

Retire les colonnes `invitation_portail_expire_le` et `invitation_portail_locataire_expire_le` de `syndic_coproprios`.
Le code continue de marcher sans elles : les invitations partent et s'acceptent, les liens déjà envoyés restent valables
jusqu'à leur date, mais l'écran Extranet du syndic oublie « Invitation envoyée » dès qu'il le quitte, et un lien déjà
utilisé rouvrirait, jusqu'à sa date, un accès fermé entre-temps. Aucun accès ouvert n'est touché.

```sql
-- Rollback
ALTER TABLE public.syndic_coproprios DROP COLUMN IF EXISTS invitation_portail_expire_le;
ALTER TABLE public.syndic_coproprios DROP COLUMN IF EXISTS invitation_portail_locataire_expire_le;
```
