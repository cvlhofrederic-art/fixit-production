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
  207), ou une erreur inattendue l'a interrompue après la suppression du compte (réponse 500), ou la suppression du
  compte n'a pas pu être confirmée : sa réponse n'est pas arrivée (coupure réseau, passerelle en échec : 502, 503 ou
  504, exception) et la relecture du compte non plus (réponse 500 `suppression_non_confirmee` : le compte a peut-être
  été supprimé).
- **Signalement au support (le canal dont dépend la promesse des 30 jours)** : un e-mail à `contact@vitfix.io`, envoyé
  par la route AVANT sa réponse (`lib/suppression-compte-signalement.ts`, par Resend), objet « [RGPD] Suppression de
  compte incomplète : à effacer au plus tard le JJ/MM/AAAA » (30 jours après la suppression). Il donne le compte, la
  fiche, la société d'un salarié, les tables et chaque reste de fichiers sous ce qu'il faut en faire ; après une erreur
  inattendue, il dit que ce qui reste n'est pas connu (requête 1 de la section suivante) ; pour une suppression non
  confirmée, il dit de vérifier d'abord si le compte existe encore (Authentication → Users) : s'il existe, rien n'a été
  effacé (sa fiche a seulement été dépubliée) et la demande se reprend comme une suppression faite à la main ; sinon,
  les requêtes 3 et 1 de la section suivante, et les restes de fichiers qu'il liste (fichiers à vérifier, dossiers non
  parcourus, sessions de suivi non vérifiées), que la requête 1 ne retrouve pas une fois le compte supprimé. Pour une
  suppression non confirmée, la route dépublie la fiche (`active` à false) dès la demande, avant l'e-mail, qui le dit
  (« Fiche dépubliée dès la demande ») ; si cette dépublication échoue, l'e-mail le dit (« Fiche encore publique ») et
  donne la requête qui la dépublie : la lancer sans attendre. Une fois la migration
  `20261128b_profiles_artisan_user_id_set_null.sql` appliquée, la base dépublie de toute façon la fiche d'un compte
  supprimé (déclencheur `ab_depublier_fiche_sans_compte`) ; la fiche reste, `user_id` vide, avec ses données, jusqu'à
  la requête 3. Un envoi manqué est journalisé (« Signalement au support non envoyé… », ligne JSON des journaux du
  Worker, avec le compte). **Effacer l'e-mail une fois la suppression terminée** : il porte les identifiants d'un compte
  supprimé (`docs/data-retention-policy.md`).
