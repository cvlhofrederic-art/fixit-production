# Sentry — Alertes patterns anormaux (FR-V3)

> Configurées dans le dashboard Sentry, projet Vitfix Production. Ce document trace les règles à maintenir.

## Alertes critiques (notification immédiate Slack/email)

### 1. Mass cancel detector
- **Trigger** : > 5 événements `category:doc-cancel` en 1 minute pour le même `user_id`
- **Action** : alerte email + ban temporaire automatique du user (rate limit dynamique)
- **Pourquoi** : signal d'attaque (compromise de compte) ou bug applicatif (loop)
- **Source** : breadcrumbs ajoutés par `app/api/document-cancel/route.ts`

### 2. Hash chain break detected
- **Trigger** : événement avec tag `chain_status=broken`
- **Action** : alerte critique immédiate
- **Pourquoi** : altération post-émission d'un document, ou bug de génération hash
- **Source** : à instrumenter dans une cron job nightly qui scan `v_*_chain_check`

### 3. Status transition rejected by trigger
- **Trigger** : événement avec exception PostgreSQL `check_violation` sur `validate_*_transition`
- **Action** : alerte email
- **Pourquoi** : tentative de retour en arrière de statut (ex: paid → pending) — signal de bug ou attaque
- **Source** : Sentry capture les exceptions Supabase automatiquement

### 4. Massive DELETE attempt on devis/factures
- **Trigger** : événement avec tag `agent_type=devis-sync` + exception RLS error mentionnant "denied"
- **Action** : alerte critique
- **Pourquoi** : tentative d'utiliser l'ancien chemin de hard delete (devrait être impossible côté API mais double sécurité)

## Alertes warning (notification email seulement)

### 5. PT fatura emission attempt
- **Trigger** : tag `agent_type=portugal-fiscal` avec status 410 (route désactivée)
- **Action** : email warning hebdomadaire si > 0 tentatives
- **Pourquoi** : détecter si un user PT essaie d'émettre — signal qu'on devrait accélérer l'intégration Moloni

### 6. Cron anonymisation fail
- **Trigger** : `cron job anonymize_old_devis OR anonymize_old_factures` non exécuté pendant > 35 jours
- **Action** : email warning
- **Pourquoi** : conformité RGPD — l'anonymisation doit tourner mensuellement

### 7. PA inbound webhook signature mismatch
- **Trigger** : événement avec tag `agent_type=pa-incoming` + status 401
- **Action** : email warning si > 5 occurrences/jour
- **Pourquoi** : signal de tentative de spam ou de mauvaise config HMAC

### 8. Suppression de compte RGPD incomplète
- **Trigger** : `DELETE /api/user/delete-account` a supprimé le compte, mais des lignes ou des fichiers restent (réponse
  207), ou une erreur inattendue l'a interrompue après la suppression du compte (réponse 500).
- **Signalement au support (le canal dont dépend la promesse des 30 jours)** : un e-mail à `contact@vitfix.io`, envoyé
  par la route AVANT sa réponse (`lib/suppression-compte-signalement.ts`, par Resend), objet « [RGPD] Suppression de
  compte incomplète : à effacer au plus tard le JJ/MM/AAAA » (30 jours après la suppression). Il donne le compte, la
  fiche, la société d'un salarié, les tables et chaque reste de fichiers sous ce qu'il faut en faire ; après une erreur
  inattendue, il dit que ce qui reste n'est pas connu (requête 1 de la section suivante). Un envoi manqué est journalisé
  (« Signalement au support non envoyé… », ligne JSON des journaux du Worker, avec le compte). **Effacer l'e-mail une fois
  la suppression terminée** : il porte les identifiants d'un compte supprimé (`docs/data-retention-policy.md`).
