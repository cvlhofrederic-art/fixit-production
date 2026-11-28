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
| Réservations | Bookings, messages associés, historique | 3 ans après complétion | Intérêt légitime (Art. 6(1)(f)) | Anonymisation des données personnelles |
| Factures / Devis | PDF, montants, SIRET, NIF, numérotation (`doc_sequences`) ; pour une société, ses autres pièces comptables (dépenses, situations de travaux, retenues de garantie) | 10 ans (FR, Code de commerce L123-22 : documents comptables et pièces justificatives) / 10 ans (PT, Código Comercial Art. 40) | Obligation légale (Art. 6(1)(c)) | Archivage séparé puis suppression à expiration ; un compte qui en détient n'est pas supprimé en ligne (refus 409, ou 500 de la base) et la suppression faite par le support les garde |
| Données fiscales PT | Fichiers SAF-T, numéros ATCUD, séries | 10 ans (Portaria 363/2010) | Obligation légale (Art. 6(1)(c)) | Archivage longue durée, suppression à expiration |
| Paiements Stripe | Transactions, refunds, disputes | 7 ans | Obligation fiscale | Géré par Stripe (hors de notre contrôle direct) |
| Audit logs | Actions utilisateur, adresses IP, user_agent | 1 an | RGPD Art. 30 (registre des traitements) | Suppression automatique via `pg_cron` |
| Analytics events | Page views, clics, événements custom | 90 jours | Consentement (Art. 6(1)(a)) | Suppression automatique via `pg_cron` |
| Photos / Documents | Fichiers dans les Storage buckets Supabase (photo de profil, logo, photos de chantier, Conformité, Références chantiers, pièces d'inscription, sessions de suivi GPS) | Durée du compte actif | Contrat (Art. 6(1)(b)) | Effacés avec le compte par `DELETE /api/user/delete-account` (dossiers du compte et de sa fiche, sessions de suivi par l'index du compte) ; fichiers « à vérifier » (hors de ces dossiers, désignés par une colonne du compte) et restes d'une réponse 207, signalés au support par e-mail, effacés à la main sous 30 jours, après vérification ; même effacement à la main pour une suppression faite par le support (section 3.2). Ce qui est à la société d'un salarié reste à la société. Une copie en cache peut rester servie à l'ancienne adresse 24 heures au plus (un an pour une photo ou un logo envoyé avec un cache d'un an, avant la mise en production de ce correctif) |
| Logs Sentry | Erreurs, stack traces, breadcrumbs | 90 jours | Intérêt légitime (Art. 6(1)(f)) | Géré par Sentry (rétention configurée dans le projet) |
| Logs Langfuse | Traces IA, prompts, réponses | 30 jours | Intérêt légitime (Art. 6(1)(f)) | Géré par Langfuse (rétention configurée côté service) |
| Emails (Resend) | Corps des emails, destinataires, statuts | 30 jours | Contrat (Art. 6(1)(b)) | Géré par Resend (suppression automatique) |
| Comptes supprimés | Aucune donnée personnelle conservée, sauf le journal de sécurité (ligne « Audit logs », 1 an) et les documents comptables (ligne « Factures / Devis », 10 ans) | 0 jour pour le reste (suppression immédiate en ligne, 30 jours au plus à la main) | RGPD Art. 17 (droit à l'effacement) | Compte, tables de la phase 3 de la route et cascades, puis fichiers (section 3.2) |
| Signalements de suppression incomplète | E-mail au support (`contact@vitfix.io`) : identifiants du compte supprimé, de sa fiche et, pour un salarié, de sa société ; tables et chemins des fichiers restés (jamais l'adresse e-mail ni le nom) | Jusqu'à la fin de la suppression, au plus tard 30 jours après celle du compte | Obligation légale (Art. 17 : mener l'effacement à son terme) | Effacé par le support une fois la suppression terminée ; copie chez Resend 30 jours (ligne « Emails ») |

---

## 3. Procédures de suppression

### 3.1 Suppressions automatiques (pg_cron)

Les jobs `pg_cron` suivants tournent sur la base Supabase PostgreSQL :

```sql
-- Audit logs : suppression des entrées de plus d'1 an
SELECT cron.schedule(
  'cleanup-audit-logs',
  '0 3 * * 0',  -- chaque dimanche à 3h
  $$DELETE FROM audit_logs WHERE created_at < NOW() - INTERVAL '1 year'$$
);

-- Analytics events : suppression des entrées de plus de 90 jours
SELECT cron.schedule(
  'cleanup-analytics',
  '0 4 * * 0',  -- chaque dimanche à 4h
  $$DELETE FROM analytics_events WHERE created_at < NOW() - INTERVAL '90 days'$$
);
```

Ces jobs doivent être vérifiés mensuellement via `SELECT * FROM cron.job;` pour confirmer qu'ils sont actifs.

### 3.2 Suppression de compte utilisateur

**Suppression en ligne** (page « Mes données », `DELETE /api/user/delete-account`, `app/api/user/delete-account/route.ts`) :

1. **Vérification d'identité** : session du compte et mot de confirmation tapé sur la page.
2. **Refus, avant toute écriture** : compte fermé à la suppression en ligne (syndic, super admin, « vue en tant que »,
   403) ; compte d'un gestionnaire AJ Signalement, géré par son cabinet (403) ; compte qui détient des devis ou des
   factures (409 : le support traite la demande, devis et factures conservés 10 ans) ; fichiers impossibles à relever
   (503).
3. **Relevé des fichiers, en lecture seule** : dossiers du compte et de sa fiche dans les seaux de dépôt, sessions de
   suivi GPS de son index (`lib/suppression-compte-fichiers.ts`).
4. **Journal de sécurité** (`audit_logs`), puis **suppression du compte Auth** (`supabase.auth.admin.deleteUser`), en
   premier : si la base la refuse, rien n'est effacé (500).
5. **Tables sans lien de cascade** (phase 3 de la route : fiche, réservations, équipe d'une société…), jamais un devis ni
   une facture.
6. **Fichiers relevés**, effacés seau par seau. Ce qui reste (lot refusé, plafond d'appels, fichier « à vérifier » hors
   des dossiers du compte) rend une réponse 207 ; avant de répondre, la route le signale au support par e-mail
   (`lib/suppression-compte-signalement.ts`), qui l'efface à la main sous 30 jours (`docs/conformite/sentry-alerts.md`,
   alerte 8). Même e-mail après une erreur inattendue survenue une fois le compte supprimé. L'alerte Sentry part aussi du
   journal, mais le SDK serveur de Sentry ne sait pas envoyer depuis le Worker : elle ne suffit pas.

**Suppression faite par le support** (demande par e-mail, compte refusé en ligne) : même périmètre, à la main, sous 30
jours, documents comptables exceptés ; les fichiers sont relevés avant la suppression du compte, puis effacés par
l'interface Storage de Supabase ; un compte qui détient des documents à conserver n'est pas supprimé mais fermé (forme à
décider par Frédéric) (`docs/conformite/sentry-alerts.md`, « Suppression faite à la main »).

Aucun e-mail de confirmation n'est envoyé à l'utilisateur. Le délai maximal est de 30 jours après la demande (politique
de confidentialité) ; en ligne, la suppression est immédiate, sauf les restes signalés par une réponse 207.

### 3.3 Anonymisation des réservations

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