- **Suppression interrompue** : la fin de la suppression (tables sans lien de cascade, fichiers, e-mail au support)
  tourne dans une promesse confiée à `after()` de `next/server` (OpenNext la passe à `ctx.waitUntil` du Worker) et
  attendue par la réponse : une connexion que l'appli coupe ne l'arrête pas. Son début est journalisé (« Compte
  supprimé : effacement de ses données et de ses fichiers commencé », ligne JSON des journaux du Worker, avec `compte` et
  `fiche`) : cette ligne sans « Account deletion completed » ensuite désigne une suppression arrêtée en cours de route,
  à reprendre par les requêtes 3 et 1 de la section suivante pour ce compte et cette fiche. Une fois la migration
  20261128b appliquée, la suppression du compte laisse la fiche, `user_id` vide, que la base dépublie dans la même
  instruction (déclencheur `ab_depublier_fiche_sans_compte`) ; la route la dépublie encore (`active` à false) en tête de
  cette fin, avant toute autre écriture : une suppression interrompue ne la laisse pas publique.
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
  - `tables` : tables restées en échec, à vider pour ce compte (colonnes de la phase 3 de la route) ; pour une
    suppression non confirmée, toutes celles de la requête 3 (et de la 3 ter), si le compte n'existe plus.
    `profiles_artisan.active` : la
    route n'a pas pu dépublier la fiche (une fois la migration 20261128b appliquée, la base l'a déjà dépubliée ; si elle
    reste, la requête 3 l'efface) ; `credits_log.referral_id` : le lien des crédits d'un filleul vers les parrainages de
    la fiche n'a pas pu être retiré (sa ligne de la requête 3) ; `referral_risk_log.referral_id`, `referrals.filleul_id`
    et `credits_log.description` : le parrainage par lequel la fiche s'est inscrite n'a pas pu être effacé de ce qui la
    concerne, journal anti-fraude, traces de son inscription ou description du crédit du parrain ; la route a alors
    gardé la fiche, dépubliée (l'effacer aurait vidé `filleul_id`, seul lien du parrainage vers elle) : la requête 3,
    avec la fiche de l'e-mail, finit le travail, fiche comprise ; `syndic_coproprios.acces_portail` : un accès d'un
    copropriétaire ou d'un locataire à son espace n'a pas pu être refermé (requête 3 ter) ; rien d'autre à vider, la fiche
    de son lot est au syndic et reste ;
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
    where concat_ws(' ', logo_url, profile_photo_url, kbis_url, insurance_url, id_document_verso_url) like '%<chemin>%'
  union all
  select 'compte', id::text from auth.users where raw_user_meta_data::text like '%<chemin>%'
  union all
  select 'message', id::text from public.booking_messages where attachment_url like '%<chemin>%'
  union all
  select 'sauvegarde', user_id::text from public.user_storage where value::text like '%<chemin>%';
  ```
  (Colonnes de la production, relevé du 28/11/2026. Ajouter `id_document_url` et `portfolio_photos::text` à la
  première requête si ces colonnes existent : des migrations, elles sont absentes de la production, où une colonne
  inconnue fait échouer toute la requête.) Aucune ligne, et aucun segment du chemin n'est l'identifiant d'un autre
  compte ou d'une autre fiche encore présents (sauf un membre de l'équipe de la société supprimée) : effacer le fichier (Supabase > Storage > seau >
  fichier > Delete). Sinon : le garder, il est à quelqu'un d'autre.
- **Source** : `app/api/user/delete-account/route.ts`, `lib/suppression-compte-fichiers.ts`,
  `lib/suppression-compte-signalement.ts`.

### Suppression faite à la main (demande par e-mail, compte refusé en ligne)

La route est seule à relever et effacer les fichiers d'un compte et ses tables sans lien de cascade ; supprimer un compte
depuis le tableau de bord de Supabase (Authentication → Users) laisse tous ses fichiers et ces tables (réservations,
services, disponibilités, absences, abonnement, suivi, équipe…). Sa fiche part avec lui en cascade, ou fait refuser la
suppression, tant que la migration `20261128b_profiles_artisan_user_id_set_null.sql` n'est pas appliquée ; ensuite, elle
reste, `user_id` vide, avec ses données et ce qui la désigne, dépubliée par la base (déclencheur
`ab_depublier_fiche_sans_compte` de la migration : une fiche active sans compte s'afficherait dans la recherche comme une
fiche d'annuaire, avec son téléphone). Quand le support supprime un compte
lui-même — demande reçue par e-mail (page publique, « Ou par e-mail »), compte refusé par la route (409
`documents_a_conserver`, 500 `suppression_impossible`), suppression non confirmée (500 `suppression_non_confirmee`, le
compte existe encore) —, il efface ses données et ses fichiers **dans les 30 jours** qui suivent la demande (promesse de
la page publique), sauf ce que la page dit conservé : devis et factures, leur numérotation et leurs brouillons, le
profil professionnel qu'ils désignent réduit aux mentions de l'émetteur que portent ces documents (cas B), les autres
pièces comptables d'une société (dépenses saisies dans les chantiers, situations de travaux, retenues de garantie) et,
pour une société, les chantiers auxquels ces documents se rattachent, réduits aux colonnes que garde la requête 7
(cas B), 10 ans ; et le journal de sécurité, sans lien avec le compte, 1 an. Un compte syndic ou
super admin (403
`suppression_en_ligne_fermee`, décision C16) est hors de cette procédure : la comptabilité des copropriétés n'y est pas
couverte, Frédéric le traite à part.

**Dossiers du compte** : mêmes règles que `dossiersDuCompte` de `lib/suppression-compte-fichiers.ts`, pour `<compte>`
(`auth.users.id`) et `<fiche>` (`profiles_artisan.id` de sa fiche, s'il en a une) :
- seaux `artisan-documents`, `profile-photos` et `artisan-photos`, dans chacun : `<compte>/…` ; `{racine}/<compte>/…`
  pour les racines `misc`, `profiles`, `kbis`, `insurance`, `logos`, `messages`, `clients` et `en-quotes` ;
  `wallet/<compte>/…`, `wallet/<fiche>/…`, `portfolio/<compte>/…` et `portfolio/<fiche>/…` ;
- avec une fiche : `artisan-photos/<fiche>/…`, `profile-photos/profiles/<fiche>/…` et `profile-photos/logos/<fiche>/…` ;
- suivi GPS (seau `tracking`) : les entrées `proprietaires/<compte>/<jeton>` et chaque session `<jeton>.json` qu'elles
  désignent, effacée seulement si son champ `artisan_user_id` vaut `<compte>` ;
- compte d'une société BTP (pas un salarié) : `documents-salaries/<compte>/…` (documents des salariés, migration
  20261204 : `{société}/{fiche employé}/{document}.{ext}`, ou `{société}/entreprise/…` pour ceux de l'entreprise) et
  `contas-btp/<compte>/…` (justificatifs des contas, migration 20261204c : `{société}/{conta}_{fichier}.{ext}`) ;
- compte d'une société BTP (pas un salarié) : `documents-obra/<compte>/…` (documents d'obra pour l'équipe, migration
  20261218 : `{société}/{obra}_{document}.{ext}`) ;
- jamais `syndic-ged/`, `syndic-interventions/` ni `syndic-logos/` (données des cabinets), ni un autre seau.

Salarié d'une société (`app_metadata.company_id` : le compte du gérant, `<societe>`, différent de `<compte>`) :
- sans fiche à lui, ni `profile-photos/profiles/<compte>/` ni `profile-photos/logos/<compte>/` : ce sont le logo et la
  photo de la société qu'il a changés ;
- jamais un fichier que désigne une fiche de la société ; les photos de chantier qu'il a prises sont sous la fiche de la
  société et restent à elle.
Société (le compte du gérant) : ses dossiers et ceux de sa fiche, jamais ceux de ses salariés, dont les comptes restent.

**Marche à suivre** (les requêtes de lecture se lancent dans l'éditeur SQL de Supabase ; une requête d'écriture, Frédéric
clique lui-même Run)
1. Vérifier que la demande vient de l'adresse e-mail du compte (demande par e-mail), puis relever ses identifiants par la
   requête de départ ci-dessous (lecture seule), avec cette adresse : `<compte>`, `<fiche>` et `<societe>` de toutes les
   autres requêtes. Après un signalement de la route (alerte 8), ils sont dans l'e-mail. À une société BTP qui demande à
   supprimer son compte (rôle `pro_societe`, `societe` vide), répondre de télécharger d'abord, sur vitfix.io (l'appli
   n'a pas les archives ZIP), ce qui partira avec lui : les documents de ses salariés et de l'entreprise (écran
   Équipes ; ceux d'un salarié inactif ne s'ouvrent qu'une fois sa fiche réactivée), ses notes de frais et leurs
   justificatifs (écran Notes de frais, un mois à la fois) et les documents pour l'équipe (écran Chantiers) ; en
   portugais, Equipas, Contas et Obras. Attendre sa réponse, sans dépasser les 30 jours que promet la page : ensuite,
   plus rien ne pourra lui être rendu. Les relevés de l'étape 2 viennent après : d'ici là, son compte reste ouvert et
   peut changer.
2. **Avant toute suppression** (la requête 3, ou la cascade du compte, effacent la fiche et ses colonnes), relever et
   garder le résultat des requêtes 0, 1 et 2 ci-dessous (lecture seule).
3. **Cas A — rien à conserver** (la requête 0 ne compte rien) :
   1. requête 3 (écriture) : les tables sans lien de cascade, celles de la phase 3 de la route, dans son ordre, fiche
      comprise. Elle passe avant « Delete user » : tant que la migration `20261128b_profiles_artisan_user_id_set_null.sql`
      n'est pas appliquée, la fiche part en cascade avec le compte (`profiles_artisan.user_id`, relevé du 28/11/2026,
      sous la requête 4 bis) et ce qui la désigne sans action (réservations, avis, déclarations sociales, filleuls,
      crédit d'un filleul) ferait refuser la suppression du compte ; une fois la migration appliquée, « Delete user »
      laisserait la fiche, `user_id` vide, dépubliée par la base mais avec ses données et ce qui la désigne. La fiche de
      particulier (`profiles_client`, `id` = le compte, aucune clé sur `profiles_client.id`) resterait de même. Pour un
      copropriétaire ou un locataire, puis la requête 3 ter (écriture) ;
   2. supprimer le compte : Supabase → Authentication → Users → le compte → Delete user ; ses données rattachées par
      cascade partent avec lui. Si Supabase refuse (son message ne dit pas pourquoi), une référence le retient : la
      requête 6 (lecture) donne, clé par clé, les lignes qui désignent encore le compte ou la fiche, et celles d'une clé
      en `restrict` ou `aucune action` le retiennent (la requête 4 n'en donne que la liste ; relevé du 28/11/2026 sous la
      requête 4 bis) ; une ligne à conserver (devis,
      facture, numérotation, pièce comptable) mène au cas B ; les autres s'effacent d'abord (requête 3 bis pour celles
      qu'elle couvre), puis on recommence : charges fixes (`charges_fixes.owner_id`), pointages et DC4 d'une société
      (`pointages_btp.owner_id`, `dc4_btp.owner_id`, en `restrict`), offre ou candidature de la Bourse aux Marchés
      (`marches.publisher_user_id`, `marches_candidatures.artisan_user_id`) ; et, tant que la migration
      `20261128c_suppression_compte_avis_rapports_messages.sql` n'est pas appliquée, avis laissé par le compte sur un
      professionnel (`booking_reviews.client_id`), rapports (`rapports_btp.owner_id`, et `rapports_btp.chantier_id` vers
      ses chantiers, que `chantiers_btp.owner_id` efface en cascade avec le compte), message envoyé par le compte
      (`conversation_messages.sender_id`), même dans ses propres conversations : PostgreSQL vérifie cette clé sans action
      avant que la cascade des conversations n'efface leurs messages ; dans la conversation d'une autre partie (celle
      d'une société, pour un salarié), cette partie perd le message. Une fois la migration appliquée, ils ne retiennent
      plus le compte : avis et rapports partent avec lui, ses messages dans la conversation d'une autre partie y restent
      sans expéditeur ;
   3. étape 5 ci-dessous.
4. **Cas B — documents à conserver** (la requête 0 compte au moins une ligne ; refus 409, ou 500 de la base ; y
   compris quand elle ne compte que la numérotation, `doc_sequences`, ou que des brouillons, `fixit_drafts_*` : deux cas
   à trancher avec le comptable, liste d'actions en fin de document) :
   **proposition à valider par Frédéric, avec son comptable, avant le premier usage**. Ni le compte ni sa fiche ne sont
   supprimés : les documents conservés les désignent. Les devis et les factures désignent la fiche (`devis.artisan_id`
   et `factures.artisan_id`, en `restrict`) et le compte (`devis.artisan_user_id` et `factures.artisan_user_id`, sans
   action) ; la numérotation et les pièces comptables d'une société désignent le compte (`doc_sequences`,
   `situations_btp`, `retenues_btp`, `depenses_btp`, en `restrict`) ; supprimer le compte effacerait en outre par
   cascade `factures_recues` et `user_storage`, où vivent les devis et les factures d'un artisan.
   Tables conservées, jamais touchées dans ce cas : `devis`, `factures`, `factures_recues`, `pt_fiscal_documents`,
   `pt_fiscal_series`, `doc_sequences`, `situations_btp`, `retenues_btp`, `depenses_btp`.
   Lignes qu'une table conservée désigne, jamais effacées dans ce cas : la fiche (`profiles_artisan`), le compte
   (`auth.users`), les séries (`pt_fiscal_series`, que `pt_fiscal_documents.series_id` désigne sans clé en production :
   aucune clé ne les protège, mais elles portent la numérotation des documents conservés) et les chantiers qu'un document
   conservé désigne (`chantiers_btp`, par `chantier_id` de `devis`, `factures`, `situations_btp` et `retenues_btp`, sans
   action, et de `depenses_btp`, en `set null` : effacer le chantier le retirerait d'une dépense conservée ; relevé du
   28/11/2026, sous la requête 4 bis).
   1. requête 3 (écriture), sans ses lignes marquées « sauf cas B » (`pt_fiscal_series`, `profiles_artisan`) ;
   2. requête 5 (écriture) : ce que la cascade du compte et de la fiche aurait effacé (clés du relevé du 28/11/2026),
      hors des tables conservées et des lignes qu'elles désignent ; dans `user_storage`, elle garde seulement les clés
      `fixit_documents_*` et `fixit_drafts_*` ; `dc4_btp`, `pointages_btp`, `charges_fixes` (requête 3) et les
      candidatures de la Bourse aux Marchés s'effacent, une offre publiée après avoir vu ce qui en dépend (Table Editor
      de Supabase). Les documents des salariés et de l'entreprise (`documents_salaries_btp`), les notes de frais et
      leurs justificatifs (`contas_btp`, et `contas_btp_fichiers` en cascade) et les documents pour l'équipe
      (`documents_obra_btp`) s'effacent aussi, comme en ligne : Vitfix les traite pour la société, qui les télécharge
      avant (étape 1 ; décision de Frédéric du 19/12/2026, que dit la page publique) ; la requête 5 efface les
      documents des salariés avant les fiches des employés (`membres_btp`, que donne l'inventaire), que
      `documents_salaries_btp.membre_id` désigne sans action.
      Puis la requête 6 (lecture) : pour toute autre ligne qu'elle compte hors des tables conservées et
      des lignes qu'elles désignent, faire à la main ce que la suppression aurait fait : effacer les lignes (cascade,
      `restrict`, aucune action) ou vider la colonne (`set null`) ;
   3. requête 7 (écriture) : garder la fiche, dépubliée (`active` à false) et vidée de ce que les documents conservés
      n'exigent pas : en garder l'identité de l'émetteur, que ces documents portent (raison sociale `company_name`, forme
      juridique `legal_form`, adresse `company_address`, `company_city` et `company_postal_code`, identifiants légaux
      `siret`, `siren`, `rcs_number`, `tva_intra`, `nif_encrypted`, `siret_encrypted` avec `pii_encryption_version`,
      capital `share_capital`), vider le reste (présentation, coordonnées, photos et logo, pièces, zones, réglages,
      parrainage, contrôles : chaque autre colonne de la fiche reprend sa valeur par défaut) ; les mentions d'assurance
      (`insurance_name`, `insurance_number`, `insurance_coverage`) et du médiateur (`mediator_name`, `mediator_url`), que
      la requête 7 ne touche pas, sont à trancher avec le comptable : d'ici là, elles restent. La page publique annonce
      ce qui reste, mentions d'assurance et du médiateur comprises (« Profil professionnel d'un compte dont les devis,
      les factures ou leur numérotation sont conservés » : 10 ans, comme eux). La même requête vide les chantiers
      gardés de leur client, de leur adresse (ville et code postal compris), de leur description et de leurs sous-tâches,
      de leur équipe (avec la liste des employés affectés, `membres_ids`, l'équipe jour par jour, `equipe_par_jour`, et les
      jours de travail de chacun, `jours_travail`),
      de leur position et de leur alerte météo, que la page ne dit pas conservés ; elle annonce les chantiers gardés avec
      les colonnes qu'ils gardent (« Pour une société, les chantiers auxquels se rattachent ces devis, factures et autres
      pièces comptables » : 10 ans, comme ces documents) ;
   4. fermer le compte sans le supprimer (forme à décider par Frédéric : adresse e-mail remplacée, nom et métadonnées
      vidés, mot de passe et sessions retirés, identités de connexion effacées, connexion bloquée), pour que la page
      reste vraie (« Votre compte : adresse e-mail, mot de passe et nom » effacés). Une identité de connexion par Google
      garde, dans `identity_data`, ce que le fournisseur a transmis (nom, adresse e-mail) :
      `delete from auth.identities where user_id = '<compte>';` (écriture ; contrôle :
      `select count(*) from auth.identities where user_id = '<compte>';` rend 0) ;
   5. étape 5 ci-dessous.
5. Effacer par l'interface Storage de Supabase (Storage → seau → dossier → cocher → Delete ; une suppression SQL
   directe dans `storage.objects` est refusée par Supabase) : les fichiers de la requête 1, sessions de suivi comprises
   après le contrôle de leur champ `artisan_user_id` ; puis, parmi les fichiers que désigne la requête 2 hors de ces
   dossiers, ceux qui passent la vérification de l'alerte 8 (« Vérification d'un fichier à vérifier »).
6. Contrôle : relancer les requêtes 1 et 0 ; il ne reste que ce qui a été gardé à dessein (session d'un autre compte,
   fichier protégé, documents conservés).

Requête de départ — identifiants du compte (lecture seule ; `<adresse>` : l'adresse e-mail du compte, celle d'où vient la
demande). `fiche` vide : `''` dans les requêtes suivantes ; `societe` n'est rempli que pour un salarié d'une société (rôle
`pro_societe` et `company_id` différent du compte, la règle de la route), sinon `''`. Un rôle syndic (`syndic…`) ou
`super_admin` est hors de cette procédure (décision C16). Aucune ligne : aucun compte à cette adresse.
```sql
select u.id as compte, coalesce(f.id::text, '') as fiche, coalesce(u.raw_app_meta_data->>'role', '') as role,
       case when u.raw_app_meta_data->>'role' = 'pro_societe'
             and coalesce(u.raw_app_meta_data->>'company_id', '') not in ('', u.id::text)
            then u.raw_app_meta_data->>'company_id' else '' end as societe
from auth.users u
left join public.profiles_artisan f on f.user_id = u.id
where lower(u.email) = lower('<adresse>');
```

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
son ordre ; sans fiche, retirer le bloc « fiche » ; cas B : retirer les lignes marquées « sauf cas B ») :
```sql
delete from public.booking_messages where sender_id = '<compte>';
delete from public.bookings where client_id = '<compte>';
-- fiche
delete from public.pt_fiscal_series where artisan_id = '<fiche>'; -- sauf cas B
delete from public.artisan_photos where artisan_id = '<fiche>';
delete from public.availability where artisan_id = '<fiche>';
delete from public.artisan_absences where artisan_id = '<fiche>';
delete from public.booking_reviews where artisan_id = '<fiche>';
delete from public.reviews where artisan_id = '<fiche>';
delete from public.bookings where artisan_id = '<fiche>';
delete from public.services where artisan_id = '<fiche>';
delete from public.declarations_sociales where artisan_id = '<fiche>';
delete from public.referral_risk_log where artisan_id = '<fiche>';
delete from public.referral_risk_log where referral_id in (select id from public.referrals where filleul_id = '<fiche>');
update public.referrals set ip_clic = null, ip_inscription = null, date_clic = null, date_inscription = null, stripe_customer_id_filleul = null, stripe_payment_method_filleul = null where filleul_id = '<fiche>';
update public.credits_log set description = 'Parrainage validé' where referral_id in (select id from public.referrals where filleul_id = '<fiche>');
update public.credits_log set referral_id = null where referral_id in (select id from public.referrals where parrain_id = '<fiche>');
update public.profiles_artisan set referral_parrain_id = null where referral_parrain_id = '<fiche>';
delete from public.profiles_artisan where id = '<fiche>'; -- sauf cas B
-- compte
delete from public.reviews where client_id = '<compte>';
delete from public.profiles_client where id = '<compte>';
delete from public.profiles_client where user_id = '<compte>';
delete from public.client_favorites where client_id = '<compte>';
delete from public.subscriptions where user_id = '<compte>';
delete from public.artisan_notifications where artisan_id = '<compte>';
delete from public.pt_fiscal_series where artisan_id = '<compte>'; -- sauf cas B
delete from public.tracking_sessions where artisan_id = '<compte>';
delete from public.pro_team_members where company_id = '<compte>';
delete from public.pro_team_audit_log where company_id = '<compte>';
delete from public.charges_fixes where owner_id = '<compte>';
```
(Une table absente de la production : retirer sa ligne. Les tables syndic que la route vide ne concernent que les comptes
syndic, hors de cette procédure ; l'accès d'un copropriétaire ou d'un locataire : requête 3 ter.
La ligne `update` de `profiles_artisan` retire le lien des filleuls de la fiche vers
elle : ils gardent leur compte et leur fiche. Celle de `credits_log` retire le lien des crédits qu'un filleul a reçus d'un
parrainage de la fiche (`credits_log.referral_id`, sans action) : la fiche efface ses parrainages en cascade
(`referrals.parrain_id`), et ces crédits, qui restent au filleul, l'en empêcheraient. Les trois lignes d'avant, celles
du parrainage par lequel la fiche s'est inscrite (`referrals.filleul_id`, en `set null` : effacer la fiche l'en
détacherait sans rien effacer), effacent son journal anti-fraude (`referral_risk_log`, écrit aussi au nom du parrain :
adresse IP, navigateur, page d'origine), vident ce que le parrainage a noté de son inscription (adresses IP et dates du
clic et de l'inscription, identifiants de paiement) et retirent la fiche de la description du crédit du parrain ; le
parrainage reste au parrain, sans rien qui la désigne (décision de Frédéric du 28/11/2026). Elles valent aussi au cas
B. En production, la fiche d'un
particulier a pour `id` le compte et un `user_id` vide : relevé du 28/11/2026. Les disponibilités désignent la fiche,
les notifications le compte : relevé du 28/11/2026. Les favoris d'un particulier (`client_favorites`) désignent son
compte (`/api/favorites`), sans clé vers la fiche mise en favori ; en production, `client_id` est en cascade vers le
compte (lecture du 28/11/2026) : ils partent avec lui, et leur ligne sert au cas B, où le compte reste. Les séries
fiscales portugaises désignent le compte
(`/api/portugal-fiscal/series` les crée ainsi) ou, sous une forme plus ancienne, la fiche : les deux lignes, gardées au
cas B. Le journal de l'équipe d'une société (`pro_team_audit_log`, aucune clé, en production comme dans la migration
048 : lecture du 28/11/2026) garde l'adresse e-mail et le rôle de chaque invité ; celui d'une société où
un salarié a agi reste à elle.)

Requête 3 bis — lignes qui retiennent le compte (ÉCRITURE : Frédéric clique Run ; cas A seulement, quand la suppression
du compte est refusée et que la requête 4 désigne ces tables ; les mêmes effacements qu'annonce la page publique ; les
quatre premières lignes seulement tant que la migration 20261128c n'est pas appliquée : ensuite, la suppression du
compte efface avis et rapports, et garde ses messages dans la conversation d'une autre partie, sans expéditeur) :
```sql
delete from public.booking_reviews where client_id = '<compte>'; -- avant la migration 20261128c
delete from public.rapports_btp where owner_id = '<compte>'; -- avant la migration 20261128c
delete from public.rapports_btp where chantier_id in (select id from public.chantiers_btp where owner_id = '<compte>'); -- avant la migration 20261128c
delete from public.conversation_messages where sender_id = '<compte>'; -- avant la migration 20261128c
delete from public.charges_fixes where owner_id = '<compte>';
delete from public.pointages_btp where owner_id = '<compte>';
delete from public.dc4_btp where owner_id = '<compte>';
```
(Offre ou candidature de la Bourse aux Marchés : à effacer après avoir vu ce qui en dépend, Table Editor de Supabase.)

Requête 3 ter — accès d'un copropriétaire ou d'un locataire (ÉCRITURE : Frédéric clique Run ; après la requête 3, si le rôle
rendu par la requête de départ est `coproprio` ou `locataire`). La fiche de son lot est au syndic et reste ; tout accès de son
adresse est refermé, comme le fait la route (`fermerAccesDuCompteSupprime` de `lib/coproprietaire/acces.ts`) : sinon,
l'écran du syndic annonce « Accès activé » pour un compte disparu et ne propose plus de l'inviter.
```sql
update public.syndic_coproprios set acces_portail = false where lower(trim(email_proprietaire)) = lower('<adresse>');
update public.syndic_coproprios set acces_portail_locataire = false where lower(trim(email_locataire)) = lower('<adresse>');
```
Après un e-mail de la route, l'adresse du compte n'est plus connue. Sa fiche est parmi celles dont un accès est ouvert sans
aucun compte à leur adresse (lecture seule). Les fiches que l'écran du syndic a créées avant le 26/12/2026 y figurent aussi,
marquées « actif » sans que personne soit entré : s'il y en a plusieurs, ne refermer que celle que le syndic confirme.
```sql
select f.id, f.cabinet_id, f.immeuble, f.numero_porte, 'acces_portail' as acces from public.syndic_coproprios f
  where f.acces_portail and not exists (select 1 from auth.users u where lower(u.email) = lower(trim(f.email_proprietaire)))
union all
select f.id, f.cabinet_id, f.immeuble, f.numero_porte, 'acces_portail_locataire' from public.syndic_coproprios f
  where f.acces_portail_locataire and not exists (select 1 from auth.users u where lower(u.email) = lower(trim(f.email_locataire)));
```
Puis l'accès de cette fiche (ÉCRITURE) ; ici celui du locataire, `acces_portail` pour le propriétaire :
```sql
update public.syndic_coproprios set acces_portail_locataire = false where id = '<id>';
```

Requête 5 — cas B, ce que la cascade du compte et de la fiche aurait effacé (ÉCRITURE : Frédéric clique Run ; après la
requête 3 sans ses lignes « sauf cas B » ; clés du relevé du 28/11/2026, hors des tables conservées et des lignes
qu'elles désignent ; une table ou une colonne absente de la production : retirer sa ligne) :
```sql
-- fiche
delete from public.photos where artisan_id = '<fiche>';
delete from public.credits_log where artisan_id = '<fiche>';
delete from public.marches_candidatures where artisan_id = '<fiche>';
delete from public.referrals where parrain_id = '<fiche>';
update public.referrals set filleul_id = null where filleul_id = '<fiche>';
-- compte
delete from public.marches_candidatures where artisan_user_id = '<compte>';
delete from public.booking_reviews where client_id = '<compte>';
delete from public.rapports_btp where owner_id = '<compte>';
delete from public.rapports_btp where chantier_id in (select id from public.chantiers_btp where owner_id = '<compte>');
delete from public.conversations where artisan_id = '<compte>' or contact_id = '<compte>';
update public.conversation_messages set sender_id = null where sender_id = '<compte>';
delete from public.pointages_btp where owner_id = '<compte>';
delete from public.dc4_btp where owner_id = '<compte>';
-- documents des salariés et de l'entreprise (migration 20261204) et notes de frais (migration 20261204c ; leurs
-- justificatifs, contas_btp_fichiers, partent en cascade) : effacés avec la société, comme en ligne (décision du
-- 19/12/2026), les documents avant les fiches des employés (membres_btp), que membre_id désigne sans action ; leurs
-- fichiers (seaux documents-salaries et contas-btp, dossier <compte>/) : relevés par la requête 1, effacés à l'étape 5
delete from public.documents_salaries_btp where owner_id = '<compte>';
delete from public.contas_btp where owner_id = '<compte>';
-- documents d'obra pour l'équipe (migration 20261218) : ils retiennent leur obra ; leurs fichiers (seau
-- documents-obra, dossier <compte>/) sont relevés par la requête 1 et effacés à l'étape 5
delete from public.documents_obra_btp where owner_id = '<compte>';
delete from public.chantiers_btp where owner_id = '<compte>'
  and not exists (select 1 from public.devis d where d.chantier_id = chantiers_btp.id)
  and not exists (select 1 from public.factures f where f.chantier_id = chantiers_btp.id)
  and not exists (select 1 from public.situations_btp s where s.chantier_id = chantiers_btp.id)
  and not exists (select 1 from public.retenues_btp r where r.chantier_id = chantiers_btp.id)
  and not exists (select 1 from public.depenses_btp e where e.chantier_id = chantiers_btp.id);
