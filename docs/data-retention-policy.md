# Politique de Rétention des Données

**Projet :** Fixit Production
**Version :** 1.0
**Date d'entrée en vigueur :** 2026-04-06
**Prochaine révision :** 2027-04-06
**Responsable :** DPO / Équipe technique Fixit

---

## 1. Objectif

Cette politique définit les durées de conservation applicables à chaque catégorie de données personnelles traitées par Fixit, conformément au principe de limitation de la conservation prévu par le RGPD, article 5(1)(e) :

> *Les données à caractère personnel doivent être conservées sous une forme permettant l'identification des personnes concernées pendant une durée n'excédant pas celle nécessaire au regard des finalités pour lesquelles elles sont traitées.*

Elle sert à la fois de cadre juridique et de guide d'implémentation technique pour l'équipe de développement. Chaque durée de rétention est associée à une base légale, un mécanisme de suppression et un responsable identifié.

Le périmètre couvre l'ensemble des données stockées dans Supabase (PostgreSQL, Storage, Auth), les services tiers (Stripe, Sentry, Langfuse, Resend) et les sauvegardes associées.

---

## 2. Tableau de rétention

| Catégorie | Données | Durée de conservation | Base légale | Mécanisme de suppression |
|---|---|---|---|---|
| Comptes utilisateurs | Profils, credentials, préférences | Durée du compte actif | Contrat (Art. 6(1)(b)) | Suppression immédiate sur demande utilisateur |
| Réservations | Bookings, messages associés, historique | 3 ans après complétion | Intérêt légitime (Art. 6(1)(f)) | Anonymisation des données personnelles prévue (section 3.3), non planifiée : aucune tâche `anonymize-old-bookings` en production (relevé du 28/11/2026), décision de Frédéric |
| Factures / Devis | PDF, montants, SIRET, NIF, numérotation (`doc_sequences`), brouillons compris (garde à valider avec le comptable) ; pour une société, ses autres pièces comptables (dépenses saisies dans les chantiers, situations de travaux, retenues de garantie) | 10 ans (FR, Code de commerce L123-22 : documents comptables et pièces justificatives) / 10 ans (PT, Código Comercial Art. 40) | Obligation légale (Art. 6(1)(c)) | Aucune suppression à expiration aujourd'hui : la migration 083 anonymise, au bout de 11 ans, le client des devis et des factures en base (tâches `anonymize_old_devis_monthly` et `anonymize_old_factures_monthly`), sans rien supprimer ; l'identité de l'émetteur, les documents de `user_storage` et les autres pièces comptables restent tels quels (durée réelle, et fin de la conservation, à décider par Frédéric avec son comptable) ; un compte qui en détient n'est pas supprimé en ligne (refus 409, ou 500 de la base) et la suppression faite par le support les garde |
| Données fiscales PT | Fichiers SAF-T, numéros ATCUD, séries | 10 ans (Portaria 363/2010) | Obligation légale (Art. 6(1)(c)) | Archivage longue durée, suppression à expiration |
| Paiements Stripe | Transactions, refunds, disputes | 7 ans | Obligation fiscale | Géré par Stripe (hors de notre contrôle direct) |
| Audit logs | Actions utilisateur, adresses IP, user_agent | 1 an | RGPD Art. 30 (registre des traitements) | Purge à un an par la tâche `pg_cron` `audit_logs_cleanup` de la migration `20261128_audit_logs_cleanup.sql`, à appliquer en production : aucune tâche ne purge `audit_logs` le 28/11/2026 (section 3.1) |
| Analytics events | Page views, clics, événements custom | 90 jours | Consentement (Art. 6(1)(a)) | Tâche `pg_cron` `analytics_events_cleanup`, présente en production le 28/11/2026 (section 3.1) |
| Photos / Documents | Fichiers dans les Storage buckets Supabase (photo de profil, logo, photos de chantier, Conformité, Références chantiers, pièces d'inscription, sessions de suivi GPS) | Durée du compte actif | Contrat (Art. 6(1)(b)) | Effacés avec le compte par `DELETE /api/user/delete-account` (dossiers du compte et de sa fiche, sessions de suivi par l'index du compte) ; fichiers « à vérifier » (hors de ces dossiers, désignés par une colonne du compte) et restes d'une réponse 207, signalés au support par e-mail, effacés à la main sous 30 jours, après vérification ; même effacement à la main pour une suppression faite par le support (section 3.2). Ce qui est à la société d'un salarié reste à la société. Une copie en cache peut rester servie à l'ancienne adresse 24 heures au plus (un an pour une photo ou un logo envoyé avec un cache d'un an, avant la mise en production de ce correctif) |
| Documents tenus pour une société BTP | Documents des salariés et de l'entreprise (fiches de paie, contrats, attestations, justificatifs envoyés par un salarié ; données de santé possibles : `documents_salaries_btp`, seau `documents-salaries`), notes de frais et leurs justificatifs (`contas_btp`, `contas_btp_fichiers`, seau `contas-btp`), documents pour l'équipe d'un chantier (`documents_obra_btp`, seau `documents-obra`). Vitfix les traite pour la société, responsable du traitement (registre RGPD, traitements pour le compte des sociétés BTP) | Durée du compte de la société ; leur conservation légale (bulletins de paie, pièces justificatives) est l'obligation de la société, qui les télécharge avant de supprimer son compte | Pour le compte de la société (Art. 28 : contrat avec la société, clauses de sous-traitance à formaliser) | Effacés avec le compte de la société, jamais avec celui d'un salarié (décision de Frédéric du 19/12/2026) : en ligne, lignes en cascade (`owner_id`) et fichiers rangés sous son dossier (`lib/suppression-compte-fichiers.ts`) ; à la main (cas B), requête 5, documents des salariés avant les fiches des employés, et fichiers de la requête 1 (`docs/conformite/sentry-alerts.md`). Ce ne sont pas les « autres pièces comptables » gardées 10 ans (ligne « Factures / Devis ») |
| Logs Sentry | Erreurs, stack traces, breadcrumbs | 90 jours | Intérêt légitime (Art. 6(1)(f)) | Géré par Sentry (rétention configurée dans le projet) |
| Logs Langfuse | Traces IA, prompts, réponses | 30 jours | Intérêt légitime (Art. 6(1)(f)) | Géré par Langfuse (rétention configurée côté service) |
| Emails (Resend) | Corps des emails, destinataires, statuts | 30 jours | Contrat (Art. 6(1)(b)) | Géré par Resend (suppression automatique) |
| Comptes supprimés | Aucune donnée personnelle conservée, sauf le journal de sécurité (ligne « Audit logs », 1 an) et les documents comptables, leur numérotation et leurs brouillons (ligne « Factures / Devis », 10 ans), avec, pour un compte qui en garde, les mentions de l'émetteur dans sa fiche (nom, forme juridique, capital, adresse, identifiants légaux, assurance et médiateur : 10 ans, comme eux ; la fiche est dépubliée et le compte fermé sans être supprimé ; cas B à valider par Frédéric avec son comptable) et, pour une société, les chantiers auxquels ces documents se rattachent (titre, dates, budget, statut, taux et montants et rayon du pointage, sans client, adresse, description, équipe ni position : 10 ans, comme eux). Le parrainage par lequel un professionnel s'est inscrit reste à son parrain, sans rien qui le désigne (journal anti-fraude effacé, adresses IP, dates du clic et de l'inscription et identifiants de paiement vidés : décision de Frédéric du 28/11/2026) ; le message qu'un salarié a envoyé dans une conversation de sa société y reste, sans expéditeur (à la société, comme ses autres données de travail) | 0 jour pour le reste (suppression immédiate en ligne, 30 jours au plus à la main) | RGPD Art. 17 (droit à l'effacement) | Compte, tables de la phase 3 de la route et cascades, puis fichiers (section 3.2) |
| Signalements de suppression incomplète | E-mail au support (`contact@vitfix.io`) : identifiants du compte supprimé, de sa fiche et, pour un salarié, de sa société ; tables et chemins des fichiers restés (jamais l'adresse e-mail ni le nom) | Jusqu'à la fin de la suppression, au plus tard 30 jours après celle du compte | Obligation légale (Art. 17 : mener l'effacement à son terme) | Effacé par le support une fois la suppression terminée ; copie chez Resend 30 jours (ligne « Emails ») |

---

## 3. Procédures de suppression

### 3.1 Suppressions automatiques (pg_cron)

Relevé de la production du 28/11/2026 (lecture seule) : `pg_cron` 1.6.4 est installé ; quatre tâches sont actives.

| Tâche (`cron.job.jobname`) | Planification | Rôle |
|---|---|---|
| `analytics_events_cleanup` | `0 4 * * 0` (dimanche, 4 h) | Purge des événements d'analyse anciens (ligne « Analytics events ») |
| `anonymize_old_devis_monthly` | `0 4 1 * *` (le 1er du mois, 4 h) | Anonymisation des devis anciens |
| `anonymize_old_factures_monthly` | `5 4 1 * *` (le 1er du mois, 4 h 05) | Anonymisation des factures anciennes |
| `cleanup-idempotency` | `17 * * * *` (chaque heure) | Purge des clés d'idempotence de plus de 24 heures (migration 058) |

Ce que les tâches ne couvrent pas encore :

- **Journal de sécurité (`public.audit_logs`)** : aucune tâche ne le purge. La tâche `audit_logs_cleanup` de la migration
  042 n'existe pas en production. Le 28/11/2026, la table compte 10 lignes ; la plus ancienne date du 19/03/2026, aucune
  n'a plus d'un an. La migration `supabase/migrations/20261128_audit_logs_cleanup.sql` crée la purge à un an que la page
  publique de suppression du compte promet (`audit_logs_cleanup`, chaque dimanche à 3 h). **À appliquer par Frédéric en
  production avant de donner l'adresse de cette page à Google Play, et au plus tard avant le 19/03/2027.**
- **Réservations (`anonymize-old-bookings`)** : aucune tâche en production ; l'anonymisation de la section 3.3 n'est pas
  planifiée. Décision de Frédéric.

Vérification, chaque mois (lecture seule) : `select jobname, schedule, active from cron.job order by jobname;`.

### 3.2 Suppression de compte utilisateur

**Suppression en ligne** (page « Mes données », `DELETE /api/user/delete-account`, `app/api/user/delete-account/route.ts`) :

1. **Vérification d'identité** : session du compte et mot de confirmation tapé sur la page.
2. **Refus, avant toute écriture** : compte fermé à la suppression en ligne (syndic, super admin, « vue en tant que »,
   403) ; compte d'un gestionnaire Vitfix Signal, géré par son cabinet (403) ; compte qui détient des devis ou des
   factures (409 : le support traite la demande, devis et factures conservés 10 ans) ; fichiers impossibles à relever
   (503).
3. **Relevé des fichiers, en lecture seule** : dossiers du compte et de sa fiche dans les seaux de dépôt, sessions de
   suivi GPS de son index (`lib/suppression-compte-fichiers.ts`).
4. **Journal de sécurité** (`audit_logs`), puis **suppression du compte Auth** (`supabase.auth.admin.deleteUser`), en
   premier : si la base la refuse, rien n'est effacé (500 `suppression_impossible`). Elle la refuse tant qu'une clé
   sans action ou en `restrict` désigne le compte (relevé de la production du 28/11/2026 ; détail :
   `docs/conformite/sentry-alerts.md`, sous la requête 4 bis) : devis et factures (refusés avant, 409), numérotation et
   pièces comptables d'une société, DC4, pointages, charges fixes, offre ou candidature de la Bourse aux Marchés ; et,
   jusqu'à la migration `20261128c_suppression_compte_avis_rapports_messages.sql`, avis laissé par un client
   (`booking_reviews.client_id`), rapports (`rapports_btp.owner_id`, et `rapports_btp.chantier_id` vers ses chantiers,
   effacés en cascade avec le compte), message envoyé par le compte dans une conversation, même la sienne
   (`conversation_messages.sender_id`, vérifiée avant la cascade des conversations). La migration passe les deux
   premières en cascade et la troisième en `set null` : avis et rapports partent avec le compte, son message dans la
   conversation d'une autre partie (celle de sa société, pour un salarié) y reste sans expéditeur ; une fois les
   rapports en cascade, `rapports_btp.chantier_id` ne retient plus le compte. La page publique nomme chacun des refus
   qui restent après les migrations ; le support les traite à la main (cas A de la procédure). La clé de la fiche vers le compte
   (`profiles_artisan.user_id`) est en cascade (même relevé ; aucune clé sur `profiles_client.id`) : tant que la
   migration `20261128b_profiles_artisan_user_id_set_null.sql` n'est pas appliquée, la fiche part avec le compte, et ce
   qui la désigne sans action (réservations reçues, avis, déclarations sociales, filleuls, crédit d'un filleul) fait
   aussi refuser la suppression, un refus que la page ne nomme pas. La migration la passe en `set null`, et pose un
   déclencheur qui dépublie la fiche dont le compte disparaît, une fois terminé et vérifié le déploiement de la route
   qui efface la fiche (étape 5), jamais avant ; tant que la clé est en `set null`, aucun retour du site à une version
   antérieure sans remettre d'abord la clé en cascade (`docs/conformite/sentry-alerts.md`, liste d'actions). Une
   suppression restée sans réponse (coupure réseau, passerelle en échec : 502, 503 ou 504, exception) est vérifiée en
   relisant le compte : disparu, la suppression continue ; présent, rien n'est effacé ; impossible à relire, réponse
   500 `suppression_non_confirmee`, fiche dépubliée dès la demande et e-mail au support, qui vérifie et termine.
5. **Tables sans lien de cascade** (phase 3 de la route : fiche, dépubliée d'abord (`active` à false), et ce qui la
   désigne sans action, avis reçus, déclarations sociales, journal anti-fraude des parrainages qui la désignent, lien
   des filleuls et des crédits de leurs parrainages retiré, fiche de particulier par son identifiant et favoris,
   réservations, séries fiscales portugaises, équipe d'une société et son journal…), jamais un devis ni une facture. Le
   parrainage par lequel le compte s'est inscrit reste à son parrain, sans rien qui le désigne : son journal
   anti-fraude est effacé, ce qu'il a noté de l'inscription vidé (adresses IP, dates du clic et de l'inscription,
   identifiants de paiement) et la fiche retirée de la description du crédit du parrain, avant la fiche ; si l'une de
   ces écritures échoue, la fiche est gardée, dépubliée, et le support prévenu (207).
6. **Fichiers relevés**, effacés seau par seau. Ce qui reste (lot refusé, plafond d'appels, fichier « à vérifier » hors
   des dossiers du compte) rend une réponse 207 ; avant de répondre, la route le signale au support par e-mail
   (`lib/suppression-compte-signalement.ts`), qui l'efface à la main sous 30 jours (`docs/conformite/sentry-alerts.md`,
   alerte 8). Même e-mail après une erreur inattendue survenue une fois le compte supprimé. L'alerte Sentry part aussi du
   journal, mais le SDK serveur de Sentry ne sait pas envoyer depuis le Worker : elle ne suffit pas.

Les étapes 5 et 6, et l'e-mail au support, tournent dans une promesse confiée à `after()` de `next/server` (OpenNext la
passe à `ctx.waitUntil` du Worker) et attendue par la réponse : une connexion coupée par l'appli ne les arrête pas.

**Suppression faite par le support** (demande par e-mail, compte refusé en ligne) : même périmètre, à la main, sous 30
jours, documents comptables exceptés (ligne « Factures / Devis » ; les documents tenus pour une société BTP, notes de
frais comprises, s'effacent, eux : ligne « Documents tenus pour une société BTP ») ; les fichiers sont relevés avant
la suppression du compte, puis effacés par
l'interface Storage de Supabase ; un compte qui détient des documents à conserver n'est pas supprimé mais fermé, et sa
fiche, que ces documents désignent, est gardée, dépubliée et réduite aux mentions de l'émetteur que portent ces
documents (forme à décider par Frédéric, avec son comptable) (`docs/conformite/sentry-alerts.md`, « Suppression faite à
la main », cas B).

Aucun e-mail de confirmation n'est envoyé à l'utilisateur. Le délai maximal est de 30 jours après la demande (politique
de confidentialité) ; en ligne, la suppression est immédiate, sauf les restes signalés par une réponse 207.

### 3.3 Anonymisation des réservations

**Prévue, non planifiée** : la tâche ci-dessous n'existe pas en production (relevé du 28/11/2026, section 3.1) ; sa
mise en place, et les colonnes réelles qu'elle viserait, sont à la décision de Frédéric.

Après 3 ans, les réservations ne sont pas supprimées mais anonymisées :

- Les champs `customer_name`, `customer_email`, `customer_phone` sont remplacés par des valeurs génériques (`"[anonymisé]"`).
- Les messages associés sont supprimés.
- Les montants et dates sont conservés à des fins statistiques.

```sql
-- Job d'anonymisation des réservations anciennes
SELECT cron.schedule(
  'anonymize-old-bookings',
  '0 2 1 * *',  -- le 1er de chaque mois à 2h
  $$UPDATE bookings
    SET customer_name = '[anonymisé]',
        customer_email = '[anonymisé]',
        customer_phone = '[anonymisé]'
    WHERE completed_at < NOW() - INTERVAL '3 years'
      AND customer_name != '[anonymisé]'$$
);
```

### 3.4 Archivage des factures et données fiscales

Les factures et données fiscales suivent un processus en deux phases :

1. **Phase active** : les documents restent dans la base principale pendant les 2 premières années.
2. **Phase d'archivage** : transfert vers un schéma `archive` avec accès restreint. Les données SAF-T portugaises (Portaria 363/2010) restent dans ce schéma pendant 10 ans.

La suppression finale est déclenchée manuellement par l'équipe technique après vérification de la date d'expiration.

### 3.5 Services tiers

| Service | Action requise | Fréquence |
|---|---|---|
| Stripe | Aucune (Stripe gère la rétention selon ses obligations) | N/A |
| Sentry | Configurer la rétention à 90 jours dans Project Settings > General | À la création du projet |
| Langfuse | Configurer la rétention à 30 jours dans les paramètres du projet | À la création du projet |
| Resend | Aucune (suppression automatique après 30 jours) | N/A |

---

## 4. Backups et données supprimées

### 4.1 Backups Supabase

L'organisation Supabase est en offre FREE (relevé du 27/11/2026). Supabase ne sauvegarde chaque jour que les projets des offres Pro, Team et Enterprise (https://supabase.com/docs/guides/platform/backups, lue le 28/11/2026) ; pour l'offre gratuite, sa documentation recommande un export régulier (`supabase db dump`).

Conséquence : aucune sauvegarde de Supabase ne garde une donnée supprimée de la base de production. Un export fait à la main, ou le passage à une offre payante (sauvegardes quotidiennes), créerait une conservation à annoncer sur la page publique de suppression du compte, avec sa durée.

### 4.2 Backups Storage

Les fichiers supprimés des Storage buckets Supabase ne sont pas inclus dans les backups point-in-time. La suppression est immédiate et définitive.

Cache de diffusion : en offre FREE, l'effacement d'un fichier n'invalide pas le cache du CDN de Supabase (invalidation automatique, Smart CDN, et purge : « Pro Plan and above », https://supabase.com/docs/guides/storage/cdn/smart-cdn et https://supabase.com/docs/guides/storage/cdn/purge-cdn-cache), ni celui d'un navigateur. Une copie peut rester servie à l'ancienne adresse jusqu'à la fin de la durée de cache de l'envoi : 24 heures au plus pour les envois actuels (`lib/storage/images-artisan.ts`, `lib/storage/dossiers-depot.ts`, posée sur chaque envoi des fichiers d'un compte : `tests/lib/durees-cache-envois.test.ts`), un an pour une photo ou un logo envoyé par `/api/save-logo` avant la mise en production de ce correctif.

### 4.3 Demandes d'effacement et backups

En cas de demande d'effacement (Art. 17), la suppression est effectuée sur la base de production : aussitôt en ligne, dans les 30 jours à la main. En offre FREE, aucune sauvegarde de Supabase ne la retarde (section 4.1) ; si une sauvegarde est faite un jour (export, offre payante), sa durée devra être annoncée au demandeur sur la page publique de suppression du compte.

### 4.4 Journal d'authentification de Supabase

Supabase Auth peut écrire son journal d'audit (connexions, rafraîchissements de session, déconnexions : adresse e-mail ou téléphone, nom, parfois adresse IP) dans la table `auth.audit_log_entries`, sans durée ni purge (réglage « Write audit logs to the database », Authentication → Configuration → Audit Logs ; https://supabase.com/docs/guides/auth/audit-logs). Le 28/11/2026, cette table était vide (0 ligne, relevé en lecture seule) : Supabase Auth n'écrit pas son journal d'audit dans la base de production, et rien n'y reste après la suppression d'un compte. Si l'écriture du journal d'audit dans la base était activée un jour, il faudrait revoir la page publique de suppression du compte (« Votre compte : adresse e-mail, mot de passe et nom » effacés ; « Journal de sécurité » sans les connexions) et prévoir une purge, avec sa durée annoncée.

---

## 5. Demandes d'exercice des droits

### 5.1 Canaux de réception

Les demandes peuvent être soumises via :

- Le formulaire de contact sur le site (section "Mes données")
- Email direct à l'adresse du DPO : `dpo@fixit.com` (à adapter)
- Courrier postal à l'adresse du siège

### 5.2 Délai de traitement

Le délai légal est de **30 jours** à compter de la réception de la demande (RGPD Art. 12(3)). Ce délai peut être prolongé de 2 mois supplémentaires en cas de complexité, à condition d'en informer le demandeur dans les 30 premiers jours.

### 5.3 Types de demandes

**Droit d'accès (Art. 15)**
Export JSON ou PDF de toutes les données personnelles de l'utilisateur. Implémenté via la fonction `export_user_data(user_id)` qui agrège les données de toutes les tables concernées.

**Droit de rectification (Art. 16)**
Modification des données inexactes. L'utilisateur peut effectuer la plupart des modifications directement depuis son profil. Les données de facturation nécessitent une intervention manuelle.

**Droit à l'effacement (Art. 17)**
Suppression complète du compte et de toutes les données associées (cf. section 3.2). Exceptions : les données soumises à obligation légale de conservation (factures, données fiscales) ne peuvent pas être supprimées avant expiration du délai légal.

**Droit à la portabilité (Art. 20)**
Export des données dans un format structuré, lisible par machine (JSON). L'export inclut : profil, réservations, messages, factures. Disponible via l'endpoint API `/api/user/export` ou sur demande au DPO.

### 5.4 Registre des demandes

Chaque demande est enregistrée dans la table `data_requests` avec :

- Date de réception
- Type de demande
- Identité du demandeur
- Date de traitement
- Action effectuée
- Responsable du traitement

Ce registre est conservé 3 ans à des fins de preuve de conformité.

---

## 6. Responsabilités

### 6.1 DPO (Délégué à la Protection des Données)

- Validation des durées de rétention lors de l'introduction de nouvelles catégories de données.
- Réponse aux demandes d'exercice des droits.
- Tenue du registre des traitements (Art. 30).
- Point de contact avec la CNIL et la CNPD (Portugal).

### 6.2 Équipe technique

- Implémentation et maintenance des jobs `pg_cron`.
- Vérification mensuelle du bon fonctionnement des suppressions automatiques.
- Implémentation des fonctions d'export et de suppression de données.
- Configuration de la rétention sur les services tiers (Sentry, Langfuse).

### 6.3 Équipe juridique / Direction

- Validation des bases légales pour chaque traitement.
- Mise à jour de la politique en cas d'évolution réglementaire (FR et PT).
- Décision sur les demandes d'effacement impliquant des obligations légales contradictoires.

---

## 7. Révision

Cette politique est révisée **une fois par an**, au minimum, ou lors de :

- L'ajout d'une nouvelle catégorie de données personnelles.
- Un changement de prestataire (hébergement, paiement, analytics).
- Une évolution réglementaire affectant les durées de conservation.
- Un incident de sécurité impliquant des données personnelles.

La prochaine révision est prévue pour **avril 2027**.

| Version | Date | Auteur | Modifications |
|---|---|---|---|
| 1.0 | 2026-04-06 | Équipe Fixit | Création initiale |

---

*Document classé : interne. Ne pas diffuser en dehors de l'équipe projet sans autorisation du DPO.*