- **Sentry, en double seulement** : la route journalise aussi l'erreur « Suppression de compte RGPD incomplète »
  (message « Compte supprimé, données restantes non effacées »), mais le SDK serveur de Sentry ne sait pas l'envoyer
  depuis le Worker : il passe par `node:https.request`, et le Worker (`wrangler.toml` : `compatibility_date` 2024-09-23,
  sans le drapeau `enable_nodejs_http_modules`) reçoit à la place le module de remplacement d'unenv, dont `request` lève
  « not implemented » ; l'événement est perdu sans bruit (`tests/lib/suppression-compte-signalement.test.ts`, contre-
  épreuve). Les alertes 1 à 7 de ce document, venues des routes serveur, sont touchées de la même façon. La règle Sentry
  ci-dessous peut être créée, mais ne remplace pas l'e-mail ; elle ne servira que le jour où Sentry serveur enverra
  depuis le Worker (transport par fetch, ou date de compatibilité au moins égale au 15/08/2025 : décision à part).
  Règle (Alerts → Create Alert → Issues ; libellés de https://docs.sentry.io/product/alerts/create-alerts/issue-alert-config/,
  lue le 28/11/2026) :
  - *When* : « An event or issue activity is captured » (un événement d'un problème nouveau ou déjà ouvert). Pas « A new
    issue is created » : tous les 207 se regroupent sous la même erreur, et cette condition ne préviendrait que du
    premier ;
  - *If* : « Event attribute », attribut `exception.value`, égal à `Suppression de compte RGPD incomplète` ;
  - *Then* : e-mail au support ; *Throttling* : « Get notified on every trigger » (valeur par défaut).
- **Action** : traiter chaque signalement dans les **30 jours** qui suivent la suppression (délai promis par la
  politique de confidentialité et par la page publique de suppression du compte).
- **Pourquoi** : le compte est supprimé, mais des lignes ou des fichiers n'ont pas pu être effacés par la route.
- **Contenu du signalement** (e-mail ; mêmes clés dans le journal et, s'il arrivait, dans les données complémentaires de
  l'événement Sentry), sans adresse e-mail ni nom. Une clé par catégorie, chacune un nombre ou une liste de chaînes
  (Sentry ramènerait à « [Object] » ou « [Array] » ce qui est plus profond que trois niveaux et couperait chaque donnée
  au-delà de 16 ko : `tests/api/user-delete-account-sentry.test.ts`). Une liste garde au plus 100 entrées et environ
  15 ko ; coupée, elle finit par « … et N de plus, non listés » : la requête 1 de la section suivante retrouve tout ce
  qui reste sous les dossiers du compte.
  - `compte`, `fiche` : identifiants complets du compte supprimé et de sa fiche (`null` sans fiche) ;
  - `societe` : pour un salarié d'une société seulement, le compte du gérant, dont les fiches désignent ce qui reste à
    la société ;
  - `tables` : tables restées en échec, à vider pour ce compte (colonnes de la phase 3 de la route) ;
  - `fichiersRestants` : objets restés dans le stockage (un dossier non parcouru compte pour un, une session de suivi
    non vérifiée pour deux : elle et son entrée d'index) ;
  - `fichiersEnEchec`, `fichiersHorsPlafond` : fichiers du compte (`seau/chemin`), à effacer tels quels ; une session de
    suivi d'un lot refusé y figure avec son entrée d'index (`tracking/proprietaires/{compte}/{jeton}`), gardée avec elle ;
  - `fichiersDossiersNonParcourus` : dossiers du compte (`seau/dossier/`), à vider ;
  - `fichiersSessionsSuiviNonVerifiees` : sessions de suivi GPS (`tracking/{jeton}.json`) de l'index du compte, non
    relues ; chacune garde son entrée `tracking/proprietaires/{compte}/{jeton}`. N'effacer une session que si son champ
    `artisan_user_id` vaut `compte` (la télécharger depuis Storage pour le lire), puis effacer son entrée ; sinon,
    n'effacer que l'entrée ;
  - `fichiersNomsRefusesNombre`, `fichiersNomsRefusesDossiers` : nombre d'objets au nom refusé par le contrôle des
    chemins, et leurs dossiers parents (`seau/dossier/`) : les examiner dans Storage, sans rien effacer hors de ces
    dossiers ;
  - `fichiersAVerifier` : fichiers rangés hors des dossiers du compte que désignait une de ses colonnes, sous la forme
    `seau/chemin (colonne, colonne)`. **Ne jamais les effacer sans la vérification ci-dessous** : le compte a pu écrire
    lui-même dans la colonne l'adresse du fichier d'un autre.
- **Effacement** : par l'interface de Supabase (Storage → seau → dossier → cocher les fichiers, ou le dossier → Delete),
  jamais par une requête SQL : Supabase refuse une suppression directe dans `storage.objects`.
- **Vérification d'un fichier à vérifier** (lecture seule, éditeur SQL de Supabase ; `<chemin>` : le chemin sans le
  seau, par exemple `logos/1764000000000_dddddddd.png`) :
  ```sql
  select 'fiche' as source, id::text as ligne from public.profiles_artisan
    where concat_ws(' ', logo_url, profile_photo_url, kbis_url, insurance_url, id_document_url) like '%<chemin>%'
  union all
  select 'compte', id::text from auth.users where raw_user_meta_data::text like '%<chemin>%'
  union all
  select 'message', id::text from public.booking_messages where attachment_url like '%<chemin>%'
  union all
  select 'sauvegarde', user_id::text from public.user_storage where value::text like '%<chemin>%';
  ```
  (Ajouter `id_document_verso_url` et `portfolio_photos::text` à la première requête si ces colonnes existent en
  production.) Aucune ligne, et aucun segment du chemin n'est l'identifiant d'un autre compte ou d'une autre fiche
  encore présents (sauf un membre de l'équipe de la société supprimée) : effacer le fichier (Supabase > Storage > seau >
  fichier > Delete). Sinon : le garder, il est à quelqu'un d'autre.
- **Source** : `app/api/user/delete-account/route.ts`, `lib/suppression-compte-fichiers.ts`,
  `lib/suppression-compte-signalement.ts`.

### Suppression faite à la main (demande par e-mail, compte refusé en ligne)

La route est seule à relever et effacer les fichiers d'un compte et ses tables sans lien de cascade ; supprimer un compte
depuis le tableau de bord de Supabase (Authentication → Users) laisse tous ses fichiers et ces tables (fiche publique,
réservations, services, disponibilités, absences, abonnement, suivi, équipe…). Quand le support supprime un compte
lui-même — demande reçue par e-mail (page publique, « Ou par e-mail »), compte refusé par la route (409
`documents_a_conserver`, 500 `suppression_impossible`) —, il efface ses données et ses fichiers **dans les 30 jours** qui
suivent la demande (promesse de la page publique), sauf ce que la page dit conservé : devis et factures et leur
numérotation, et les autres pièces comptables d'une société (dépenses, situations de travaux, retenues de garantie),
10 ans. Un compte syndic ou super admin (403 `suppression_en_ligne_fermee`, décision C16) est hors de cette procédure :
la comptabilité des copropriétés n'y est pas couverte, Frédéric le traite à part.

**Dossiers du compte** : mêmes règles que `dossiersDuCompte` de `lib/suppression-compte-fichiers.ts`, pour `<compte>`
(`auth.users.id`) et `<fiche>` (`profiles_artisan.id` de sa fiche, s'il en a une) :
- seaux `artisan-documents`, `profile-photos` et `artisan-photos`, dans chacun : `<compte>/…` ; `{racine}/<compte>/…`
  pour les racines `misc`, `profiles`, `kbis`, `insurance`, `logos`, `messages`, `clients` et `en-quotes` ;
  `wallet/<compte>/…`, `wallet/<fiche>/…`, `portfolio/<compte>/…` et `portfolio/<fiche>/…` ;
- avec une fiche : `artisan-photos/<fiche>/…`, `profile-photos/profiles/<fiche>/…` et `profile-photos/logos/<fiche>/…` ;
- suivi GPS (seau `tracking`) : les entrées `proprietaires/<compte>/<jeton>` et chaque session `<jeton>.json` qu'elles
  désignent, effacée seulement si son champ `artisan_user_id` vaut `<compte>` ;
- jamais `syndic-ged/`, `syndic-interventions/` ni `syndic-logos/` (données des cabinets), ni un autre seau.

Salarié d'une société (`app_metadata.company_id` : le compte du gérant, `<societe>`, différent de `<compte>`) :
- sans fiche à lui, ni `profile-photos/profiles/<compte>/` ni `profile-photos/logos/<compte>/` : ce sont le logo et la
  photo de la société qu'il a changés ;
- jamais un fichier que désigne une fiche de la société ; les photos de chantier qu'il a prises sont sous la fiche de la
  société et restent à elle.
Société (le compte du gérant) : ses dossiers et ceux de sa fiche, jamais ceux de ses salariés, dont les comptes restent.

**Marche à suivre** (les requêtes de lecture se lancent dans l'éditeur SQL de Supabase ; une requête d'écriture, Frédéric
clique lui-même Run)
1. Vérifier que la demande vient de l'adresse e-mail du compte (demande par e-mail).
2. **Avant toute suppression** (la fiche et ses colonnes partent avec le compte), relever et garder le résultat des
   requêtes 0, 1 et 2 ci-dessous (lecture seule).
3. **Cas A — rien à conserver** (la requête 0 ne compte rien) :
   1. supprimer le compte : Supabase → Authentication → Users → le compte → Delete user ; ses données rattachées par
      cascade partent avec lui. Si Supabase refuse, une référence le retient : la requête 4 (lecture) donne les tables
      en `restrict` ou `aucune action` ; une ligne à conserver (devis, facture, numérotation, pièce comptable) mène au
      cas B, une autre (charges fixes, offre ou candidature de la Bourse aux Marchés) s'efface d'abord, puis on recommence ;
   2. requête 3 (écriture) : les tables sans lien de cascade, celles de la phase 3 de la route, dans son ordre ;
   3. étape 5 ci-dessous.
4. **Cas B — documents à conserver** (la requête 0 compte au moins une ligne ; refus 409, ou 500 de la base) :
   **proposition à valider par Frédéric avant le premier usage**. Le compte n'est pas supprimé : ses devis, factures,
   numérotation et pièces comptables le désignent (clés sans action ou en `restrict` vers `auth.users`), et sa
   suppression effacerait par cascade `user_storage`, où vivent les devis et les factures d'un artisan.
   1. requête 3 (écriture), sans la ligne `pt_fiscal_series` (séries de la numérotation portugaise, gardées avec elle) ;
   2. pour chaque autre table que donne la requête 4 : effacer les lignes du compte, sauf `devis`, `factures`,
      `factures_recues`, `pt_fiscal_documents`, `doc_sequences`, `situations_btp`, `retenues_btp`, `depenses_btp` ;
      dans `user_storage`, garder seulement les clés `fixit_documents_*` et `fixit_drafts_*` ; `dc4_btp`,
      `pointages_btp`, `charges_fixes` et la Bourse aux Marchés s'effacent ;
   3. fermer le compte sans le supprimer (forme à décider par Frédéric : adresse e-mail remplacée, nom et métadonnées
      vidés, mot de passe et sessions retirés, connexion bloquée), pour que la page reste vraie (« Votre compte :
      adresse e-mail, mot de passe et nom » effacés) ;
   4. étape 5 ci-dessous.
5. Effacer par l'interface Storage de Supabase (Storage → seau → dossier → cocher → Delete ; une suppression SQL
   directe dans `storage.objects` est refusée par Supabase) : les fichiers de la requête 1, sessions de suivi comprises
   après le contrôle de leur champ `artisan_user_id` ; puis, parmi les fichiers que désigne la requête 2 hors de ces
   dossiers, ceux qui passent la vérification de l'alerte 8 (« Vérification d'un fichier à vérifier »).
6. Contrôle : relancer les requêtes 1 et 0 ; il ne reste que ce qui a été gardé à dessein (session d'un autre compte,
   fichier protégé, documents conservés).

Requête 0 — documents à conserver (lecture seule ; `<fiche>` : `''` sans fiche). Une table absente de la production
(erreur « relation … does not exist ») ne contient rien : retirer sa ligne.
```sql
with p as (select '<compte>'::uuid as compte, nullif('<fiche>', '')::uuid as fiche)
select 'devis' as source, count(*) from public.devis d, p where d.artisan_user_id = p.compte or d.artisan_id = p.fiche
union all select 'factures', count(*) from public.factures f, p where f.artisan_user_id = p.compte or f.artisan_id = p.fiche
union all select 'factures_recues', count(*) from public.factures_recues r, p where r.artisan_user_id = p.compte
union all select 'pt_fiscal_documents', count(*) from public.pt_fiscal_documents t, p where t.artisan_id in (p.compte, p.fiche)
union all select 'doc_sequences', count(*) from public.doc_sequences s, p where s.artisan_user_id = p.compte
union all select 'situations_btp', count(*) from public.situations_btp s, p where s.owner_id = p.compte
union all select 'retenues_btp', count(*) from public.retenues_btp s, p where s.owner_id = p.compte
union all select 'depenses_btp', count(*) from public.depenses_btp s, p where s.owner_id = p.compte
union all select 'user_storage (documents)', count(*) from public.user_storage u, p
  where u.user_id = p.compte and (u.key like 'fixit\_documents\_%' or u.key like 'fixit\_drafts\_%')
    and u.value::text not in ('[]', '""', 'null');
```
(Un salarié d'une société : ses devis et factures sont à la société, seule la base compte pour lui, pas `user_storage`.)

Requête 3 — tables sans lien de cascade (ÉCRITURE : Frédéric clique Run ; les mêmes que la phase 3 de la route, dans
son ordre ; sans fiche, retirer le bloc « fiche ») :
```sql
delete from public.booking_messages where sender_id = '<compte>';
delete from public.bookings where client_id = '<compte>';
-- fiche
delete from public.pt_fiscal_series where artisan_id = '<fiche>';
delete from public.artisan_photos where artisan_id = '<fiche>';
delete from public.availability_services where artisan_id = '<fiche>';
delete from public.artisan_absences where artisan_id = '<fiche>';
delete from public.artisan_notifications where artisan_id = '<fiche>';
delete from public.bookings where artisan_id = '<fiche>';
delete from public.services where artisan_id = '<fiche>';
delete from public.profiles_artisan where id = '<fiche>';
-- compte
delete from public.profiles_client where user_id = '<compte>';
delete from public.subscriptions where user_id = '<compte>';
delete from public.tracking_sessions where artisan_id = '<compte>';
delete from public.pro_team_members where company_id = '<compte>';
delete from public.charges_fixes where owner_id = '<compte>';
```
(Une table absente de la production : retirer sa ligne. Les tables syndic de la route ne concernent que les comptes
syndic, hors de cette procédure.)

Requête 4 — tables qui désignent un compte (lecture seule) :
```sql
select c.conrelid::regclass as table_, a.attname as colonne,
       case c.confdeltype when 'c' then 'cascade' when 'n' then 'set null' when 'r' then 'restrict'
                          when 'a' then 'aucune action' else c.confdeltype::text end as a_la_suppression
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
order by 1, 2;
```

Requête 1 — fichiers rangés sous les dossiers du compte (lecture seule ; remplacer `<compte>`, `<fiche>` (`''` sans
fiche) et `<societe>` (`''` hors salarié)). Elle sert aussi après un 207 : `compte`, `fiche` et `societe` de l'alerte
(`''` pour une valeur absente ou `null`).
```sql
with p as (
  select '<compte>'::text as compte, '<fiche>'::text as fiche, '<societe>'::text as societe
), proteges as (
  -- Colonnes des fiches de la société d'un salarié : ce qu'elles désignent reste à la société.
  select concat_ws(' ', s.logo_url, s.profile_photo_url, s.kbis_url, s.insurance_url, s.id_document_url) as valeurs
  from public.profiles_artisan s, p
  where p.societe <> '' and s.user_id::text = p.societe
), index_suivi as (
  select split_part(o.name, '/', 3) as jeton
  from storage.objects o, p
  where o.bucket_id = 'tracking' and o.name like 'proprietaires/' || p.compte || '/%'
)
select o.bucket_id as seau, o.name as chemin, o.created_at
from storage.objects o, p
where (
    (o.bucket_id in ('artisan-documents', 'profile-photos', 'artisan-photos') and (
      split_part(o.name, '/', 1) = p.compte
      or (split_part(o.name, '/', 1) in ('misc', 'profiles', 'kbis', 'insurance', 'logos', 'messages', 'clients', 'en-quotes')
          and split_part(o.name, '/', 2) = p.compte
          and not (o.bucket_id = 'profile-photos' and split_part(o.name, '/', 1) in ('profiles', 'logos')
                   and p.societe <> '' and p.fiche = ''))
      or (split_part(o.name, '/', 1) in ('wallet', 'portfolio') and split_part(o.name, '/', 2) in (p.compte, p.fiche))
    ))
    or (p.fiche <> '' and o.bucket_id = 'artisan-photos' and split_part(o.name, '/', 1) = p.fiche)
    or (p.fiche <> '' and o.bucket_id = 'profile-photos' and split_part(o.name, '/', 1) in ('profiles', 'logos')
        and split_part(o.name, '/', 2) = p.fiche)
    or (o.bucket_id = 'tracking' and (o.name like 'proprietaires/' || p.compte || '/%'
        or o.name in (select jeton || '.json' from index_suivi)))
  )
  and not exists (select 1 from proteges where position(o.name in proteges.valeurs) > 0)
order by o.bucket_id, o.name;
```
(Ajouter `portfolio_photos::text` aux colonnes des fiches de la société si cette colonne existe en production.)

Requête 2 — fichiers que désignent les colonnes du compte (lecture seule, **avant** la suppression de sa fiche et de
son compte) :
```sql
select 'fiche' as source, f.logo_url, f.profile_photo_url, f.kbis_url, f.insurance_url, f.id_document_url
from public.profiles_artisan f where f.user_id = '<compte>'
union all
select 'compte', u.raw_user_meta_data->>'profile_photo_url', null, null, null, null
from auth.users u where u.id = '<compte>';
```
(Ajouter `id_document_verso_url` et `portfolio_photos::text` si ces colonnes existent en production.) Une valeur
désigne un fichier par son adresse publique ou signée (`…/storage/v1/object/{public|sign}/<seau>/<chemin>`) ou par son
chemin nu (pièces : seau `artisan-documents`). Un fichier hors des dossiers de la requête 1 est « à vérifier ».

### Relevé unique après la mise en production de l'effacement des fichiers

Jusqu'à la mise en production de cette version, `/api/save-logo` range chaque photo de profil et chaque logo à la racine
de `profile-photos` (`profiles/{horodatage}_{suffixe}…` ou `logos/…`, cache d'un an) et n'efface jamais l'image
remplacée : chaque remplacement laisse un fichier que plus rien ne désigne, et que la suppression du compte ne retrouvera
jamais (ni par les dossiers du compte, ni par une colonne). Ensuite, toute nouvelle image est rangée sous le dossier de
sa fiche et part avec elle. Une fois la version en production, et avant de donner l'adresse de la page publique à
Google Play : relancer ce relevé (lecture seule) et ajouter ses lignes à la liste des fichiers orphelins que Frédéric
efface à la main (9 relevés le 27/11/2026). Les fichiers de `{profiles|logos}/<fiche>/…` n'y figurent pas : ils partent
avec leur fiche.
```sql
select o.bucket_id as seau, o.name as chemin, o.created_at::date as cree
from storage.objects o
where o.bucket_id = 'profile-photos'
  and split_part(o.name, '/', 1) in ('profiles', 'logos') and split_part(o.name, '/', 3) = ''
  and not exists (select 1 from public.profiles_artisan p where position(o.name in p::text) > 0)
  and not exists (select 1 from auth.users u where position(o.name in coalesce(u.raw_user_meta_data::text, '')) > 0)
  and not exists (select 1 from public.user_storage s where position(o.name in coalesce(s.value::text, '')) > 0)
order by o.created_at;
```

## Configuration recommandée

### Dashboard Sentry → Alerts → Create Alert

```yaml
- name: "Mass cancel detector"
  conditions:
    - "An event count for an issue is more than 5 in 1m"
  filters:
    - "tag breadcrumb.category equals doc-cancel"
  actions:
    - send notification to slack #vitfix-alerts
    - send notification to conformite@vitfix.io
  frequency: 5 minutes  # don't spam

- name: "Hash chain break"
  conditions:
    - "A new issue is created"
  filters:
    - "tag chain_status equals broken"
  actions:
    - send notification to slack #vitfix-alerts
    - send notification to conformite@vitfix.io
  frequency: instant

# (etc. pour 3-7)
```

## Action pour FR-V3 (à compléter post-merge)

- [ ] Créer les 7 alertes ci-dessus dans Sentry dashboard (config UI, pas de code)
- [ ] Vérifier en lecture dans Sentry qu'aucun événement ne vient des routes serveur (étiquette `module` « api/… » posée
  par `lib/logger.ts`) : le SDK serveur ne part pas du Worker (`node:https` d'unenv, alerte 8). Les alertes 1 à 7 en
  dépendent ; décider du correctif (transport par fetch dans `sentry.server.config.ts`, ou date de compatibilité au moins
  égale au 15/08/2025, à éprouver par un build OpenNext) avant de compter sur elles
- [ ] Alerte #8 : le support est prévenu par e-mail (`contact@vitfix.io`, même service d'e-mail que les invitations et
  le KYC) ; traiter chaque signalement sous 30 jours, puis effacer l'e-mail. La règle Sentry (« An event or issue
  activity is captured », filtre `exception.value`) peut être créée, sans que la promesse en dépende
- [ ] Après la mise en production de l'effacement des fichiers, avant de donner la page publique à Google Play : relevé
  unique des images remplacées restées à la racine de `profile-photos` (section « Relevé unique… » ci-dessus)
- [ ] Tester l'alerte #1 en simulant un mass cancel sur un user de test
- [ ] Documenter le destinataire `conformite@vitfix.io` dans le DPIA
- [ ] Programmer un rappel trimestriel pour vérifier que les alertes fonctionnent encore (drift de format Sentry possible sur évolutions)