delete from public.user_storage where user_id = '<compte>'
  and key not like 'fixit\_documents\_%' and key not like 'fixit\_drafts\_%';
update public.analytics_events set user_id = null where user_id = '<compte>';
update public.audit_logs set user_id = null where user_id = '<compte>';
update public.data_requests set user_id = null where user_id = '<compte>';
```
(Les journaux du parrainage partent avec les parrainages que la fiche a faits (`referral_risk_log.referral_id`, en
cascade), et la requête 3 a effacé ceux qui la désignent (`referral_risk_log.artisan_id`). Les crédits d'un filleul
(`credits_log.referral_id`, sans action) ne retiennent plus ces parrainages : la requête 3, lancée avant, a retiré leur
lien. Le parrainage par lequel la fiche s'est inscrite reste à son parrain, sans elle (`filleul_id` vidé) ni rien qui la
désigne : la requête 3 a effacé son journal anti-fraude et vidé ce qu'il avait noté de son inscription. Ses conversations
partent avec leurs messages ; un message qu'il a envoyé dans la conversation d'une autre partie y reste, sans expéditeur,
comme après une suppression (la ligne `update` de `conversation_messages` exige la migration 20261128c, qui rend
`sender_id` nullable ; avant elle, un `delete` de ces messages). Le journal de sécurité reste, sans lien avec le compte,
comme après une suppression.)

Requête 6 — inventaire des lignes qui désignent le compte ou la fiche (lecture seule ; chaque clé étrangère vers
`auth.users` ou `public.profiles_artisan` hors du schéma auth, avec son action et son nombre de lignes, les clés qui ont
des lignes en tête). Cas A, quand « Delete user » est refusé : les clés en `restrict` ou `aucune action` qui ont des
lignes nomment ce qui retient le compte (celles qui visent ses chantiers, comme `rapports_btp.chantier_id`, n'y figurent
pas : l'étape 2 du cas A les nomme). Cas B : après les requêtes 3, 5 et 7, il ne doit plus rester de ligne que dans
les tables conservées, pour la fiche gardée (`profiles_artisan.user_id`), pour les chantiers gardés et pour ce qui reste
à effacer à la main (une offre publiée sur la Bourse aux Marchés, par exemple). Elle donne aussi l'action de
`profiles_artisan.user_id` : en cascade au relevé du 28/11/2026, en `set null` une fois la migration 20261128b appliquée.
```sql
with p as (select '<compte>'::uuid as compte, nullif('<fiche>', '')::uuid as fiche)
select c.conrelid::regclass::text as table_, a.attname as colonne,
       case c.confdeltype when 'c' then 'cascade' when 'n' then 'set null' when 'r' then 'restrict'
                          when 'a' then 'aucune action' else c.confdeltype::text end as a_la_suppression,
       substring(query_to_xml(format('select count(*) as n from %s where %I = %L', c.conrelid::regclass, a.attname,
         case when c.confrelid = 'auth.users'::regclass then p.compte else p.fiche end), false, true, '')::text
         from '<n>([0-9]+)</n>')::int as lignes
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
cross join p
where c.contype = 'f' and c.confrelid in ('auth.users'::regclass, 'public.profiles_artisan'::regclass)
  and c.connamespace <> 'auth'::regnamespace
order by 4 desc, 1, 2;
```

Requête 7 — cas B, fiche gardée et chantiers gardés (ÉCRITURE : Frédéric clique Run ; après les requêtes 3 et 5 ; la
fiche garde l'identité de l'émetteur et, à trancher avec le comptable, les mentions d'assurance et du médiateur, que la
requête ne touche pas ; chaque autre colonne de la fiche en production, relevé du 31/10/2026 confirmé le 28/11/2026,
reprend sa valeur par défaut, comme les colonnes des chantiers gardés qui ne servent pas aux documents conservés ; une
colonne obligatoire sans valeur par défaut que la base refuse : lui donner une valeur vide de son type) :
```sql
update public.profiles_artisan set active = false,
  acre_actif = default, acre_date_fin = default, ape_code = default, auto_accept = default,
  auto_block_duration_minutes = default, auto_reply_message = default, bio = default, categories = default,
  certidao_extracted = default, conditions_intervention = default, credit_mois_gratuits = default,
  decennale_valid = default, declaration_configuree = default, email = default, hourly_rate = default, id_document_verso_url = default,
  insurance_expiry = default, insurance_scan_data = default, insurance_type = default, insurance_url = default,
  insurance_verified = default, intervention_zones = default, kbis_extracted = default,
  kbis_extracted_encrypted = default, kbis_url = default, kyc_checks = default, kyc_market = default,
  kyc_rejection_reason = default, kyc_reviewed_at = default, kyc_reviewed_by = default, kyc_score = default,
  kyc_status = default, kyc_verified_at = default, last_seen_at = default, latitude = default, logo_url = default,
  longitude = default, marches_categories = default, marches_description = default, marches_opt_in = default,
  marches_tarif_horaire = default, marches_tarif_journalier = default, marches_work_mode = default,
  naf_code = default, naf_label = default, paiement_mention_devis = default, paiement_mention_facture = default,
  paiement_modes = default, periodicite_declaration = default, phone = default, profile_photo_url = default,
  qualibat_valid = default, rating_avg = default, rating_count = default, rc_pro_valid = default,
  referral_code = default, referral_flagged = default, referral_parrain_id = default, rge_valid = default,
  slug = default, subscription_tier = default, total_parrainages_reussis = default, tva_auto_activate = default,
  tva_notified_level = default, type_activite = default, verified = default, zone_radius_km = default
where id = '<fiche>';
update public.chantiers_btp set client = default, adresse = default, ville = default, code_postal = default,
  description = default, sous_taches = default, equipe = default, membres_ids = default, equipe_par_jour = default,
  jours_travail = default, latitude = default, longitude = default, alerte_meteo = default
where owner_id = '<compte>';
```
(Colonnes gardées : `company_name`, `legal_form`, `company_address`, `company_city`, `company_postal_code`, `siret`,
`siren`, `rcs_number`, `tva_intra`, `nif_encrypted`, `siret_encrypted`, `pii_encryption_version`, `share_capital` ;
techniques : `id`, `user_id`, `created_at`, `updated_at`, `language` (langue des documents conservés). Une colonne
ajoutée à la fiche depuis le relevé du 31/10/2026 : la ranger parmi les gardées ou les vidées avant de lancer la
requête ; `conditions_intervention` (délai de visite, visite payante, début des travaux et rapport pour l'assurance
affichés au public, migration 20261128q appliquée le 29/11/2026) est vidée : aucun document conservé n'en dépend. Chantiers gardés, colonnes de la production au relevé du 28/11/2026 : vidées, le client, l'adresse (`ville` et
`code_postal` en font partie), la description, les sous-tâches (`sous_taches` : le détail du travail, comme la
description), l'équipe et les employés affectés (`membres_ids` : identifiants de l'équipe de la société, dont aucun
document conservé ne dépend ; `equipe_par_jour`, l'équipe jour par jour, migration 20261128f ; `jours_travail`, la semaine
de travail de l'obra et les jours où chaque employé ne vient pas, migration 20261130 du 29/11/2026, à lancer avant la
fusion de la PR qui l'apporte), la position, et l'alerte
météo (`alerte_meteo`, migration 20261126b : un réglage dont aucun document ne dépend, remis à faux pour que la tâche
de l'alerte ne lise plus ce chantier ; colonnes relues le 28/11/2026 après la fusion de #870) ; gardées, celles que les
documents conservés et la comptabilité lisent :
`titre`, `date_debut`, `date_fin`, `budget`, `statut`, `marge_prevue_pct`, `tva_taux`, `montant_facture`,
`acompte_recu`, `penalite_retard_jour`, et `geo_rayon_m` (rayon du pointage, sans la position il ne désigne plus rien) ;
techniques : `id`, `owner_id`, `created_at`, `updated_at`.)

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

Requête 4 bis — tables qui désignent une fiche (lecture seule ; la requête 4 sur `public.profiles_artisan` ; la même,
sur une autre table, donne les clés qui la désignent : celles des chantiers et des séries du cas B, relevées le
28/11/2026, figurent au relevé ci-dessous) :
```sql
select c.conrelid::regclass as table_, a.attname as colonne,
       case c.confdeltype when 'c' then 'cascade' when 'n' then 'set null' when 'r' then 'restrict'
                          when 'a' then 'aucune action' else c.confdeltype::text end as a_la_suppression
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
where c.contype = 'f' and c.confrelid = 'public.profiles_artisan'::regclass
order by 1, 2;
```

Relevé de la production du 28/11/2026 (requêtes 4 et 4 bis, et la même sur les tables désignées, lecture seule ; copie,
que les tests confrontent à la route, à la page, à la migration 20261128b et à cette procédure :
`tests/helpers/cles-suppression-compte.ts`). Clés qui retiennent la ligne qu'elles désignent (aucune action ou
`restrict` : la base refuse de l'effacer tant qu'une ligne la désigne), et celles qui l'emportent :
- vers la fiche (`public.profiles_artisan`, 14 clés) : aucune action, `bookings.artisan_id`,
  `declarations_sociales.artisan_id`, `profiles_artisan.referral_parrain_id`, `referral_risk_log.artisan_id` et
  `reviews.artisan_id` (la route et la requête 3 les effacent, ou les détachent, avant la fiche) ; `restrict`,
  `devis.artisan_id` et `factures.artisan_id` (cas B) ; en cascade, `availability`, `credits_log`,
  `marches_candidatures`, `photos`, `referrals` (par `parrain_id`) et `services` ; `referrals.filleul_id` en `set null` ;
- vers ce que la fiche efface en cascade : `bookings.service_id` (aucune action) retient ses services ;
  `credits_log.referral_id` (aucune action) retient ses parrainages, par le crédit qu'un filleul en a reçu (la route et
  la requête 3 retirent ce lien avant la fiche) ;
- vers le compte (`auth.users`, hors du schéma auth) : aucune action, `booking_reviews.client_id`,
  `charges_fixes.owner_id`, `conversation_messages.sender_id`, `devis.artisan_user_id`, `factures.artisan_user_id`,
  `marches.publisher_user_id`, `marches_candidatures.artisan_user_id`, `rapports_btp.owner_id`, `ref_taux.updated_by`,
  `ref_taux_audit.modifie_par`, `syndic_documents.uploaded_by`, `syndic_emails_analysed.response_approved_by`,
  `syndic_pdf_generated.generated_by` et `syndic_pdf_templates.created_by` ; `restrict`, `dc4_btp.owner_id`,
  `depenses_btp.owner_id`, `doc_sequences.artisan_user_id`, `pointages_btp.owner_id`, `retenues_btp.owner_id` et
  `situations_btp.owner_id` ; la migration `20261128c_suppression_compte_avis_rapports_messages.sql` passe
  `booking_reviews.client_id` et `rapports_btp.owner_id` en cascade, et `conversation_messages.sender_id` en `set null`
  (colonne rendue nullable) ;
- vers ce que le compte efface en cascade : `dc4_btp.chantier_id`, `devis.chantier_id`, `factures.chantier_id`,
  `rapports_btp.chantier_id`, `retenues_btp.chantier_id` et `situations_btp.chantier_id` (aucune action) retiennent les
  chantiers, que `chantiers_btp.owner_id` efface en cascade avec le compte (`depenses_btp.chantier_id`,
  `equipes_btp.chantier_id` et `pointages_btp.chantier_id` en `set null`) ; `bookings.client_id` et `reviews.client_id`
  (aucune action) retiennent la fiche de particulier, que `profiles_client.user_id` (en cascade) n'emporte que si
  `user_id` est rempli : en production, les 5 fiches ont `user_id` vide, et `/api/bookings` les crée par leur seul `id` ;
  `syndic_missions.signalement_id` (aucune action) retient les signalements d'un cabinet de syndic
  (`syndic_signalements.cabinet_id`, en cascade), comptes syndic seulement ;
- un message envoyé par le compte retient le compte même dans ses propres conversations : PostgreSQL vérifie
  `conversation_messages.sender_id` (aucune action) avant que la cascade `conversations` → `conversation_messages`
  n'efface ses messages (essai du 28/11/2026 sur un vrai PostgreSQL : refus quel que soit l'ordre des clés ; avec
  `ON DELETE SET NULL` ou `CASCADE` sur cette colonne, la suppression passe), jusqu'à la migration 20261128c ; une fois
  `rapports_btp.owner_id` en cascade, `rapports_btp.chantier_id` ne retient plus le compte : la base vérifie les clés
  qui désignent ses chantiers après ses cascades, dont celle de ses rapports, et un rapport ne désigne qu'un chantier du
  même compte (déclencheur `btp_rattachements_meme_compte`) ; même essai, quel que soit l'ordre des clés ;
- de la fiche et de la fiche de particulier vers le compte : `profiles_artisan.user_id`, la seule clé de la fiche vers
  le compte, en cascade (colonne nullable) jusqu'à la migration `20261128b_profiles_artisan_user_id_set_null.sql`, qui la
  passe en `set null` ; `profiles_client.user_id`, la seule de la fiche de particulier, en cascade : aucune clé sur
  `profiles_client.id`. Aucune clé ne désigne `pt_fiscal_series` (`pt_fiscal_documents.series_id` n'en a pas).

Fermeture des cascades depuis le compte (même relevé) : la suppression d'un compte efface en cascade 115 tables, et 104
une fois la migration 20261128b appliquée (les 11 autres sont la fiche et ce qu'elle emporte, dont ses disponibilités,
ses crédits, ses candidatures, ses photos, ses parrainages et leur journal, ses services et leurs étapes : la phase 3 de
la route, ou la requête 3, les efface alors), 106 après la migration 20261128c (avis laissés et rapports en plus). La
base refuse la suppression du compte tant qu'une clé sans action ou en `restrict` désigne l'une de ces tables :
- toujours, même après la migration 20261128b : les 20 clés vers le compte, les 6 des chantiers, les 2 de la fiche de
  particulier et celle des signalements de syndic, ci-dessus (29 clés) ; après la migration 20261128c, 25 : plus
  `booking_reviews.client_id`, `conversation_messages.sender_id`, `rapports_btp.owner_id` ni `rapports_btp.chantier_id`.
  La page publique nomme chaque refus d'un compte ouvert à la suppression en ligne qui reste après les deux migrations ;
- seulement avant la migration, à cause de la cascade de la fiche : les 7 clés vers la fiche, `credits_log.referral_id`
  et `bookings.service_id`. Aujourd'hui, elles font refuser, en ligne (500 `suppression_impossible`, rien n'est effacé)
  comme par « Delete user », la suppression de tout professionnel qui a reçu une réservation (28 en production), un
  avis, une déclaration sociale ou un filleul : la phase 3 de la route, qui efface ces lignes avant la fiche, n'est
  jamais atteinte pour lui. D'où, au cas A, la requête 3 avant « Delete user », et la migration 20261128b, à appliquer
  une fois terminé et vérifié le déploiement de la route qui efface la fiche, jamais avant (liste d'actions, en fin de
  document).
Les autres clés relevées (en cascade ou en `set null`, dont 82 en cascade vers le compte, 7 nommées ici) ne retiennent
rien par elles-mêmes.

Requête 1 — fichiers rangés sous les dossiers du compte (lecture seule ; remplacer `<compte>`, `<fiche>` (`''` sans
fiche) et `<societe>` (`''` hors salarié)). Elle sert aussi après un 207 : `compte`, `fiche` et `societe` de l'alerte
(`''` pour une valeur absente ou `null`).
```sql
with p as (
  select '<compte>'::text as compte, '<fiche>'::text as fiche, '<societe>'::text as societe
), proteges as (
  -- Colonnes des fiches de la société d'un salarié : ce qu'elles désignent reste à la société.
  select concat_ws(' ', s.logo_url, s.profile_photo_url, s.kbis_url, s.insurance_url, s.id_document_verso_url) as valeurs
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
    -- documents des salariés (migration 20261204) et justificatifs des contas (migration 20261204c) : ceux de la
    -- société, jamais avec le compte d'un salarié
    or (o.bucket_id in ('documents-salaries', 'contas-btp') and p.societe = '' and split_part(o.name, '/', 1) = p.compte)
    -- documents d'obra pour l'équipe (migration 20261218) : ceux de la société, jamais avec le compte d'un salarié
    or (o.bucket_id = 'documents-obra' and p.societe = '' and split_part(o.name, '/', 1) = p.compte)
  )
  and not exists (select 1 from proteges where position(o.name in proteges.valeurs) > 0)
order by o.bucket_id, o.name;
```
(Colonnes de la production, relevé du 28/11/2026. Ajouter `id_document_url` et `portfolio_photos::text` aux colonnes
des fiches de la société si ces colonnes existent : des migrations, elles sont absentes de la production, où une colonne
inconnue fait échouer toute la requête.)

Requête 2 — fichiers que désignent les colonnes du compte (lecture seule, **avant** la suppression de sa fiche et de
son compte) :
```sql
select 'fiche' as source, f.logo_url, f.profile_photo_url, f.kbis_url, f.insurance_url, f.id_document_verso_url
from public.profiles_artisan f where f.user_id = '<compte>'
union all
select 'compte', u.raw_user_meta_data->>'profile_photo_url', null, null, null, null
from auth.users u where u.id = '<compte>';
```
(Colonnes de la production, relevé du 28/11/2026. Ajouter `id_document_url` et `portfolio_photos::text` si ces
colonnes existent : des migrations, elles sont absentes de la production, où une colonne inconnue fait échouer toute la
requête.) Une valeur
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
Seconde requête du même relevé (lecture seule) : les fichiers rangés sous le dossier d'un compte ou d'une fiche qui
n'existe plus. Jusqu'à la mise en production de cette version, la route ne supprime aucun fichier : un compte supprimé en
ligne (société BTP et salarié depuis le 15/11/2026) laisse ses fichiers sous `{compte}/…`, `{racine}/{compte}/…`,
`wallet/{fiche}/…`, `portfolio/{fiche}/…`, `artisan-photos/{fiche}/…`, `{profiles|logos}/{fiche}/…`, et son index de
suivi `tracking/proprietaires/{compte}/…`, que plus rien ne retrouverait ensuite. Sont relevés : dans
`artisan-documents`, `profile-photos` et `artisan-photos`, les objets dont le premier ou le deuxième dossier est un
identifiant absent de `auth.users` et de `profiles_artisan` (le deuxième seulement sous une racine des dépôts d'un compte,
jamais sous celles des cabinets de syndic, `syndic-ged/`, `syndic-interventions/` et `syndic-logos/`, ni sous le
dossier d'un compte ou d'une fiche), sauf ceux qu'une fiche, un compte ou une sauvegarde
désigne encore (logo d'une société déposé par un salarié parti) ; dans `tracking`, les entrées
`proprietaires/{compte}/{jeton}` d'un compte disparu et les sessions `{jeton}.json` qu'elles désignent (n'effacer une
session qu'après avoir vérifié que son champ `artisan_user_id` est ce compte). Leurs lignes rejoignent la même liste
que Frédéric efface à la main.
```sql
with candidats as (
  select o.bucket_id, o.name, o.created_at, d.dossier
  from storage.objects o
  cross join lateral (values
    (case when split_part(o.name, '/', 2) <> '' then split_part(o.name, '/', 1) end),
    (case when split_part(o.name, '/', 3) <> ''
               and split_part(o.name, '/', 1) in ('misc', 'profiles', 'kbis', 'insurance', 'logos', 'messages', 'clients',
                                                  'portfolio', 'wallet', 'en-quotes')
          then split_part(o.name, '/', 2) end)
  ) as d(dossier)
  where o.bucket_id in ('artisan-documents', 'profile-photos', 'artisan-photos')
  union all
  select o.bucket_id, o.name, o.created_at, split_part(o.name, '/', 2)
  from storage.objects o
  where o.bucket_id = 'tracking' and split_part(o.name, '/', 1) = 'proprietaires' and split_part(o.name, '/', 3) <> ''
), orphelins as (
  select distinct c.bucket_id, c.name, c.created_at
  from candidats c
  where c.dossier ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and not exists (select 1 from auth.users u where u.id::text = lower(c.dossier))
    and not exists (select 1 from public.profiles_artisan p where p.id::text = lower(c.dossier))
)
select f.bucket_id as seau, f.name as chemin, f.created_at::date as cree
from orphelins f
where not exists (select 1 from public.profiles_artisan p where position(f.name in p::text) > 0)
  and not exists (select 1 from auth.users u where position(f.name in coalesce(u.raw_user_meta_data::text, '')) > 0)
  and not exists (select 1 from public.user_storage s where position(f.name in coalesce(s.value::text, '')) > 0)
union all
select s.bucket_id, s.name, s.created_at::date
from orphelins f
join storage.objects s on s.bucket_id = 'tracking' and s.name = split_part(f.name, '/', 3) || '.json'
where f.bucket_id = 'tracking'
order by 1, 2;
```
Troisième requête du même relevé (lecture seule) : les fichiers rangés directement sous une racine des trois seaux de
dépôt (`{racine}/{fichier}`), que plus rien ne désigne. Jusqu'au 28/10/2026, `/api/upload` et les routes d'inscription y
rangeaient pièces et dépôts sans le dossier du compte (`kbis/…`, `identity/…`, `insurance/…`, `misc/…`) : un fichier
remplacé, ou celui d'un compte supprimé, y reste sans que la suppression d'un compte ne le retrouve, ni par ses dossiers
ni, une fois sa colonne vidée, par une colonne. Sont écartés : les racines des cabinets de syndic (`syndic-ged/`,
`syndic-interventions/`, `syndic-logos/`), les dossiers d'un compte ou d'une fiche (nom en forme d'identifiant : seconde
requête), les images de la racine de `profile-photos/profiles/` et `profile-photos/logos/` (première requête), et tout
fichier qu'une fiche, les métadonnées d'un compte, une sauvegarde (`user_storage`) ou un message
(`booking_messages.attachment_url`) désigne encore. Chaque ligne passe la « Vérification d'un fichier à vérifier » de
l'alerte 8 avant d'être effacée ; ses lignes rejoignent la même liste que Frédéric efface à la main.
```sql
select o.bucket_id as seau, o.name as chemin, o.created_at::date as cree
from storage.objects o
where o.bucket_id in ('artisan-documents', 'profile-photos', 'artisan-photos')
  and split_part(o.name, '/', 2) <> '' and split_part(o.name, '/', 3) = ''
  and split_part(o.name, '/', 1) not like 'syndic-%'
  and split_part(o.name, '/', 1) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and not (o.bucket_id = 'profile-photos' and split_part(o.name, '/', 1) in ('profiles', 'logos'))
  and not exists (select 1 from public.profiles_artisan p where position(o.name in p::text) > 0)
  and not exists (select 1 from auth.users u where position(o.name in coalesce(u.raw_user_meta_data::text, '')) > 0)
  and not exists (select 1 from public.user_storage s where position(o.name in coalesce(s.value::text, '')) > 0)
  and not exists (select 1 from public.booking_messages m where position(o.name in coalesce(m.attachment_url, '')) > 0)
order by o.bucket_id, o.name;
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
  unique des images remplacées restées à la racine de `profile-photos`, des fichiers des comptes supprimés avant et des
  fichiers posés à la racine des seaux de dépôt que plus rien ne désigne (section « Relevé unique… » ci-dessus, ses
  trois requêtes)
- [ ] Avant de donner l'adresse de la page publique à Google Play, et au plus tard avant le 19/03/2027 : appliquer en
  production `supabase/migrations/20261128_audit_logs_cleanup.sql` (purge à un an du journal de sécurité `audit_logs`,
  que la page promet ; la tâche de la migration 042 n'existe pas en production, relevé du 28/11/2026 ; Frédéric clique
  Run), puis la contrôler : `select jobname, schedule, active from cron.job where jobname = 'audit_logs_cleanup';`
- [ ] Une fois le déploiement de la branche feat/stores-android-v1 terminé et vérifié, jamais avant, et avant de donner
  l'adresse de la page publique à Google Play : appliquer en production
  `supabase/migrations/20261128b_profiles_artisan_user_id_set_null.sql` (Frédéric clique Run). Déploiement terminé :
  GitHub → Actions → « Deploy to Cloudflare Workers », le run du commit de fusion est vert (environ 7 minutes après la
  fusion ; tant qu'il tourne ou s'il échoue, c'est la route de main qui répond). Relevé du 28/11/2026 :
  `profiles_artisan.user_id` est en cascade, si bien que la suppression en ligne est refusée (500, rien n'est effacé) à
  tout professionnel qui a reçu une réservation (28 en production), un avis, une déclaration sociale ou un filleul, un
  refus que la page ne nomme pas ; la migration la passe en `set null` et pose un déclencheur qui dépublie la fiche dont
  le compte disparaît. Jamais avant la fin du déploiement : la route de main supprimerait alors le compte et laisserait
  la fiche, avec ses données et ce qui la désigne, sans prévenir le support ; celle de la branche l'efface avec ce qui la
  désigne. Entre la fin du déploiement et la migration, une demande refusée ainsi (500 `suppression_impossible`) se
  traite à la main (cas A). Contrôle (lecture seule) : `select conname, confdeltype, convalidated from
  pg_constraint where conrelid = 'public.profiles_artisan'::regclass and contype = 'f' and confrelid =
  'auth.users'::regclass;` rend une ligne, `n`, `true` ; `select tgname from pg_trigger where tgrelid =
  'public.profiles_artisan'::regclass and tgname = 'ab_depublier_fiche_sans_compte';` rend une ligne. Ensuite, jamais
  « Delete user » avant la requête 3 de la procédure : la fiche resterait, `user_id` vide, dépubliée mais avec ses
  données. Et tant que la clé est en `set null`, jamais de retour du site à une version antérieure à cette branche
  (retour arrière du Worker dans Cloudflare, annulation de la fusion) sans remettre d'abord la clé en cascade
  (Frédéric clique Run ; `<nom>` : le `conname` du contrôle) : `alter table public.profiles_artisan drop constraint
  <nom>, add constraint <nom> foreign key (user_id) references auth.users (id) on delete cascade;`
- [ ] Avant de donner l'adresse de la page publique à Google Play : décider, avec le comptable, de la durée réelle de
  conservation des devis, des factures et du profil de leur émetteur. La page dit 10 ans ; aucune tâche ne les supprime
  (la migration 083 anonymise le client des devis et des factures en base à 11 ans, sans rien supprimer)
- [ ] Avant de donner l'adresse de la page publique à Google Play : valider le cas B avec le comptable (aujourd'hui une
  proposition, jamais appliquée). À trancher : les colonnes gardées dans la fiche (mentions d'assurance et du médiateur,
  que la requête 7 ne touche pas ; forme juridique et capital) ; le compte qui n'a que la numérotation (`doc_sequences`)
  ou que des brouillons (`fixit_drafts_*`), mené au cas B par la requête 0 ; la conservation des brouillons avec les
  documents ; les colonnes gardées des chantiers que désignent les documents conservés (requête 7) ; la forme de la
  fermeture du compte (étape 4 du cas B) ; l'effacement des notes de frais et de leurs justificatifs, pièces
  comptables de la société (`contas_btp`, `contas_btp_fichiers` : décision du 19/12/2026, case suivante), alors que ses
  dépenses saisies dans les chantiers (`depenses_btp`) restent 10 ans. La page annonce l'état d'aujourd'hui (lignes
  « Devis et factures », « Profil professionnel… », « Pour une société, les chantiers… » et « Pour une société : la
  liste de son équipe… », brouillons et mentions d'assurance et du médiateur compris) : la réaligner, avec les
  requêtes 5 et 7 et `tests/components/suppression-compte-page-publique.test.tsx`, sur la décision
- [x] Documents tenus pour une société BTP, décidé le 19/12/2026 (Frédéric : effacer avec le compte de la société, au
  cas A comme au cas B, jamais avec celui d'un salarié) : documents des salariés et de l'entreprise
  (`documents_salaries_btp`, seau `documents-salaries`), notes de frais et leurs justificatifs (`contas_btp`,
  `contas_btp_fichiers`, seau `contas-btp`), documents pour l'équipe (`documents_obra_btp`, seau `documents-obra`).
  Vitfix les traite pour la société, responsable du traitement, qui choisit leur effacement en supprimant son compte
  (RGPD, art. 28.3.g) ; leur conservation légale (bulletins de paie, pièces justificatives) reste son obligation. La
  page publique les dit effacés avec le compte et invite à les télécharger avant ; la requête 5 les efface au cas B ;
  le registre RGPD (traitements pour le compte des sociétés BTP) et la politique de conservation les décrivent. À
  confirmer avec le comptable en même temps que le cas B
- [ ] Avant de donner l'adresse de la page publique à Google Play : appliquer en production
  `supabase/migrations/20261128c_suppression_compte_avis_rapports_messages.sql` (Frédéric clique Run ; le plus simple,
  juste après la 20261128b ; elle ne dépend d'aucune version du site, aucun retour arrière n'est nécessaire). Relevé du
  28/11/2026 : `booking_reviews.client_id`, `rapports_btp.owner_id` et `conversation_messages.sender_id` sont sans
  action, si bien que la suppression en ligne est refusée (500, rien n'est effacé) à tout compte qui a laissé un avis,
  écrit un rapport ou envoyé un message ; la page ne nomme plus ce refus. La migration passe les deux premières en
  cascade et la troisième en `set null` (colonne rendue nullable). Contrôle (lecture seule) : la requête de l'en-tête de
  la migration rend trois lignes, `booking_reviews client_id c true true`, `conversation_messages sender_id n true
  false`, `rapports_btp owner_id c true true`. Elle ne touche pas la note des fiches (`rating_avg`, `rating_count`, que
  seul `POST /api/reviews` tient) : un avis qui part avec le compte y reste compté (aucun avis Vitfix au relevé du
  28/11/2026). La corriger exige d'abord de fermer les écritures directes de `booking_reviews`, ouvertes en production à
  tout compte connecté (politique `reviews_client_insert`, droits des rôles anon et authenticated, lecture du
  28/11/2026) : sinon, un compte pourrait fausser la note d'une fiche avec des avis jamais comptés (relecture adverse du
  28/11/2026, déclencheur écarté)
- [x] Journal anti-fraude du parrainage, décidé le 28/11/2026 (Frédéric : effacer). Quand un professionnel inscrit par
  le lien d'un parrain supprime son compte, la route (phase 3, avant la fiche) et la requête 3 effacent le journal
  anti-fraude de ce parrainage (`referral_risk_log`, écrit aussi au nom du parrain : clic avec adresse IP, navigateur et
  page d'origine ; revue ou blocage avec l'adresse IP), vident ce qu'il a noté de son inscription (`referrals` :
  `ip_clic`, `ip_inscription`, `date_clic`, `date_inscription`, `stripe_customer_id_filleul`,
  `stripe_payment_method_filleul`) et retirent la fiche du filleul de la description du crédit du parrain
  (`credits_log.description`) ; le parrainage reste au parrain, sans rien qui la désigne. La page dit effacés « vos
  parrainages »
- [x] Lecture (lecture seule) des clés du journal d'équipe, faite le 28/11/2026 : aucune clé sur `pro_team_audit_log`
  (`select conname, confdeltype from pg_constraint where conrelid = 'public.pro_team_audit_log'::regclass and contype =
  'f';` ne rend aucune ligne). La route et la requête 3 l'effacent par `company_id` : rien d'autre à faire. Même
  lecture : l'éditeur SQL (rôle `postgres`, propriétaire de `profiles_artisan`) a le droit REFERENCES sur `auth.users`,
  qu'exige la migration 20261128b, et aucun déclencheur ni aucune fonction ne porte déjà son nom
- [ ] Tester l'alerte #1 en simulant un mass cancel sur un user de test
- [ ] Documenter le destinataire `conformite@vitfix.io` dans le DPIA
- [ ] Programmer un rappel trimestriel pour vérifier que les alertes fonctionnent encore (drift de format Sentry possible sur évolutions)
