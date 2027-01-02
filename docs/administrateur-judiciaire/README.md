# Succursale « Administrateur Judiciaire »

Logiciel du syndic judiciaire / administrateur provisoire de copropriété (loi du 10 juillet 1965, décret du
17 mars 1967), séparé du logiciel Syndic. Il reprend à l'identique la maquette
**« VitFix Syndic Judiciaire » v0.13.1** (application React autonome de 76 écrans).

- Route : `/administrateur-judiciaire` (et `/fr/…`, `/pt/…` par réécriture). Navigation interne par ancre (`#cockpit`, `#mandats`…).
- Accès : **réservé aux cabinets autorisés** (voir « Accès réservé au cabinet » ci-dessous). Premier barrage par le rôle
  dans `middleware.ts` (comptes `syndic`, `syndic_*` et `super_admin`) : non connecté → connexion syndic
  (`/syndic/login`, qui ramène ensuite au tableau de bord syndic : rouvrir l'adresse de la succursale) ; autre rôle →
  `/auth/login`, qui renvoie vers son propre espace. Tests : `tests/administrateur-judiciaire/acces-middleware.test.ts`.
- Activation : `lib/administrateur-judiciaire/flag.ts` — `ADMINISTRATEUR_JUDICIAIRE_LIVE = true` : la route est
  servie en production (derrière la connexion ci-dessus). Le repasser à `false` la retire (404 en production,
  accessible en développement) sans supprimer de code.
- Jamais indexée (`robots` noindex + en-tête `X-Robots-Tag`).
- Données : base locale du navigateur (IndexedDB via Dexie), mode **démonstration** (date figée au 04/06/2026, jeu de
  données de démo) ou **données réelles** (date du jour, base vide).
  - Une base **par compte et par mode** (décision du 16/12/2026) : `vitfix-aj-reel-<empreinte>` et
    `vitfix-aj-demo-<empreinte>`, l'empreinte étant un SHA-256 tronqué de l'identifiant du compte, vérifié par le serveur
    (`supabase.auth.getUser()`) à chaque montage de `ChargeurApplication`. Sans compte vérifié, aucune base n'est ouverte.
    `lib/administrateur-judiciaire/db/base-active.ts` fixe le nom avant le chargement de `db/schema.ts`.
  - L'ancienne base commune `vitfix-administrateur-judiciaire` n'est ni ouverte, ni copiée, ni supprimée : elle reste sur
    le poste (retour arrière : l'ancien code la rouvre). Le mode est enregistré sous la clé `vitfix.aj.mode.v2` ; la clé
    `vitfix.aj.mode` de l'ancien code n'est ni lue ni écrite, pour qu'il retrouve son mode avec sa base.
  - Changer de mode n'efface rien. Aucune fonction ne vide une base de données réelles (`db/reset.ts`). « Restaurer la
    démonstration » (écran Compte › Sauvegarde, en démonstration) ne vide que la base de démonstration du compte.
  - Sauvegarde (écran Compte › Sauvegarde, mode réel) : export de toutes les tables dans un fichier chiffré (AES-GCM 256,
    clé PBKDF2-SHA-256 à 600 000 itérations, phrase de passe de 12 caractères au minimum, sans récupération), import
    seulement dans une base vide, de même version, du même compte et du même mode, en une transaction
    (`db/sauvegarde.ts`, `domain/sauvegarde/`). Le test `sauvegarde-base.test.ts` porte la liste FIGÉE des tables : la
    mettre à jour à chaque nouvelle version de la base, et refaire un export après chaque montée de version.
  - Stockage persistant (`navigator.storage.persist()`) demandé en mode réel, sans attendre la réponse du navigateur
    pour afficher le module ; état affiché dans l'écran Sauvegarde.
  Aucune donnée n'est envoyée au serveur à ce stade, sauf la boucle prestataire ci-dessous.
- Boucle prestataire (écran « Ordres de service ») : « Envoyer au prestataire » transmet une intervention à un
  prestataire Vitfix du cabinet (fiche `syndic_artisans` avec compte), **réellement, même en mode démonstration** :
  mission `syndic_missions` sans signalement (`demandeur_role = 'administrateur_judiciaire'`), ordre de mission dans
  Messagerie > Pro du prestataire (`metadata.origine`, numéro `reference_aj`), comme une mission du Syndic v54. Le
  statut, les échanges et les documents du prestataire reviennent dans « Suivi prestataire » (rafraîchi toutes les
  15 s). Route `app/api/administrateur-judiciaire/ordres-prestataire` (cookie, accès réservé au cabinet), règles
  dans `lib/administrateur-judiciaire/ordres-prestataire.ts` ; côté client, seuls des types sont importés de
  `lib/syndic/` (la marque des ordres y est écrite en clair, un test la tient égale à celle de
  `lib/syndic/ordres-module-judiciaire.ts`). Tests : `tests/api/administrateur-judiciaire-ordres-prestataire.test.ts`,
  `tests/administrateur-judiciaire/ordres-service-vitfix.test.tsx`.

## Accès réservé au cabinet

Contrôle serveur unique (`lib/administrateur-judiciaire/acces-cabinet-serveur.ts`, règle pure dans
`acces-cabinet.ts`), appliqué dans le layout de la page et dans les trois routes d'API (`agent`, `outils`,
`ordres-prestataire`). Relu à chaque appel, sans cache. Entrent :

- le super administrateur de la plateforme **vérifié** par `isSuperAdmin` (rôle `super_admin` ET e-mail de la liste
  `ADMIN_EMAIL` / `ADMIN_EMAIL_2`), jamais en « vue en tant que » : même règle que Vitfix Signal (décision du
  11/11/2026, `lib/vitfixsignal/acces-espace.ts`) ;
- le titulaire d'un cabinet (rôle `syndic`) : son identifiant est le cabinet, qui doit figurer dans la liste ;
- un collaborateur (rôle `syndic_*`) : ligne **active** de `syndic_team_members` ET `app_metadata.cabinet_id` égal au
  cabinet de cette ligne (aucun repli sur la ligne seule ni sur l'identifiant du compte), cabinet dans la liste.

Refus : la page renvoie vers `/fr/auth/login/` (qui renvoie un compte connecté vers son espace, aucune page neuve) ;
une route répond 401 sans session ou pour un rôle hors syndic (comme avant), 403 `acces_refuse` pour un compte refusé.
Chaque refus est journalisé avec son motif (`logger`, sans donnée personnelle), dont `membre_sans_cabinet` pour un
compte `syndic_*` sans `cabinet_id`. Le garde de la page n'est pas une frontière de sécurité (application cliente,
données dans le navigateur) : seules les routes protègent des données.

**Liste fermée** : variable `AJ_CABINETS_AUTORISES`, identifiants (UUID) des comptes titulaires séparés par des
virgules. Aucune valeur dans le dépôt (ni `wrangler.toml`, ni constante). Absente ou vide : le module n'est ouvert à
aucun cabinet, seul le super administrateur vérifié entre. Pour la poser ou la modifier (personne ayant l'accès
Cloudflare, valeur saisie à l'invite, jamais dans un fichier suivi) :

```bash
npx wrangler secret put AJ_CABINETS_AUTORISES
```

Ne jamais déclarer ce nom aussi dans `[vars]` (un secret et une variable de même nom se heurtent au déploiement,
cf. `wrangler.toml`). Vérifier avant que le nom n'apparaît ni dans `[vars]` de `wrangler.toml` ni dans les `vars:` de
`.github/workflows/deploy-cloudflare.yml` ; `npx wrangler secret list` montre seulement s'il existe déjà comme secret.

En local, un compte syndic de développement n'ouvre plus le module par son seul rôle : poser l'UUID du compte titulaire
de test dans `AJ_CABINETS_AUTORISES` de `.env.local` (`next dev`) ou de `.dev.vars` (`wrangler dev` / OpenNext), ou se
connecter en super administrateur dont l'e-mail figure dans `ADMIN_EMAIL`. Sinon, le compte est renvoyé vers son
espace.

Tests : `tests/administrateur-judiciaire/acces-cabinet.test.ts`, `acces-cabinet-serveur.test.ts`, `acces-page.test.tsx`,
`tests/api/administrateur-judiciaire-{agent,outils,ordres-prestataire}.test.ts`.

## IA par cabinet : deux niveaux

Décision du 18/12/2026. Entrer dans le module ne suffit pas pour utiliser l'IA : après l'accès réservé ci-dessus, chaque
fonction d'IA demande que le cabinet figure dans la liste de son niveau. Deux listes fermées, **indépendantes** (l'une
n'ouvre pas l'autre) :

| Secret | Ouvre | Ce qui part vers le modèle |
|---|---|---|
| `AJ_CABINETS_IA_TEXTE` | les cinq assistants (Fixy, Max, Léa, Tempo, Alfredo) et le projet de PV | la question, l'historique et le contexte de la base locale, noms remplacés et adresses e-mail masquées dans le navigateur |
| `AJ_CABINETS_IA_PIECES` | la lecture de factures et l'analyse de devis | le fichier de la facture, entier et tel quel ; le texte collé du devis, noms remplacés et adresses e-mail masquées dans le navigateur |

- Règle pure : `lib/administrateur-judiciaire/autorisation-ia.ts` (table exhaustive fonction → niveau) ; lecture serveur :
  `autorisation-ia-serveur.ts`. Même format et même lecteur que `AJ_CABINETS_AUTORISES` (UUID des comptes titulaires,
  séparés par des virgules). Relu à chaque appel, sans cache.
- **Aucune exemption.** La règle ne connaît ni rôle ni mode (démonstration ou données réelles), seulement l'identifiant
  du cabinet rendu par le contrôle d'accès. Le compte super administrateur vérifié entre dans le module, mais y trouve
  l'IA fermée tant que son propre identifiant n'est pas posé dans la liste, comme celui d'un cabinet.
- Secret absent, vide, illisible ou sans identifiant valable : niveau fermé pour tous.
- Un identifiant présent dans une liste d'IA mais absent de `AJ_CABINETS_AUTORISES` n'ouvre rien : l'accès réservé
  passe avant.
- Refus serveur : 403 `ia_non_activee`, avant tout masquage, tout test de clé, toute trace Langfuse et tout appel au
  modèle. Route `agent` : avant la lecture du corps. Route `outils` : avant la lecture du corps quand les deux niveaux
  sont fermés ; sinon juste après la lecture du seul champ `tache` (la tâche est dans le corps). Journal sans
  identifiant (contexte, niveau).
- Écran : le layout écrit les deux niveaux sur `#aj-root` (`data-ia-texte`, `data-ia-pieces`, « oui » ou « non »).
  `useAgentIA` et `appelOutilIA` les lisent (`components/administrateur-judiciaire/ia/niveau-ia-ouvert.ts`) et **ne
  postent rien** quand le niveau est fermé : le contrôle est leur première instruction, avant toute lecture de la base
  (les pseudonymes et la fenêtre des mots douteux viennent après lui, comme tout traitement ajouté plus tard ; voir
  « Assistant IA : pseudonymes posés dans le navigateur »). Ces attributs ne
  sont pas une frontière de sécurité : c'est la route qui refuse. Ils valent pour la durée de la page : après une
  pose, recharger. Après un retrait, le premier `403 ia_non_activee` ferme le niveau dans la page ouverte : cet essai
  a encore posté le contexte ou la pièce au serveur (refusé, rien vers le modèle), les suivants ne postent plus.
- Limite connue : un cabinet qui n'a qu'un des deux niveaux et qui contourne l'écran peut faire lire par le Worker le
  corps d'une tâche fermée. Rien ne part alors vers le modèle ni vers Langfuse, et rien du contenu n'est journalisé
  (un corps illisible ne laisse au journal que le type de l'erreur et la longueur du corps, jamais le message de
  l'analyseur, qui cite le début du corps).
- Textes affichés quand le niveau est fermé (propositions, à valider sur captures) : « Les assistants IA ne sont pas
  activés pour votre cabinet. » et « La lecture de pièces par l'IA n'est pas activée pour votre cabinet. ». En
  démonstration, les assistants gardent leur réponse type locale ; les outils n'affichent aucun résultat fictif.

### Mise en service

1. À la fusion, **l'IA est fermée pour tous** : cabinets, comptes de démonstration, comptes qui servent aux captures de
   validation, super administrateur. Les assistants n'affichent plus que leurs réponses types en démonstration.
2. Les deux secrets sont posés par le responsable du projet, valeur saisie à l'invite, jamais dans un fichier suivi :

   ```bash
   npx wrangler secret put AJ_CABINETS_IA_TEXTE
   npx wrangler secret put AJ_CABINETS_IA_PIECES
   ```

3. **Aucun identifiant n'est posé sans instruction écrite du cabinet, signée, datée, qui nomme le niveau, et
   archivée.** Le secret n'est que l'interrupteur : il ne garde ni date ni auteur. La preuve est l'instruction
   archivée ; tenir à côté un relevé « identifiant, niveau, date de l'instruction, date de pose ».
4. Même règle pour le compte super administrateur : son identifiant n'est posé que sur décision écrite du responsable
   du projet, pour des essais sur données fictives.
5. Retrait : reposer le secret sans l'identifiant. Effet dès l'appel suivant côté serveur, au rechargement de la page
   côté écran.
6. Avant la fusion, le responsable du projet décide quels identifiants seront posés et quand, pour que les validations
   sur captures en cours ne perdent pas leurs réponses par surprise.
7. Mêmes précautions que pour `AJ_CABINETS_AUTORISES` : vérifier que les deux noms n'apparaissent ni dans `[vars]` de
   `wrangler.toml` ni dans les `vars:` de `.github/workflows/deploy-cloudflare.yml`.
8. En local : poser l'UUID du compte de test sous les deux noms dans `.env.local` (`next dev`) ou `.dev.vars`
   (`wrangler dev` / OpenNext), puis recharger la page.

Le sous-traitant ne traite les données personnelles que sur instruction documentée du responsable du traitement
(RGPD, art. 28.3 a)). Ces deux listes sont l'interrupteur, pas l'instruction. Ce n'est pas un avis juridique.

Tests : `tests/administrateur-judiciaire/autorisation-ia.test.ts`, `autorisation-ia-serveur.test.ts`,
`ia-non-activee-ecran.test.tsx`, `acces-page.test.tsx`, `tests/api/administrateur-judiciaire-{agent,outils}.test.ts`.

## Ordres de service et espace Syndic : cloisonnement (décision du 18/12/2026)

Un ordre envoyé par le module est une ligne de `syndic_missions` marquée (`demandeur_role = 'administrateur_judiciaire'`)
et ses messages portent `metadata.origine`. Les lecteurs de l'espace Syndic écartent ces lignes par cette marque. La
marque, les deux filtres et la règle du Canal sont dans un seul fichier, `lib/syndic/ordres-module-judiciaire.ts`.

**Ce que le cloisonnement fait.** C'est un cloisonnement **par finalité**, pas par personne. Ne voient plus les ordres
du module :

| Lecteur | Code | Effet |
|---|---|---|
| Missions de l'espace Syndic (listes, tableaux de bord, urgences) | `app/api/syndic/missions` | GET sans les ordres du module ; PATCH et DELETE répondent 404 « Mission introuvable » |
| Assistant de l'espace Syndic | `lib/syndic/fixy-context-loader.ts`, `app/api/syndic/fixy-syndic` (recherche et actions) | contexte, recherche et actions sans les ordres du module |
| Canal « Professionnels » | `app/api/syndic/canal-pro` (GET) | ni l'ordre du module, ni son fil ; activité et aperçu recalculés |
| Portail copropriétaire et son assistant | `lib/coproprietaire/lecture.ts` | l'intervention du module et sa zone ne sont plus listées |
| Sauvegarde automatique | `lib/scheduler/task-handlers.ts` (`backup_docs`) | le fichier déposé et le compte du courriel sans les ordres du module |
| Ancien canal `syndic_messages` | `lib/syndic/livraison-mission.ts` | la copie « Mission assignée » n'est plus écrite pour un ordre du module |

La marque est réservée en écriture **par les routes seulement** : la création d'une mission depuis l'espace Syndic la
refuse (400, « Valeur réservée »), et la validation d'une demande qui la porterait donne une mission sans rôle de
demandeur. La base, elle, ne la réserve pas : voir les limites.

**Ce qu'il ne fait pas.**

- Les mêmes comptes lisent toujours ces ordres par la route du module (`ordres-prestataire`). La restriction des
  personnes ne vient pas de ce cloisonnement : elle dépend du contrôle d'accès de la route du module.
- Le sens inverse repose sur `filOrdre` seul : la route du module lit les messages de toutes les conversations du
  cabinet, puis ne renvoie que les fils du module. Un échange du Syndic qui suit un ordre du module dans la conversation
  entre encore dans le fil « Suivi prestataire » (cas figé par un test, question posée au référent métier).
- L'assistant de l'espace Syndic : un contexte de missions envoyé par le navigateur remplace le contexte chargé côté
  serveur. Le filtrage serveur ne couvre pas ce que le client envoie lui-même (en pratique, il le tient de la liste
  des missions, filtrée).
- Le parcours du prestataire ne change pas, sauf son ancien « Canal Pro » (`/api/pro/channel`, qui lit
  `syndic_messages`) : la ligne « Mission assignée » d'un nouvel ordre du module n'y est plus écrite. Le reste ne lit
  jamais la marque (Messagerie > Pro, notification, agenda, acceptation, démarrage, fin). `/api/booking-detail` ouvre le rendez-vous au compte qui a envoyé l'ordre : lecteur
  côté émetteur, laissé tel quel.

**Canal « Professionnels » : règle des messages.** Le module et l'espace Syndic écrivent au même prestataire dans la même
conversation. Un message y reste visible dans le Canal s'il n'est pas écrit par le module, et :

- s'il est recopié du chat d'un rendez-vous (`metadata.booking_id`) : que ce rendez-vous n'est pas celui d'un ordre du
  module (ces recopies n'ont pas la marque ; le rendez-vous est lu dans `ordre_mission.mission_id` de l'ordre) ;
- s'il est rattaché à un ordre (acceptation, démarrage, fin) : que cet ordre n'est pas du module ;
- s'il vient du prestataire sans rattachement (réponse libre, document) : que le dernier événement qui le précède ne
  relève pas du module (règle du dernier contexte). Comptent comme événements les messages côté donneur d'ordre (Syndic
  ou module), les recopies du chat d'un rendez-vous du module, et les suites rattachées, qui portent le contexte de
  leur ordre.

Exemples. La facture envoyée juste après la fin de la mission « Fuite en toiture » du Syndic reste visible, même si un
ordre du module est passé entre-temps. Un devis envoyé juste après l'acceptation d'un ordre du module n'apparaît pas.
Une conversation n'est retirée de la liste que si elle ne porte plus aucun message visible et que tous ses messages ont
été lus.

La règle devine à qui s'adresse un message libre du prestataire ; elle se trompe dans des cas connus, dans les deux sens :

- **Masqué à tort.** Un message libre du prestataire au cabinet, dans une conversation qui ne porte que des ordres du
  module, n'est jamais vu dans l'espace Syndic (la conversation n'y est pas listée). De même tant que le dernier
  événement est du module.
- **Masqué à tort, conversation longue.** La fenêtre est de 80 messages et les marques sont lues sans fenêtre. Exemple :
  ordre du module le 10/01/2026, question du Syndic le 01/06 juste avant la fenêtre, puis 80 messages. Les réponses du
  prestataire en tête de fenêtre sont écartées jusqu'au premier message du Syndic de la fenêtre : le fil affiché commence
  par un message du Syndic, sans les réponses qui le précèdent.
- **Montré à tort.** Un document du prestataire pour l'ordre du module, envoyé juste après une suite d'une mission du
  Syndic (ou après un message du Syndic), reste visible dans le Canal.
- **Plafond des marques.** Au-delà de 5 000 messages du module dans les 50 conversations lues, les marques les plus
  anciennes ne sont pas lues : le doute ferme, sauf une exception. Toutes les conversations sont alors traitées comme
  partagées, une suite rattachée à un ordre absent de la fenêtre est écartée, et un message du prestataire que rien du
  Syndic ne précède dans la fenêtre l'est aussi (avertissement au journal). **Exception : le chat de rendez-vous n'est
  pas couvert.** Une recopie `metadata.booking_id` d'un rendez-vous dont l'ordre du module fait partie des marques non
  lues reste affichée, et peut compter comme contexte du Syndic pour les messages qui la suivent.

**Limites connues, non traitées.**

- Pas de règle en base (RLS) sur la marque. D'après les policies du dépôt (`syndic_missions_access`, `_insert`,
  `_update` : seule condition, le cabinet), **tout membre actif du cabinet**, titulaire ou collaborateur, peut par
  l'API directe et avec son propre jeton : lire un ordre du module ; le modifier ; lui retirer la marque (il réapparaît
  alors dans tous les lecteurs filtrés : missions, assistant, portail copropriétaire, sauvegarde) ; insérer une mission
  qui porte la marque (elle entre dans « Suivi prestataire » du module et n'apparaît pas dans l'espace Syndic). Les
  policies réelles de production n'ont pas été relevées. Suite possible, hors de ce chantier : une policy ou un
  déclencheur qui refuse la marque à l'insertion et à la modification hors clé de service.
- `GET /api/syndic/messages` (ancien canal, non modifié) : sans `artisan_id`, la lecture d'un compte à rôle syndic
  n'est filtrée par aucun cabinet. Les copies « Mission assignée » déjà écrites pour d'anciens ordres du module sont
  donc lisibles au-delà du cabinet tant que cette route reste ainsi. Faille antérieure à ce chantier, signalée à part.
- Recherche de l'assistant : 50 lignes lues pour 10 rendues ; au-delà de 40 ordres du module qui répondent à la
  recherche, la réponse peut compter moins de 10 missions. Le texte du modèle entre échappé dans le filtre de
  recherche existant (`echapperLike`, motif entre guillemets) ; le filtre du module n'y entre pas.
- `metadata.origine` des messages (`conversation_messages`) n'est réservé par aucune route, antérieurement à ce
  chantier : `POST /api/booking-messages` accepte un `metadata` libre, recopié dans la conversation partagée. Un
  participant du rendez-vous peut y écrire `origine = 'administrateur_judiciaire'` : le message est alors masqué au
  Syndic et crée un contexte « module ». Aucune donnée du module ne fuit. Suite possible, hors de ce chantier : retirer
  `recu.origine` dans `metadataMiroir`, au même endroit que `recu.cote`.
- Canal : les 50 conversations sont choisies sur l'activité tenue par la base, que le module fait encore bouger.
- Données déjà sorties, non effacées : réponses de l'assistant gardées dans l'historique, données reçues par le
  fournisseur d'IA, sauvegardes déjà déposées, copies déjà écrites dans `syndic_messages`.
- À confirmer sur une base réelle : un chemin JSON dans un filtre `or` (`metadata->>origine`). La même forme est déjà
  en service depuis le 26/11/2026 dans la messagerie du prestataire (`app/api/pro/messagerie/route.ts`,
  `metadata->>cote.is.null,metadata->>cote.neq.artisan`) : le risque est faible. En cas de refus, le Canal répond 500 :
  la panne est visible, il n'y a pas de fuite.
- Une conversation propre au module supprimerait le partage : chantier à part.

Ce cloisonnement relève de la protection des données par défaut (RGPD, art. 25, paragraphe 2, applicable depuis le
25/05/2018). Le texte n'a pas été relu pour ce chantier et le partage des obligations entre le cabinet et l'éditeur
reste ouvert. Ce n'est pas un avis juridique.

Tests : `tests/lib/syndic-ordres-module-judiciaire.test.ts`, `tests/api/syndic-missions-hors-module.test.ts`,
`tests/api/fixy-syndic-hors-module.test.ts`, `tests/api/syndic-canal-pro-hors-module.test.ts`,
`tests/api/pro-messagerie-ordre-module.test.ts`, `tests/lib/scheduler-sauvegarde-hors-module.test.ts`, ajouts dans
`tests/api/copro-espace.test.ts`, `tests/lib/syndic-livraison-mission.test.ts`, `tests/api/syndic-demandes-valider.test.ts`.

## Lots & copropriétaires : annuler un rattachement (décision du 22/12/2026)

En données réelles, l'écran « Lots & copropriétaires » rattache un lot sans copropriétaire à une personne enregistrée : une
position, sur le compte que la personne tient déjà seule dans le syndicat ou sur un compte créé
(`domain/rattachement-lot.ts`, `db/lots.ts`). Fait par erreur, ce rattachement s'annule sur la ligne du lot
(`domain/annulation-rattachement.ts`, `annulerRattachement`) :

- **Retiré** : la position ; le compte, seulement si ce rattachement l'a créé et qu'aucune autre position ne le porte. La
  personne reste toujours, un compte repris aussi.
- **Annulable** : seulement une position marquée `rattachement: { compteCree }` à sa création. Champ facultatif et non
  indexé, comme `baseDeclaree` : pas de nouvelle version de la base, et l'export le garde. Une position de la reprise des
  fiches, ou rattachée avant cette marque, ne s'annule pas.
- **Trace** : le journal d'activité garde la création et le retrait des deux lignes ; la série du compte retiré n'est
  jamais redonnée.
- **Une transaction** relit toutes les tables, puis refuse ou retire. Le rattachement est désigné par sa position : un
  second onglet est refusé. L'écran ne propose l'action que si la même lecture l'accepte (`lireAnnulationsPossibles`).
- **Motif affiché** (décision du 28/12/2026) : quand l'annulation n'est plus possible, la ligne du lot dit pourquoi, à la
  place du bouton, sous « Annulation impossible » : le motif est celui de la même lecture. Rien pour une position non
  marquée : l'action n'y a jamais été proposée.

Refus dès qu'une donnée a pu s'appuyer sur la position ou sur son compte. Ce qui les référence dans la base locale :

| Donnée | Lien | Refus |
|---|---|---|
| `echeancesAppel` | aucun identifiant : appel écrit (`traitementId`), clé qui contient le lot, exigible le jour de l'entrée ou après | oui, même annulé depuis |
| `traitements` | série du compte, 3e segment du numéro (`segment.450xx.série.0`) | oui |
| `encaissements` | `compteId` | oui |
| `comptesCoproprietaires.reprise` | solde de l'ancienne fiche, s'il n'est pas nul | oui |
| `impayes`, `ecritures` | ancienne fiche du compte (`coproprietaireId`, compte `450-<fiche>`) | oui |
| `courriers` | `personneId`, dans le syndicat ou sans syndicat | oui |
| `documents`, `sinistres`, `procurations`, `presences`, toute autre table | identifiant de la position, du compte, de l'ancienne fiche ou de la personne, à toute profondeur | oui |
| `positions` | autre position sur le même compte | non : le compte reste |
| `identites`, `coproprietaires`, `activityLog` | personne, ancienne fiche, historique | non : gardés |

Une table ajoutée à la base est couverte sans rien écrire (`citationsDesTables` les parcourt toutes), sauf si elle nomme
un compte par sa série, comme `traitements` : ajouter alors son contrôle. Tests : `rattachement-annulation.test.ts`,
`lots-annulation-db.test.ts`, `lots-ecran-reel.test.tsx`, `sauvegarde-base.test.ts`.

## Isolement (« ne pas mélanger »)

Tout le code vit sous quatre racines et n'importe rien du logiciel Syndic :

| Racine | Contenu |
|---|---|
| `app/(commun)/administrateur-judiciaire/` | layout (garde, noindex, CSS) et page |
| `components/administrateur-judiciaire/` | application cliente : `shell/`, `ui/` (primitives), `modules/<section>/` (76 écrans), `data/` (démo), `styles/aj.css` |
| `lib/administrateur-judiciaire/` | `mode.ts`, `store.ts`, `selection.ts`, `db/` (Dexie), `domain/` (délais légaux, fondements, actes, Fixy, imports…) |
| `tests/administrateur-judiciaire/` | tests vitest (oracle, correctifs, base locale) |

Points de contact avec le reste du site (additifs) : `components/common/ConditionalLayout.tsx` (pas d'en-tête/pied
public), `next.config.ts` (réécritures `/fr` `/pt`, en-têtes noindex), dépendances `dexie` et `fake-indexeddb` (dev).

La feuille de style de la maquette est **scopée sous `#aj-root`** et commence par une neutralisation
(`all: revert`) des styles globaux du site (reset Tailwind, `globals.css`) : la maquette reposait sur les styles
par défaut du navigateur.

## Mettre à jour le design (nouvelle version de la maquette)

1. Régénérer polices, avatars et CSS :
   `node scripts/administrateur-judiciaire/extraire-maquette.mjs "<chemin>/VitFix Syndic Judiciaire vX.html"`
2. Porter les écrans modifiés (le code de la maquette est compilé : le décompiler, cf. outils de vérification).
3. Vérifier la fidélité (captures, interactions, scénarios) puis relancer les tests.

## Vérification

La fidélité a été contrôlée automatiquement contre la maquette d'origine :

- **Rendu** : 76 écrans capturés (Playwright, 1440 px et 390 px) et comparés au pixel, au texte et à la structure DOM
  près — 76/76 identiques (écart 0,00 %) dans les deux largeurs.
- **Interactions** : chaque élément cliquable de chaque écran (816 clics, contexte neuf à chaque clic) — même modale,
  mêmes notifications, même navigation, même écran résultant.
- **Données réelles** : scénario complet (bascule en mode réel, création de copropriété, import de la liste des
  copropriétaires, import d'un relevé bancaire avec rapprochement, ajout de prestataire, fiches 360, restauration
  de la démo) — 23 captures identiques.
- **Logique métier** : tests « oracle » — les fonctions de la maquette d'origine ont été exécutées sur des milliers
  de cas ; leurs résultats sont figés dans `tests/administrateur-judiciaire/fixtures/*.json` et rejoués sur le code
  porté (délais légaux, fondements, actes, Fixy, imports CSV, base locale).

Lancer les tests : `npx vitest run tests/administrateur-judiciaire`. Les tests de dates importent
`./fuseau-paris` (fuseau de référence Europe/Paris, indépendant du poste).

### Rejouer la comparaison avec la maquette

Outils dans `scripts/administrateur-judiciaire/verification/` (Playwright, `npx playwright install chromium` une fois) :

```bash
node scripts/administrateur-judiciaire/verification/serve-maquette.mjs "<chemin>/VitFix Syndic Judiciaire v0_13_1.html"
```

Puis, avec le site en développement sur `http://localhost:3001` (utiliser `localhost`, pas `127.0.0.1`) :

| Commande | Rôle |
|---|---|
| `capture.mjs <url> <dossier> ["routes"] [390]` | capture pleine page + texte + structure DOM de chaque écran (`routes.json`) |
| `compare.mjs <réf> <candidat>` | écart pixels, texte et DOM par écran (images de différence dans `<candidat>/_diff`) |
| `explore.mjs <url> <dossier> ["routes"] [max-clics]` | clique chaque élément interactif sur une page neuve et enregistre l'effet |
| `compare-interactions.mjs <réf> <candidat>` | compare les explorations clic par clic |
| `scenario.mjs <scenario.json> <dossier>` | joue un scénario identique sur les deux applications (`URL_MAQUETTE`, `URL_PORTAGE`) — ex. `scenario-donnees-reelles.json` |

Sous Windows, le serveur de développement Turbopack échoue sur les polices Google du site : lancer
`next dev --webpack` ; le CSP du site interdit alors `eval` en développement, d'où l'option `bypassCSP` des outils.
Les écarts attendus après les correctifs listés plus bas n'apparaissent que dans des cas d'erreur (non couverts
par ces outils).

## Écarts volontaires avec la maquette

La maquette est reproduite fidèlement, y compris ses simulations (toasts « Simulation »), ses chiffres de démonstration
codés en dur et ses onglets non branchés. Seuls des **défauts fonctionnels invisibles en usage normal** ont été
corrigés, chacun avec un test de régression (`tests/administrateur-judiciaire/correctifs-*.test.ts(x)`) :

| Domaine | Défaut de la maquette | Correctif |
|---|---|---|
| Modales | Le focus sautait sur « Fermer » à chaque frappe (saisie au clavier impossible dans les formulaires rapides) | Focus pris seulement à l'ouverture ; piège Tab recalculé à chaque Tab |
| Modales | Deux modales empilées : Échap fermait les deux et la page restait bloquée sans défilement | Pile de modales : Échap ferme celle du dessus ; verrou de défilement compté |
| Formulaires rapides | Double clic sur « Enregistrer » = double écriture | Garde de soumission par formulaire |
| Navigation | `#constructor`, `#__proto__`… faisaient planter l'écran | Registre sans prototype |
| Base locale | Imports concurrents en double ; démo partielle définitive si le chargement était interrompu ; écritures de relevé invisibles après interruption | Sérialisation, transaction unique, état resynchronisé |
| Dates | Années > 9999 (ordonnance, durée, prorogation, avis de mutation) : exception pendant le rendu | Bornes de saisie ; mêmes messages d'erreur existants |
| Fixy | Réponse impossible (TypeError) pour une copropriété sans mandat ; double création de mandat ; dictée vocale non nettoyée | Garde, verrou, nettoyage |
| Écrans | Doubles clics (import, imputation, étape de recouvrement) ; échec d'écriture silencieux (prestataires) ; identifiant de mission en collision | Verrous, toast « Enregistrement impossible », identifiant unique |
| Accessibilité clavier | Éléments cliquables utilisables seulement à la souris : lignes de liste et liens « Voir tout → » / « Voir les ordonnances → » du tableau de bord, jours du calendrier de réservation | Rôle, `tabIndex` et activation par Entrée ou Espace (attributs seulement, voir ci-dessous) |

Changements visibles uniquement dans ces cas d'erreur : Échap ne ferme plus que la modale du dessus ; un toast
« Enregistrement impossible » en cas d'échec d'écriture d'un prestataire.

### Attributs DOM ajoutés (accessibilité, règle SonarCloud S1082)

Ces attributs n'existent pas dans la maquette ; balises, classes, textes et styles sont inchangés
(tests : `tests/administrateur-judiciaire/correctifs-clavier.test.tsx`).

| Élément | Attributs ajoutés |
|---|---|
| Tableau de bord : lignes « Échéances prioritaires » et « État des mandats » (`.list-row`) ; lignes de liste de l'écran générique | `role="button"`, `tabindex="0"` |
| Tableau de bord : liens « Voir tout → » et « Voir les ordonnances → » (`<a>` sans `href`) | `role="link"`, `tabindex="0"` |
| Réservation des espaces communs : jours du mois (`.day`, déjà `role="button"`) | `tabindex="0"` |
| Planning : cases vides de la grille (`.week-cell`), raccourci à la souris du bouton « Ajouter » (même formulaire) | `aria-hidden="true"` |
| Fond des modales (`.modal-backdrop`) et panneau de la palette de commandes (`.cmdk-panel`) | `role="presentation"` |

Effet sur la comparaison avec la maquette (section « Vérification ») :

- `capture.mjs` / `compare.mjs` comparent les pixels, le texte et la structure (balises et classes) : ces attributs
  n'y entrent pas.
- `explore.mjs` clique les éléments de son sélecteur (`button`, `[role="button"]`, `.list-row`…) : la liste est la
  même, les `role="button"` ajoutés portant sur des `.list-row` déjà explorées ; `role="link"`, `role="presentation"`
  et `aria-hidden` sont hors sélecteur.
- Une comparaison du DOM attribut par attribut relèverait ces attributs : écart attendu.

Changement visible au clavier seulement : ces éléments entrent dans l'ordre de tabulation et affichent l'anneau de
focus de la maquette (`:focus-visible`) ; Entrée ou Espace a l'effet du clic. Rien ne change à la souris.

### Changements demandés par le propriétaire du produit

| Écran | Changement | Référence |
|---|---|---|
| Ordres de service | « Envoyer au prestataire » (en-tête et chaque intervention), fenêtre d'envoi réel (prestataire Vitfix du cabinet, date du jour réel, note), pastille « Vitfix · statut » et « Suivi prestataire » sous la carte (statut, étapes, fil, documents devis / rapport / facture, réponse). Les autres actions de l'écran restent simulées ; statut de l'écran inchangé (démonstration). | Demande de Frédéric (« relie administrateur judiciaire à la boucle »), octobre 2026 ; `tests/administrateur-judiciaire/ordres-service-vitfix.test.tsx` |
| Fixy | Deux onglets, comme Tempo : « Assistant » (ouvert par défaut) = page d'accueil de Fixy, agent secrétaire, reprise de la maquette `VitFix_Syndic_Judiciaire_13_M1` (conversation « Fixy — Assistant du mandat », réponses de démonstration comme Tempo, Max et Léa) ; « Tableau » = l'écran Fixy de la v0.13.1 (veille, demande, courriel, ordonnance, notes, données réelles), inchangé. Une fois ouvert, le Tableau reste monté (masqué sous l'onglet Assistant) : comme celui de Tempo, il garde son état d'un onglet à l'autre. Statut de l'écran inchangé : « Données réelles ». | Demande de Frédéric, octobre 2026 ; `tests/administrateur-judiciaire/fixy-onglets.test.tsx` |

Effet sur la comparaison avec la maquette v0.13.1 : l'écran `fixy` diffère (puces, onglet Assistant ouvert par
défaut). Son onglet Tableau, une fois la barre des puces retirée et son conteneur déballé, est identique à l'écran
`fixy` de la v0.13.1 (pixels, texte et structure, en mode démo comme en mode réel). Dans le scénario
`scenario-donnees-reelles.json`, l'étape `{"clic":"Tableau"}` qui suit `{"aller":"fixy"}` ouvre le Tableau du portage
et échoue côté maquette (bouton absent) ; la capture `16-fixy` diffère donc de la seule ligne des puces
(« Assistant », « Tableau »).

## Défauts de la maquette conservés, en attente de décision

Ils changent un comportement visible ; ils ne seront corrigés qu'avec l'accord du propriétaire du produit :

1. En mode réel, plusieurs écrans visent une copropriété de démo par défaut (`VM`, `CV`, `TL`, `LM`) : écran vide tant
   qu'on ne resélectionne pas la copropriété (Banque, Reprise, Dossier juridictionnel…).
2. Deux copropriétés aux mêmes initiales reçoivent le même code.
3. Les règles « accomplies » de démonstration s'appliquent en mode réel aux codes LM/CV/TL/VM.
4. Fixy et Dossier du juge gardent le résultat précédent après une nouvelle analyse / un changement de copropriété.
5. Redressement affiche « NaN % » quand le budget vaut 0.
6. L'import de relevé bancaire n'accepte que l'UTF-8 (exports Windows-1252 fréquents).
7. L'échec de la bascule démo ↔ réel n'est pas signalé.

## Assistant IA : pseudonymes posés dans le navigateur

Décision du 18/12/2026 : le serveur VitFix ne doit plus voir les noms des personnes. Avant tout envoi aux routes d'IA
du module (`/api/administrateur-judiciaire/agent` et `/outils`), le navigateur remplace les noms par des pseudonymes
(« Copropriétaire 1 », « Prestataire 2 », « Personne 3 ») et les remet dans la réponse affichée. Deux changements à
l'écran, textes validés par le référent métier le 28/12/2026 : la fenêtre « Avant d'envoyer à l'IA », qui demande à la
personne si des mots douteux sont des noms (décision du 23/12/2026), et le message d'un envoi refusé. Dans la page d'un
agent, la question refusée revient dans le champ ; le tour reste affiché mais n'est pas renvoyé avec les questions
suivantes.

| Étape | Fichier |
|---|---|
| Lecture de tous les noms de la base locale (copropriétaires, identités, prestataires et leurs contacts, magistrat et administrateurs du mandat, parties d'un sinistre, payeurs des relevés…), gardée en mémoire tant qu'aucune table lue n'a changé | `lib/administrateur-judiciaire/db/noms-connus.ts` |
| Remplacement des formes sûres d'un nom, et rétablissement (fonctions pures) | `lib/administrateur-judiciaire/ia/pseudonymes.ts` |
| Contrôle final : relit tout ce qui partirait et signale ce qui ressemble encore à un nom connu (fonction pure, écrite sans rien partager avec le remplacement) | `lib/administrateur-judiciaire/ia/controle-envoi.ts` |
| Listes de mots qui ne désignent personne à eux seuls (185 prénoms courants, 122 mots de métier, 68 mots-outils) | `lib/administrateur-judiciaire/ia/mots-courants.ts` |
| Seul point d'envoi : nom neutre pour le fichier d'une pièce, adresses e-mail masquées, pseudonymes, corps écrit une seule fois, contrôle final de ce corps, question à la personne s'il ne reste que des mots douteux (sinon refus), marqueur `pseudonymes: 1` | `lib/administrateur-judiciaire/ia/envoi-ia.ts` |
| Fenêtre « Avant d'envoyer à l'IA », une seule pour tout le module, montée dans la coquille autour de l'écran ; `useConfirmerNoms()` la rend aux écrans, qui la passent à `posterIA` | `components/administrateur-judiciaire/ia/ConfirmationNoms.tsx`, `components/administrateur-judiciaire/ia/FenetreNomsDouteux.tsx` |
| Contrôle du serveur : marqueur obligatoire, champs de nom du contexte au format d'un pseudonyme ; sinon 400, sans appel au modèle | `lib/administrateur-judiciaire/ia/format-pseudonymes.ts` |

### Conception : « demander si doute » (décisions du 19/12/2026 et du 23/12/2026)

Trois tours de correction n'avaient pas convergé : chaque règle qui rattrapait une forme de nom (mot seul avec une
majuscule, nom sans sa forme juridique, mots reliés par une virgule) abîmait du texte ordinaire ailleurs. Le
remplacement ne touche donc plus qu'aux formes qui ne peuvent presque jamais être un texte ordinaire, et un contrôle
final relit tout ce qui partirait. La décision du 19/12/2026 refusait l'envoi dès qu'il restait un doute : environ une
phrase ordinaire sur trois avec quarante noms courants, dix-huit phrases de devis sur vingt avec deux cents noms (L14),
parce que la base lue est celle de tout le cabinet. Décision du 23/12/2026 : quand il ne reste que des mots douteux,
l'envoi n'est plus refusé. Une fenêtre demande à la personne, pour chaque mot, « C'est un nom » (il part sous
pseudonyme) ou « Mot ordinaire » (il part tel qu'il est écrit) ; rien ne part avant ce choix. Un nom complet encore
lisible, un échec technique et un écran sans fenêtre restent des refus. Le remplacement ne devine toujours pas : un mot
douteux n'est réécrit que si la personne l'a tranché « C'est un nom ». Il reste des faux remplacements, écrits en L15
et non mesurés en usage réel : deux mots courants qui forment à eux deux le nom complet d'une fiche ; une rue qui porte
le nom complet d'une personne ; une fonction absente de la liste écrite avec une majuscule après une civilité ; un
prestataire d'un seul mot qui est aussi un mot ordinaire, écrit comme sa fiche au milieu d'une phrase (prestataire
« Total » : « Le montant Total des charges » devient « Le montant Prestataire 1 des charges ») ; un mot ordinaire que la
personne tranche « C'est un nom », ou qu'elle ne peut trancher qu'ainsi (deux mots d'un même nom).

**Ce qui est remplacé (formes sûres).** Dans toute casse, accents, ligatures et caractères invisibles normalisés (le
texte envoyé est lui aussi normalisé, L15) :

- le nom complet d'une fiche, s'il a au moins deux mots, dans l'ordre enregistré ou dans un autre ordre de ses mots,
  ses mots reliés par une espace, un trait d'union, un tiret bas, une apostrophe ou un point collé (« Ondine
  Kervaliec », « KERVALIEC Ondine », « ondine_kervaliec », « ondine.kervaliec ») ; une initiale intercalée peut manquer
  (« Jean Duffour » pour « Jean P. Duffour ») ; un sigle se lit avec ou sans ses points (« A.B.C. Plomberie », « ABC
  Plomberie ») ;
- une civilité suivie d'un nom (« Mme Kervaliec », « M. Le ») : la civilité désigne une personne, que le nom soit dans
  la base ou non. Pas une fonction d'une liste d'environ quatre-vingts (« M. Le Président », « Mme la Maire »,
  « Monsieur L'Huissier », « Madame La Gestionnaire ») citée après un article, ni un repère après la lettre « M »
  (« Bâtiment M Escalier B »). Une fonction absente de cette liste, écrite avec une majuscule après une civilité, est
  remplacée comme un nom (L15) ;
- la raison sociale d'un prestataire, avec sa forme juridique, ou sans elle s'il lui reste au moins deux mots hors
  particules dont un qui n'est pas un mot de métier (« Atelier Brumaire », « Kerdraon et Fils ») ;
- un prestataire enregistré sous un seul mot (« EDF », « Kone », « Veolia »), quand il est écrit exactement comme dans
  sa fiche (casse et accents), collé à rien et au milieu d'une phrase (« Appeler Kone demain ») : c'est sa raison
  sociale entière. En tête de texte, de ligne ou de phrase, après « : » ou un tiret, et dans une suite d'au moins deux
  mots en capitales, ce peut être un mot ordinaire (« Total HT : 3 330,00 € », « TOTAL TTC 3 663,00 € », « Orange vif
  pour la porte du hall ») : il n'est pas remplacé et une question est posée (23/12/2026 ; avant, ces lignes partaient
  réécrites). Sous une autre casse (« edf », « KONE »), de même. Il n'est jamais remplacé s'il
  est un mot de métier, un prénom courant ou un mot-outil des listes, un mot d'un nom protégé (« Horizon » de
  « Résidence Horizon ») ou un mot du nom d'une personne de la base (prestataire « Martin » et copropriétaire « Nathalie
  Martin » : « Martin a payé » n'est pas réécrit, une question est posée), ni après une civilité (« Mme Moulin » est une
  personne). Il n'est pas remplacé non plus quand un payeur, un bénéficiaire ou la partie d'un sinistre porte ce
  mot, même si c'est sans doute la même entreprise (« KONE SA », « TOTAL ENERGIES ») : une question est posée (reprise n° 5
  du 23/12/2026 ; la reprise n° 4 le remplaçait, et réécrivait ainsi « Total HT » avec un payeur « TOTAL SA »). Un mot de métier ou un mot-outil (prestataire « Confort », « Plus ») n'est ni remplacé ni
  demandé : il part (L7). Un mot ordinaire absent de ces listes reste remplacé quand il est écrit comme la fiche, au
  milieu d'une phrase (L15) ;
- le libellé entier d'une source secondaire (payeur d'un relevé, libellé de couple « M. OU MME FALHUN CORENTIN », SCI
  avec sa forme juridique), et ses deux mots dans l'un ou l'autre ordre ;
- un champ de nom du contexte, en entier, et un nom affiché par l'écran (`nomsEcran`) ;
- une adresse e-mail, masquée par un jeton (elle porte souvent le nom) ;
- une graphie que la personne a tranchée « C'est un nom » dans la fenêtre, à chaque endroit du corps où elle a été
  signalée : elle est remplacée comme le mot qui suit une civilité (« M. Petit »), par le pseudonyme de la fiche si une
  seule fiche porte ce mot (pour une graphie qu'aucune partie de nom ne couvre, si une seule fiche porte tous ses mots :
  prestataire d'un seul mot, « Kone passe jeudi. Appeler Kone demain. » part « Prestataire 1 passe jeudi. Appeler
  Prestataire 1 demain. » ; initiales, « JP Thomas » pour « J.P.Thomas » ; reprise du contrôle adverse du 23/12/2026,
  m-5), sinon par la liste des pseudonymes possibles (« Copropriétaire 1 ou Copropriétaire 2 »), et
  par « Personne N » pour un mot porté seulement par une source lue par son nom complet ou par un nom d'écran (choix C2
  du 23/12/2026).

Ne sont pas remplacés dans un texte, par choix : un mot seul du nom (nom de famille, prénom), même avec sa majuscule ;
un nom d'un seul mot qui n'est pas celui d'un prestataire (payeur « TOTAL ») ou qui n'est pas écrit comme dans sa
fiche ; une raison sociale faite de mots de métier, citée sans sa forme juridique (« sécurité incendie » pour « Sécurité Incendie
SAS ») ; un libellé sans aucun mot propre (contact « Service dépannage ») ; un ordre inverse qui s'ouvre par une
particule (« Le Minh » pour « Minh Le ») ; un prestataire sans sa forme juridique quand il ne lui reste qu'un mot hors
particules (« Le Goffic ») ; une personne morale qui n'est pas un prestataire sans sa forme juridique ; les mots d'un
nom reliés par une virgule, une barre, « & », « + » ou un retour à la ligne. Selon le cas, ces formes font poser une
question ou partent comme du texte ordinaire (ci-dessous et L7).

Un nom protégé de plusieurs mots (copropriété, tribunal) est mis à l'abri avant tout remplacement : « Résidence Armel
Moulin » reste entière quand « Armel Moulin » est aussi un copropriétaire.

**Ce qui est demandé (contrôle final).** Le corps de l'envoi est écrit une seule fois (`JSON.stringify`), et c'est ce texte,
relu, qui est contrôlé puis posté. Toutes les chaînes et toutes les clés d'objet sont lues : question, historique,
contexte, courriel, devis collé, résolutions et contexte du projet de PV, nom des copropriétés (`copropriete`,
`coproprietes[].nom`) et tout autre champ d'une copropriété sauf son adresse. `agent` et `tache` doivent être ceux des
deux routes, `dateDuJour` une date, `fichier` une adresse de données sans paramètre (`data:application/pdf;base64,…`),
`nomFichier` le nom neutre ou rien, sinon rien ne part. Une valeur imbriquée sur plus de cinquante niveaux n'est pas
lue : l'envoi est refusé. Ne sont pas lus : le contenu de la pièce d'une facture et l'adresse des copropriétés (L3, L5) ; les
noms de champ écrits par le code (`CLES_DU_CODE` : « lu », « mode », « note », « dateDuJour »…), qui ne sont pas des
textes — un copropriétaire nommé « Lu » ou « Mode » ferait sinon poser une question à chaque envoi. Toute autre clé
est lue.

Personnes citées (reprise n° 4 du 23/12/2026). L'étape 3 du remplacement s'arrête à la première lettre qu'elle ne lit
pas : « Mme Tr&eacute;guidel » devenait « Personne 1&eacute;guidel », où le contrôle ne lisait plus le nom. Le
remplacement rend donc au contrôle, par une fermeture qui n'est jamais sérialisée (`citees`), ce qui était écrit à la
place de chaque « Personne N » posé sur une personne citée avec sa civilité. Le contrôle relit le texte avec cet écrit
quand, seul, il ne bloque pas (« Mme Tr », « Mme Velasque ») : le nom encodé ou coupé se relit en entier et devient un
doute. Ce qui part n'est pas changé, et aucune règle de remplacement n'est ajoutée ; un écrit qui bloque seul (« Mme
Martin » dans une base où « Martin » est très porté) reste sous son pseudonyme. Dans la fenêtre, la ligne montre le nom
relu (« Treguidel », sans son accent) ; « C'est un nom » fait refuser l'envoi, le texte encodé ne pouvant pas être
récrit (choix C5) ; « Mot ordinaire » le laisse partir tel qu'il est écrit, avec la fin du nom (« Personne
1&eacute;guidel », L7).

Chaque texte est lu sous plusieurs lectures, et un nom vu dans une seule suffit à refuser : texte brut et texte décodé
jusqu'au bout (octets « %20 » d'une adresse web et « =C3=A9 » d'un texte de courriel, lus en UTF-8 ou, à défaut, en
Latin-1 : « =E9 », « %E9 » ; entités HTML avec ou sans point-virgule, avec ou sans zéros de tête, chevrons « &lt; »
compris ; « \n », « \x4B », « %u004B », « \u004B » (quatre chiffres exactement) « \u{4B} », « \U0000004B » et octets en octal (« \303\251 ») écrits en clair ; entité encodée plusieurs fois (« &amp;amp;#233; ») ; « &lstrok; », « &eogon; », « &eth; », « &thorn; » ;
texte UTF-8 mal décodé, « TrÃ©guidel » ; accent posé à côté de sa lettre par un PDF, « Tre´guidel » ; cinq passes au
plus) ; balises (aussi « <?…?> », les bornes « <![CDATA[ » et « ]]> », « < /b> ») et commentaires HTML retirés, remplacés par une espace, ou gardés ; points entre deux lettres gardés ou retirés ; mot
coupé en fin de ligne recollé. Chaque lecture est réduite à une suite de mots repliés (minuscules, sans accents, « œ », « æ », « ł », « ø », « đ », « ð », « þ » dépliés), une
fois en coupant un mot collé à sa majuscule (« FactureKervaliec »), une fois sans le couper (« KErvaliec »,
« McDonald »), et les morceaux voisins d'un mot collé sont recollés (« FactureMcDonald »). Il y a doute, avant tout
appel réseau, s'il reste (ci-dessous, « bloquer » veut dire faire naître ce doute) :

- un mot qui désigne à lui seul quelqu'un de la base. Pour une personne (copropriétaire, contact, artisan enregistré
  sans forme juridique) : tout mot de son nom qui n'est ni un prénom courant ni un mot neutre, même si c'est un mot de
  métier (« Charpentier », « Conseil », « Jardin »), et le mot d'un lot écrit dans la fiche (« Paul Martin - LOT 12 » :
  « Relancer le lot 4 » fait poser une question ; l'exception de la reprise n° 5 est retirée le 23/12/2026, elle
  laissait partir « Lot » porté comme nom) ; son nom de famille même s'il est un prénom courant, quand la fiche le
  montre par ses capitales
  (« MARTIN Paul »), à condition que rien d'autre n'y fasse douter (reprise n° 5), ou par sa place dans une fiche
  « Prénom Nom » nue : le dernier de ses
  deux mots pleins (« Martin » de « Nathalie Martin », « Simon » de « Michel Simon » ; l'autre prénom ne bloque pas
  seul, point P1-e). Une mention ou une fonction écrite dans la fiche (`MENTIONS_DE_FICHE` : mots d'un lot, fonctions,
  mesures de protection « tutelle », « curatelle », « tuteur », « mineur », succession et indivision « héritier »,
  « ayant droit », « indivisaire », « usufruitier », « décédé », parenté « conjoint », « enfant », locaux « parking »,
  « cave », « garage », au singulier comme au pluriel ; un mot composé qui en porte une, « Nu-propriétaire »,
  « Co-indivisaire », en est une tout entier) n'est jamais lue comme le nom de famille (« Mme Martin BAT A », « M. Martin
  SYNDIC », « Martin USUFRUITIER », « Martin CURATELLE », « Thomas héritière », « Martin PARKING » : « Martin »
  bloque ; 23/12/2026, liste élargie après le contrôle adverse du même jour). La liste est close : un autre mot après
  le prénom est lu comme le nom de famille (L7). Une civilité en tête, même celle d'un couple (« M. et Mme Nathalie Martin », « M./Mme », « Mme & M. »),
  « Succession » en tête, une initiale ou une particule placée avant le nom de famille (« Paul A. Martin », « Pierre de
  Kerlan ») et un prénom composé à trait d'union (« Jean-Pierre Martin ») n'y changent rien. Une initiale a un point
  après chaque lettre sauf la dernière (« P. », « J.-P. », « J.P ») : une civilité ou une initiale collée au nom
  (« M.MARTIN PAUL », « J.P.MARTIN Paul ») n'en est pas une (reprise n° 5). Le sigle que forment des initiales collées
  (« JP » de « J.P.Martin », « AB » de « A.B.Thomas ») ne compte pas comme un mot plein, et un mot de deux lettres en
  capitales à côté d'un prénom courant (« JP Martin », « Martin JP ») ne montre pas sûrement le nom de famille : tous
  les prénoms bloquent (23/12/2026). Conséquence de la lecture « Prénom Nom » :
  une fiche de couple ou de succession saisie « Nom Prénom » sans capitales ni virgule (« M. et Mme Martin Paul »,
  « Succession Martin Paul ») se lit comme si « Paul » était le nom de famille : « Martin », cité seul, part (L7). Dès que la fiche ne
  montre pas sûrement son nom de famille — tout en capitales (« MARTIN NATHALIE »), virgule (« Martin, Nathalie »),
  parenthèse ou chiffre (« Nathalie Martin (indivision) », « Martin Paul - lot 12 »), mot ou mention après le nom
  (« Paul Martin et son épouse »), plus de deux mots pleins (« Martin Paul et Marie »), et cela même si un mot de la
  fiche est en capitales (« Paul Martin - LOT 12 », « Paul Martin (USUFRUITIER) », « Nathalie Martin née KERVALIEC »,
  « Paul MARTIN et Marie Thomas » ; reprise n° 5 : avant, la majuscule voisine levait le doute et « Martin » ou
  « Thomas » partaient), initiale ou particule en fin de fiche, jugée avant les capitales (« MARTIN P. », « Martin J.-P. », « Thomas de »,
  « MARTIN Paul P. » : rien ne dit si le mot
  plein est le prénom ou le nom de famille ; seul un nom de famille neutre répandu, « Le », « La », « Do », « Da », « Du »,
  « Di », garde la règle des deux mots), « Indivision » ou « Consorts » en tête (plusieurs familles peuvent s'y
  trouver) — tous ses prénoms courants bloquent seuls. Pour une société (forme juridique, ou prestataire dont le
  nom porte un mot de métier ; « sa » et « ei » ne font une société qu'en capitales, ou en tête ou en fin de nom ; dans une fiche tout en capitales, en tête ou en fin de nom seulement : « KERVALIEC YANN ET SA FILLE » est une personne) : son seul mot propre (« Brumaire » d'« Atelier Brumaire SARL »), ou son nom s'il n'a
  qu'un mot (« EDF »). Le mot est aussi reconnu au pluriel (« les Kervaliecs ») et précédé d'une lettre collée
  (« okervaliec ») ;
- deux mots voisins d'un même nom, dans n'importe quel ordre, même si aucun ne bloque seul : deux mots pleins (« net
  hall ») ; le seul mot plein d'un nom et n'importe lequel de ses autres mots (« Anne Le ») ; un prénom et le mot neutre
  qui peut être le nom de famille, c'est-à-dire le dernier mot du nom, ou le premier s'il n'est pas la particule d'un
  mot propre (« Pierre Le », « Jean Le » pour « Jean-Pierre Le » ; pas « pierre de » pour « Pierre de Kerlan ») ; un mot
  propre d'une société et un de ses mots de métier (« Hall Propreté »). Le passage signalé s'étend aux mots voisins du
  même nom, jusqu'à six de chaque côté, sans franchir un nom protégé ; un mot qui n'est pas plein n'y entre que devant
  un mot plein (« Anne, Sophie, Le, Galloudec » pour le payeur « MME LE GALLOUDEC ANNE SOPHIE » : un seul passage, qui
  part en entier sous pseudonyme ; contrôle adverse du 23/12/2026) ;
- pour une personne dont le nom de famille n'est fait que de mots neutres (« Awen Le Dû », « Paul De Vos », « Paul Le
  Dû-Kerbrat », « Awen Le Dû - LOT 12 », les deux noms de « M. Le Dû et Mme Le Bien » ou de « KERBRAT Yann - LE DÛ
  Marie »), ces mots à la suite quand le second porte une majuscule (« Le Dû conteste », « LE DU » ; « réclamer le dû »,
  « Le dû est de 300 € » partent, sauf pour « M. et Mme Le Dû », dont c'est le nom complet : L15) ; seuls, une ligne à
  deux boutons, comme « Le Goff » (relecture du 26/12/2026 : avec « C'est un nom » seul, « UN DES LOTS » était récrit
  pour « Kerbrat Anne (l'un des héritiers) ») ; avec un autre mot du nom, « Awen Le Dû » de « Awen Le Dû et son
  épouse », une suite ; pas les mots des mentions reconnues (« gérante de la boutique », « par son fils ») ; pas « LE DÛ
  Awen », où « Awen », absent de la liste des prénoms, peut être le nom de famille : « Relancer Le Dû. » part (L7),
  comme pour « Paul Le Dû chargé de mission », où un mot inconnu suit le nom, et comme « Relancer De Sá. » pour « Maria
  De Sá » ;
- le nom de famille « particule et mot propre » d'une fiche (« Le Goff » de « Yann Le Goff » ou de « LE GOFF YANN »), écrit
  avec une majuscule ou un trait : une seule ligne (décision du 25/12/2026), pour toutes les fiches qui l'écrivent ;
  « Goff » seul ailleurs garde la sienne ; « de Sousa », particule en minuscules, quand une autre fiche s'appelle
  « Sousa » : la ligne « Sousa », pour les deux fiches (« de » peut être la préposition) ;
- plusieurs mots d'un même nom collés (« ondinekervaliec ») ;
- un mot qui bloque seul, écrit en deux à quatre morceaux voisins (« Le Goff », « LE GOFF », « Le-Goff », « le-goff »
  pour « Legoff » ; « L'Hostis » ; « Lozac'h » ; « De La Fontaine » ; « Mc Donald » ; « Ker/valiec » ; « Kerva », retour à
  la ligne, « liec »), ou épelé lettre à lettre (« K e r v… », « K-e-r-v… »). Il faut un indice qui distingue ces
  morceaux d'un texte ordinaire : un morceau écrit avec une majuscule ailleurs qu'en début de phrase, ou un séparateur
  qui n'est pas une simple espace (trait d'union, apostrophe, barre, point, retour à la ligne, espace insécable). Pour
  des lettres seules : quatre lettres au moins ou le même indice, et jamais de virgule entre elles (« bâtiments A, B,
  C » n'est pas une épellation). Des morceaux qui sont tous des mots-outils ne comptent pas (« si mon » n'est pas
  « Simon »). Sans indice, les morceaux partent : « la porte du garage » avec un « Laporte », « le maire » avec un
  « Lemaire », « du bois » avec un « Dubois », « le grand livre » avec un « Legrand » ne sont plus refusés (reprise n° 3
  du 23/12/2026, mesure au point P1-j) — et « le goff », en minuscules, part aussi (L1) ;
- le nom entier d'une fiche, mot à mot.

Ne bloquent pas seuls : les particules et articles, les formes juridiques, les civilités, les mots-outils, un mot de
métier dans le nom d'une société, un prénom courant qui n'est pas le nom de famille de sa fiche (L7), et un nom protégé
cité en entier (copropriété avec ou sans « Résidence », ville, tribunal). Un nom de famille qui est lui-même un seul mot
neutre (« Le », « Du ») ne bloque que par la règle des deux mots. Le prénom courant d'un payeur de relevé rattaché à un
copropriétaire (« M MORLAIX PIERRE ») ne fait pas bloquer « pierre ».

**La fenêtre « Avant d'envoyer à l'IA »** (décision du 23/12/2026 ; `ConfirmationNoms.tsx`, `FenetreNomsDouteux.tsx`).
Quand le contrôle ne trouve que des doutes, `posterIA` appelle la fenêtre (`confirmer`) et attend. Une ligne par
graphie exacte écrite (casse et accents compris : « petit », « Petit » et « PETIT » font trois lignes, choix C1), dans
l'ordre : ce qui vient d'être écrit, plus haut dans la discussion, texte de la base joint à la question. Une graphie dont
chaque endroit chevauche un endroit d'une suite plus longue (deux mots d'un même nom) n'a pas sa ligne : la ligne de la
suite la couvre et son choix vaut pour elle (reprise du contrôle adverse du 23/12/2026, m-3 : « Relance KERVALIEC,
Ondine » fait une ligne, « KERVALIEC, Ondine », et non plus trois ; une graphie citée aussi ailleurs garde la sienne).
Une ligne qui accepte « Mot ordinaire » n'en couvre aucune autre (décision du 25/12/2026) : un mot écrit ailleurs, jamais
montré, partait avec elle (« Martineau a appelé pour le dossierMartin. », « Rappeler La Marche pour le dossierMarche
demain. »). Un même passage peut donc faire plusieurs lignes, affichage en double accepté : trois pour « OndineKervaliec
a appelé. », deux pour « Rappeler La Marche demain. » (« La Marche », lu « Lamarche », et « Marche »). Chaque ligne montre
la graphie telle qu'elle est écrite dans le texte qui partirait, l'endroit d'où elle vient si la personne ne vient pas
de l'écrire, jusqu'à trois passages (quatre mots de part et d'autre, sans signe isolé laissé par la coupe en tête ni en
fin, m-4), puis « et N autres endroits » ; en second, ce qui a été lu : pour un nom lu en recollant des morceaux, le nom
lu (« Le Goff » (lu comme « Legoff »)), pour un nom écrit avec une balise, une entité ou un octet encodé, sa lecture
(« `Anne-Sophie<br>Le Galloudec` » (lu comme « Anne-Sophie Le Galloudec »)). Deux boutons, « C'est un nom » et « Mot
ordinaire », aucun choisi d'avance. Pour deux mots d'un même nom (règle `suite` : « KERVALIEC, Ondine », « Jean-Pierre »
pour « Jean-Pierre Duffour »), « C'est un nom » seul, avec la phrase « Deux mots d'un même nom de la base : ils partiront
sous pseudonyme. » (choix C3) ; « Le Dû » cité seul fait exception, il a les deux boutons (plus haut). Si l'un des deux est déjà tranché « Mot ordinaire » (« lot » de « Garnier, lot 7 » avec
« GARNIER THIERRY - LOT 7 ») et que l'autre bloque seul, il n'y a plus de suite : l'autre a sa ligne, avec les deux boutons,
et le mot ordinaire ne change pas ; si la suite avait déjà été tranchée « C'est un nom » dans la discussion, l'autre garde
cette réponse tant qu'il n'est écrit que dans la suite (`avecSuitesTranchees`). La fenêtre ne s'ouvre pas quand un passage signalé coupe une parenthèse, un crochet, une
accolade, des chevrons ou des guillemets (« Martin (Anne Sophie » de « Martin (Anne Sophie) » ; pas « Paul Martin
(locataire) », enregistré ainsi ; décision du 25/12/2026) : récrit, il laissait un signe seul (« Anne-Sophie Martin) a
appelé. ») ; l'envoi est refusé, comme sur `3325928e2`. Elle ne s'ouvre pas non plus quand toute réponse
ferait refuser l'envoi : le refus est décidé avant (`issuePossible`, reprise du contrôle adverse, M-A). Les réponses
sont essayées quand la fenêtre porte une suite, et, depuis la reprise n° 4 du contrôle adverse, quand un choix est déjà
fait dans la discussion (mémoire) : tout « C'est un nom », puis « Mot ordinaire » sur les mots seuls
restés lisibles, puis sur tous les mots seuls (avant, « Petit » tranché au premier tour, relu dans l'historique, puis
« Le pe&shy;tit mur » au second ouvraient une fenêtre dont les deux réponses faisaient refuser l'envoi). Sans suite ni
choix en mémoire, la fenêtre s'ouvre sans essai. « Envoyer » ne
s'active qu'une fois chaque ligne tranchée. « Revenir au message » (« Annuler » hors d'une discussion : courrier, PV,
devis, facture ; décision du 28/12/2026), Échap, la croix et le fond ferment la fenêtre : rien
ne part (`EnvoiAnnule`) et le focus revient à l'élément d'avant. Après les choix, `posterIA` refait le remplacement
(graphies « C'est un nom » remplacées, ci-dessus) et rejoue une fois le contrôle final sur le corps qui partirait,
graphies « Mot ordinaire » admises (`admis` ; jamais pour une suite dont tous les mots le sont, sauf « Le Dû » cité seul). Puis, dans chaque
chaîne postée où était écrite une suite tranchée « C'est un nom » (dans la fenêtre ou plus tôt dans la discussion), aucun mot
plein de ce nom ne doit rester lisible, sous aucune des lectures du contrôle final (M-A) : sinon l'envoi est refusé. Avant cette
reprise, un mot du nom séparé de la suite par une ponctuation pleine chasse ou un mot de liaison partait en clair à côté
du pseudonyme (« Copropriétaire 1， Jean », « Claire／Copropriétaire 1 », « Personne 1, épouse Le Galloudec »,
« Présente : Personne 1 née Le Galloudec » dans un procès-verbal). Un nom que le remplacement récrit en entier part
même s'il n'était pas écrit tel quel (« OndineKervaliec », « Facture OndineKervaliec.pdf », « Kervaliec™ »,
« Ondine%20Kervaliec », « `Ondine<br>Kervaliec` » partent sous pseudonyme ;
avant, l'envoi était refusé) ; un nom qui ne peut pas l'être fait refuser l'envoi (« Ondine%0AKervaliec » ; clé
d'objet, texte encodé : choix C5). L'envoi est refusé aussi, avec le message ci-dessous, s'il reste un doute non
tranché, si deux mots d'un même nom sont tranchés « Mot ordinaire » (sauf « Le Dû » cité seul), ou si un mot d'un nom tranché « Mot ordinaire »
(dans la fenêtre ou plus tôt dans la discussion) est écrit dans la même chaîne qu'une suite de ce nom tranchée « C'est
un nom » (« Relance KERVALIEC, Ondine, puis Ondine a rappelé. », « Ondine » tranché « Mot ordinaire » : le mot
partirait en clair à côté du pseudonyme). Depuis la relecture de la page de validation (25/12/2026), une graphie tout en
minuscules tranchée « Mot ordinaire » est suivie : « Blanc a rappelé : peut-on repeindre le mur en blanc ? » (fiche « Paul
Blanc ») part « Copropriétaire 1 a rappelé : peut-on repeindre le mur en blanc ? ». Et un autre
mot du même nom resté lisible a sa ligne dans la même fenêtre au lieu de faire refuser l'envoi : « Pascal », prénom
courant qui n'ouvre pas la fenêtre seul, dans « Pascal a rappelé. Durand doit 300 €. » (fiche « Pascal Durand »), dans la
question, l'historique ou le contexte. Une exception : les mots d'une personne citée « NOM, Prénom » (« DUFFOUR, Jean »,
puis « Jean Moulin ») font encore refuser l'envoi ; ceux d'une autre personne ont leur ligne. Banc hors du dépôt, même mot
écrit comme un nom puis comme un mot ordinaire : 9 440 cas sur 12 600 étaient refusés après les réponses justes, plus aucun. L'envoi est refusé encore si deux passages qui se chevauchent au même endroit, même en
partie, reçoivent des réponses contraires, dans la fenêtre ou plus tôt dans la discussion (« La Marche » « Mot
ordinaire » et « Marche pied » « C'est un nom », avec « Yves Lamarche » et « Paul Marchepied » ; décision du 25/12/2026 :
« La Copropriétaire 1 » partait), si un passage tranché « C'est un nom » en coupe un autre pas encore tranché, ou si deux
noms se coupent sans qu'une ligne de deux mots d'un même nom couvre les deux (« Le Goff » et « Goff ic » laissaient
« ic » ; `reponsesContraires`, endroits comparés dans chaque lecture du contrôle, texte encodé compris). Une exception :
sur une ligne en double d'un nom collé, dont la graphie n'est écrite nulle part telle quelle (« Kervaliec » pour
« OndineKervaliec »), la réponse de la ligne des deux mots l'emporte, et le nom part sous pseudonyme même si la ligne en
double est tranchée « Mot ordinaire ». Le nom de famille neutre d'une fiche désignée (« Lê » de « LÊ Minh », « Fils »), qui
resterait lisible si la personne répondait « C'est un nom » partout, a sa ligne dans la même fenêtre, qui s'ouvre aussi
pour lui seul (décision du 25/12/2026 ; `neutresRestes`, coût et limites en L14). « Mot ordinaire » ne change jamais le texte (m-2 : jusque-là, ce mot partait
sous le même pseudonyme). Règles tenues par des essais (S1 à S7) : rien ne part tant que la fenêtre est ouverte ni après
une annulation ; un mot non tranché ne part jamais en clair ; « C'est un nom » ne laisse aucune trace du mot ; « Mot
ordinaire » ne change pas le texte ; un choix ne vaut que pour sa graphie, et pour celles que sa ligne couvre, et
n'élargit aucune autre règle ; choix et passages ne sortent pas du navigateur (ni stockage, ni journal, ni console,
ni corps de l'envoi) ; sans fenêtre, l'ancien refus. Une seule demande à la fois : une seconde demande pendant que la
fenêtre est ouverte est annulée. Fenêtre modale du module (`ui/Modal.tsx`) : focus gardé dans la fenêtre, boutons de
choix à `aria-pressed`, groupe nommé par la graphie, question et effet de chaque réponse (« Un nom est remplacé avant
l'envoi. Un mot ordinaire part tel quel. ») liés à la fenêtre comme sa description (`aria-describedby`). Si l'écran ou la coquille est retiré pendant que la fenêtre est ouverte (page quittée, autre
module), la demande en cours est close comme « Revenir au message » et la requête de la page d'un agent est annulée :
rien ne part, aucune promesse ne reste en attente.

Durée du choix (décision du 23/12/2026). Dans une discussion avec un agent (Fixy, Max, Léa, Tempo), les choix sont
gardés en mémoire (`AgentChatPage`, `useRef(new Map())`) jusqu'à la fin de la discussion : « Nouvelle conversation »,
un autre agent ou une page rechargée les oublient. Une graphie déjà tranchée n'est plus demandée ; une autre l'est. Un
mot d'un nom écrit avec une majuscule, tranché « Mot ordinaire » et gardé en mémoire fait refuser, sans fenêtre, un envoi
suivant qui l'écrit dans la même chaîne qu'une suite de ce nom (aucune réponse ne le laisserait partir, M-A) : il faut reformuler, ou commencer
une nouvelle conversation. La
mémoire n'est complétée que si l'envoi part. Tant que la fenêtre est ouverte, la question reste dans le champ ;
« Revenir au message » la retire de la conversation et la rend au champ, qui reprend le focus. Sur les écrans sans
discussion (courriers d'Alfredo, analyse de devis, procès-verbal, saisie de facture), la fenêtre s'ouvre à chaque
envoi, sans mémoire, et « Annuler » n'affiche aucun message d'échec.

Quand l'envoi est refusé par le contrôle final (écran sans fenêtre, choix qui ne peut pas être tenu), l'écran dit « Rien
n'a été envoyé », sans parler de panne (réponse du référent métier du 28/12/2026) : il cite jusqu'à trois noms en
cause, chacun une seule fois (« GARNIER lot 7 », sans « GARNIER » ni « GARNIER lot »), et dit où ils ont été lus :
dans ce qui vient d'être écrit, plus haut dans la conversation, ou dans un texte de la base joint à la question.

Les mots en cause qui se chevauchent dans le texte n'y font qu'une citation (`citationsDe`) : le nom de la fiche s'il
dit tous les mots du passage, sinon le passage écrit (« Garnier (Jean-Pierre) »), coupé à 80 caractères. Un nom lu en
recollant des morceaux est cité par le passage écrit, suivi du nom lu : « "Le Goff" (lu comme "Legoff") », avec les
guillemets français à l'écran. Une même personne peut encore être citée deux fois si son nom est écrit collé ou à
moitié encodé, puis normalement. Ces mots ne figurent ni dans le message de l'erreur, ni dans sa sérialisation, ni
dans la console.

Dans la page d'un agent, ce message s'affiche dans la discussion, sans réponse type en démonstration, et la question
revient dans le champ, sauf si autre chose y a été tapé entre-temps ; la bulle de réponse est annoncée aux lecteurs
d'écran. La question refusée et la réponse affichée à sa place ne sont pas renvoyées avec les questions suivantes : la
même question, récrite, part. De même pour une réponse type de la démonstration, qui ne vient pas de l'IA et peut
citer un nom de la base.

**Nom du fichier d'une pièce** (facture, devis). Il ne part jamais : « Pièce 1 » suivi de l'extension si elle est d'un
format accepté (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`). Un nom de fichier qui n'est pas un texte (liste, objet)
n'est pas rendu neutre : l'envoi est refusé.

Règles à tenir :

- Un écran n'appelle jamais ces routes lui-même : il passe par `posterIA` (garde
  `tests/administrateur-judiciaire/garde-envoi-ia.test.ts`).
- Une table ajoutée à la base se classe dans `INVENTAIRE_NOMS` (source de noms, texte libre, sans nom) : un test
  échoue sinon.
- Un champ de nom ajouté au contexte des agents se déclare dans `CHAMPS_NOMS` et dans `CHAMPS_NOMS_CONTEXTE`.
- Une table que `lireNomsConnus` lit sans qu'elle porte de nom (comme `positions`) s'ajoute à `TABLES_LUES` : une
  écriture dans une table absente de cette liste ne fait pas relire les noms.
- Un écran ne passe en `nomsEcran` que des noms de personnes. Un expéditeur collectif (« Conseil syndical ») n'en est
  pas un : ses mots feraient refuser l'envoi dans tous les textes.
- Une forme de nom qui part encore ne se corrige pas par une règle de remplacement de plus : elle s'ajoute au contrôle
  final, ou s'écrit comme limite. La reprise n° 4 avait élargi un remplacement (prestataire d'un seul mot payé sous le
  même mot) ; la reprise n° 5 l'a retiré : il réécrivait « Total HT ». Le remplacement ne doit lire que des formes qui ne peuvent presque jamais être un
  texte ordinaire ; les faux remplacements qui restent sont écrits en L15. Avec la fenêtre, un doute de plus vaut
  mieux qu'une exception qui laisse partir un nom (23/12/2026 : exceptions du mot d'un lot et du prestataire en tête de
  phrase retirées).
- Une règle du contrôle final qui fait douter de texte ordinaire se mesure avant d'être gardée : les deux chiffres
  (avec et sans la règle) se figent dans le corpus, comme pour le nom écrit en morceaux. Chaque doute est une question
  posée à la personne : une règle trop large ne bloque plus le travail, elle l'interrompt.
- Échec local (lecture des noms, remplacement, contrôle final) : rien ne part.
- Un écran qui appelle l'IA prend la fenêtre de la coquille (`useConfirmerNoms()`) : pas de seconde fenêtre.
  `useAgentIA` la passe d'office ; pour les outils, l'écran la lit et la donne en dernier argument à
  `demanderTexteOutilIA` ou à `lireFactureIA` (sans elle, un mot douteux fait refuser l'envoi). Un refus technique et un nom complet encore lisible ne l'ouvrent
  jamais.
- Toute évolution se lit dans le corpus d'invariants (`tests/administrateur-judiciaire/corpus-pseudonymes.ts`, lu par
  `ia-pseudonymes-corpus.test.ts` pour le module pur et par `ia-envoi-corpus.test.tsx` pour l'envoi réel, `fetch`
  espionné). Il engendre chaque nom d'un jeu fictif de fiches sous toutes les formes de sa table (ordre des mots,
  civilité, casse, jointure par n'importe quel signe, chiffre collé, ligature, césure, adresse e-mail, nom de fichier,
  clé d'objet, mot seul), à chaque place d'une phrase et dans chaque canal. Chaque forme porte son issue attendue :
  - I1 : aucun fragment d'un nom ne part — il est remplacé, ou l'envoi est refusé avant `fetch` ;
  - I2 : la réponse se rétablit exactement (la phrase entière est comparée, pas seulement le nom) ;
  - I3 : le nom exact d'une fiche l'emporte, deux personnes n'ont jamais le même pseudonyme ;
  - I4 : une forme sûre est remplacée et l'envoi part ; un texte sans nom connu part intact ;
  - I5 : un nom protégé (copropriété, ville, tribunal) n'est jamais altéré — au pire, l'envoi est refusé.
  I2 compare la phrase entière à la casse, aux accents et aux séparateurs près (`serrer`), pas caractère pour
  caractère ; les formes fixées (`FIXES`) comparent le texte envoyé mot pour mot. Le corpus lit l'envoi sans
  fenêtre : un doute y est un refus, et chaque refus compte pour une question posée. Un second passage du corpus
  d'envoi (« fenêtre de confirmation, envoi réel », contrôle adverse du 23/12/2026) relit chaque forme « jamais en
  clair » avec une fenêtre qui tranche toutes les lignes « C'est un nom », puis, si elle a montré deux mots d'un même
  nom, ces lignes seules « C'est un nom » et les autres « Mot ordinaire » : l'envoi est refusé avant `fetch`, ou aucun
  mot du nom ne part (I1). La fenêtre et ses règles S1 à S7
  sont tenues par `ia-envoi-navigateur.test.tsx`, `fenetre-noms-douteux.test.tsx`, `agents-ia-conversation.test.tsx`
  et `outils-ia-ecrans.test.tsx`.
  Quatre-vingt-une phrases ordinaires (procès-verbal, courriel, devis), choisies pour porter des homonymes de noms de la
  base, mesurent les questions posées (les faux refus d'avant le 23/12/2026) ; cinquante-huit autres sont lues avec une base « réaliste » (les quarante noms de
  famille les plus portés en France) ; vingt autres avec une base de noms qui se lisent comme un article suivi d'un mot
  courant (« Laporte », « Lemaire », « Delacour »…) ; quatre-vingts textes, treize signatures et les mêmes cinquante-huit
  phrases avec une base de cabinet de deux cents noms (reprise n° 5). Ces mesures sont figées par des tests (L14). Ce que les deux étapes ne voient pas y est écrit comme limite attendue, avec son numéro
  ci-dessous : une limite levée ou une fuite nouvelle fait échouer le corpus. Le corpus ne prouve rien sur une forme
  qu'il n'engendre pas. Durées : un essai tient le corpus d'envoi sans fenêtre sous 400 s et le corpus du module sous
  120 s (25/12/2026 : bornes larges, qui arrêtent un corpus qui s'emballe, pas un poste chargé). Avant, 60 s et
  40 s, dépassées sur le poste de développement chargé (le 23/12/2026, 72 s pour la première ; 53 s
  dans un lot de treize fichiers et 58 à 64 s lancé seul pour la seconde). Ce n'est pas un effet du contrôle adverse :
  en alternant le contrôle final d'avant (`3c1fc976e`) et celui d'après sur le même poste, le corpus du module prend
  58 s dans les deux cas. La suite entière du module n'est pas relancée sur
  `3325928e2`. Le passage avec la fenêtre n'a pas de borne de durée (environ 85 s). Après la reprise du contrôle
  adverse (même jour), lancés seuls : corpus du module 24 s, corpus d'envoi avec ses deux passages 183 s (poste chargé à
  42 %) ; sous une charge de 100 %, 42 à 50 s pour le premier, 62 s pour le corpus d'envoi sans fenêtre, et le passage
  avec la fenêtre 5 à 15 s par fiche (dans deux lancements du fichier entier, une puis trois fiches ont dépassé la
  limite de 30 s par essai ; vertes relancées seules).
  Les essais d'issue faits avant d'ouvrir la fenêtre sont gardés par jeu de choix, le temps d'un envoi. Reprise n° 4 du
  contrôle adverse (24/12/2026), lancés seuls sur le poste chargé à 38 % par d'autres sessions : corpus du module
  23,8 s ; corpus d'envoi 321 s en tout, dont 58,0 s pour le passage sans fenêtre (borne de 60 s ; 63,0 s quand des
  sondes tournaient en même temps) et 18,7 s au plus par fiche pour le passage avec la fenêtre. Coût par envoi, sur une
  forme sur dix de la sonde des fiches (1 965 formes, trois tours alternés, hors du dépôt) : sans fenêtre, 0,32 ms sur
  `3325928e2`, 0,56 ms sur `2e1816abe`, 0,61 ms ici ; tout tranché « C'est un nom », 4,72 ms sur `2e1816abe`,
  5,28 ms ici. Le 25/12/2026, lancés seuls : corpus du module 23,0 s (58 089 cas), corpus d'envoi sans fenêtre 33,1 s (105 260 cas).
- Sabotage (`ia-envoi-sabotage.test.tsx`) : le contrôle final est rendu muet, tout le reste est réel ; plus de la
  moitié des formes « jamais en clair » partent alors en clair. Si cet essai échoue, le corpus ne garde plus le contrôle
  final.
- La table de correspondance ne vit que le temps de l'appel, en mémoire : ni stockage du navigateur, ni journal, ni
  trace. Les choix de la fenêtre, le temps de la discussion, en mémoire aussi. Langfuse ne reçoit que des métadonnées.

### Limites connues

Les données envoyées restent des données personnelles : le nom est remplacé, pas ce qui permet de reconnaître la
personne par recoupement. Ce n'est pas un avis juridique.

| N° | Ce qui part encore en clair, ou ce qui peut surprendre |
|---|---|
| L1 | Formes qu'aucune des deux étapes ne voit ; elles partent, sans question. Un nom collé en minuscules à un mot étranger au nom (« facturekervaliec ») ou à ses initiales (« jpduffour » pour la fiche « Jean P. Duffour » ; de même sur `3325928e2`) ; un nom écrit avec une lettre en trop ou en moins (« Kervaliecc ») ; un nom écrit avec une lettre d'un autre alphabet qui lui ressemble (« Кervaliec », avec un К cyrillique), ou coupé par une lettre d'une autre écriture ; écrit en petites capitales ou avec une lettre barrée (« ᴋᴇʀᴠᴀʟɪᴇᴄ », « Ꝁervaliec »), un mot qui bloque seul fait poser la question depuis la reprise n° 3 du contrôle adverse du 23/12/2026 (R3 ; il partait sans question) ; un nom dont une lettre est remplacée par « ? » ou par le caractère de remplacement ; un nom coupé en plus de quatre morceaux sans être épelé ; un nom de famille de deux mots dont les morceaux sont eux-mêmes coupés ; un texte encodé plus de cinq fois, ou par un autre codage que ceux lus (base64…). Un nom écrit en morceaux part quand rien ne le distingue d'un texte ordinaire (reprise n° 3 du 23/12/2026, choix fait pour ne plus refuser « la porte », « le maire », « du bois ») : morceaux en minuscules séparés par une simple espace (« le goff doit combien » pour « Legoff », « kerva liec », « de la fontaine »), ou première lettre en majuscule en début de phrase seulement (« Le goff de… ») ; deux ou trois lettres épelées en minuscules avec des espaces ; un nom épelé avec des virgules (« K, e, r, v, a, l, i, e, c »). Il fait poser une question dès qu'un morceau porte une majuscule ailleurs (« voir Le Goff », « LE GOFF »), qu'un signe ou un retour à la ligne sépare les morceaux (« Le-Goff », « Ker/valiec »), ou qu'il est épelé sur quatre lettres au moins (« K e r v… », « K-e-r-v… »). Ne sont pas lus non plus : des capitales collées sans séparateur dans un mot plus long écrit tout en capitales (« FACTUREKERVALIEC ») ; une lettre à tréma écrite en deux lettres (« Mueller » pour « Müller ») ; un nom coupé par une balise de plus de deux cents caractères, par une balise dont un attribut contient « > », ou par plus de cinq balises cachées l'une dans l'autre. Une majuscule juste après un deux-points est lue comme un début de phrase : « Débiteur : Kerva liec » part (la bloquer ferait poser une question sur « Objet : La porte du local » avec un « Laporte ») ; un essai du corpus fige ce cas. |
| L2 | Dans un devis collé, un entrepreneur absent de la base et cité sans civilité n'est pas reconnu. |
| L3 | La pièce entière d'une facture (image ou PDF) part telle quelle, avec les noms qu'elle porte. Son nom de fichier ne part jamais (« Pièce 1.pdf ») : le modèle ne peut plus s'en servir pour lire la facture, et la consigne qui lui parle de pseudonymes dans le nom du fichier est devenue sans objet (`prompts-outils.ts`, non modifiée ici). Aucun pseudonyme n'étant posé dans cet envoi, les champs que le modèle lit dans la pièce (fournisseur, libellé) reviennent avec les vrais noms. |
| L4 | Un nom absent de la base et cité sans civilité, dans un texte libre ou dans la question, n'est pas reconnu. Cité avec sa civilité mais écrit sous une forme encodée ou coupée (« Mme Vel&eacute;asque », « Mme Velas », retour à la ligne, « que »), seul le début du nom est remplacé : la suite part, et le contrôle final, qui ne connaît pas ce nom, ne demande rien. Pour un nom de la base, la même forme fait poser une question (reprise n° 4 du 23/12/2026) : « C'est un nom » fait refuser l'envoi (le texte encodé ne peut pas être récrit), « Mot ordinaire » laisse partir la fin du nom (L7). Deux mots d'un même nom de la base écrits sous une forme encodée ou séparés par une balise (« `Ondine&nbsp;Kervaliec` », « Ondine%20Kervaliec », « `Ondine<br>Kervaliec` ») font poser la question sur une seule ligne, montrée telle qu'elle est écrite : « C'est un nom » récrit chaque mot à sa place (« `Copropriétaire 1&nbsp;Copropriétaire 1` », « Copropriétaire 1 », « `Copropriétaire 1<br>Copropriétaire 1` ») ; quand le remplacement ne peut pas récrire le nom (« Ondine%0AKervaliec »), l'envoi est refusé sans question (reprise du contrôle adverse du 23/12/2026, M-A et m-3 ; avant, ces quatre formes étaient toutes refusées sans question). De même quand le passage lu coupe une parenthèse, un crochet, une accolade, des chevrons ou des guillemets (« Martin (Anne Sophie) a appelé. », « Anne (Martin) », « Ker(valiec) » ; décision du 25/12/2026, comme sur `3325928e2`) ; un nom tout entier entre parenthèses (« (Martin, Anne Sophie) ») fait poser la question. Un mot seul de la base sous une forme que « C'est un nom » ne peut pas récrire fait encore poser la question, et seul « Mot ordinaire » laisse alors partir l'envoi : sur la sonde des fiches (19 647 formes du corpus, rejouée après la reprise n° 3 du contrôle adverse), 124 fenêtres de ce genre (354 sur `012623240`), et « Mot ordinaire » laisse partir chacune, dont un nom collé à un autre mot (« FactureKervaliec ») et, en minuscules derrière une civilité, le mot d'une source « nom complet seulement » (« mme galloudec », « m. lesneven »). |
| L5 | Les identifiants indirects restent en clair : copropriété, tribunal, numéro RG, lot, solde, dates. Les noms et adresses des copropriétés partent tels quels. Le nom d'une copropriété, et tout autre champ que son adresse, sont relus par le contrôle final ; son adresse ne l'est pas : une rue peut porter le nom d'une personne de la base, et une adresse saisie « chez Mme X, 3 rue Y » part avec ce nom. |
| L6 | Un nom effacé de la base n'est plus reconnu, sauf avec sa civilité (le journal d'activité n'est pas lu). |
| L7 | Mots d'un nom connu qui ne bloquent pas seuls ; cités seuls, ils partent. Un mot tranché « Mot ordinaire » dans la fenêtre part tel qu'il est écrit, même s'il est le nom d'une personne de la base : rien ne vérifie ce choix (sauf qu'un mot d'un nom tranché « C'est un nom » dans le même envoi ou plus tôt dans la discussion fait refuser l'envoi, même tranché « Mot ordinaire », sauf écrit tout en minuscules : reprises n° 3 et n° 4 du contrôle adverse, relecture du 25/12/2026, L14 ; cette règle ne part que d'un mot que le contrôle signale de lui-même : « Pascal » « C'est un nom » et « Durand » « Mot ordinaire » laissent partir « Copropriétaire 1 a rappelé. Durand doit 300 €. »), et dans une discussion avec un agent cette graphie n'est plus demandée jusqu'à la fin de la discussion. La discussion ne garde que la graphie de la ligne montrée, quand elle est écrite telle qu'elle est lue (reprise n° 2 du contrôle adverse du 23/12/2026, m-1 : elle gardait aussi les graphies couvertes par la ligne, « Marche » sous « La Marche » avec des fiches « Ondine Lamarche » et « Yves Marche », qui a sa propre ligne depuis le 25/12/2026, et la lecture d'une forme encodée, « Petit » pour « `Pe&shy;tit` »). La discussion retient le mot lu, pas la graphie : « Petit » gardé « Mot ordinaire » vaut ensuite pour ses formes encodées ou collées que le contrôle lit de même (« `<b>Petit</b>` », « `Peti&#116;` », « `Pe&shy;tit` », « xPetit », « dossierPetit.pdf » partent sans question ; de même sur `f39632591` et avant, écrit en limite). Derrière une civilité, dans un texte encodé ou coupé (« Mme Tr&eacute;guidel »), la fin du nom part alors avec le pseudonyme (« Personne 1&eacute;guidel »). De même derrière une initiale ou devant une mention (« O. Kervaliec », « Kervaliec (usufruitier) » partent tels quels), ou à côté d'un pseudonyme posé sur une forme sûre (« Ondine KERVALIEC, Kervaliec » part « Copropriétaire 1, Kervaliec ») : « Mot ordinaire » ne change jamais le texte ; quand deux mots du même nom sont tranchés « C'est un nom » dans la même chaîne, l'envoi est refusé (reprise du contrôle adverse du 23/12/2026, M-A et m-2 ; avant, ce mot partait sous le même pseudonyme). Remplacer aussi, malgré « Mot ordinaire », un mot écrit à côté d'un pseudonyme, d'une initiale ou d'une mention : à trancher par le responsable du projet. Un prénom courant suivi, dans sa fiche, d'un seul autre mot plein qui n'est ni dans la liste des mentions (`MENTIONS_DE_FICHE`), ni un mot de métier, ni un sigle de trois ou quatre lettres en capitales dans une fiche qui ne l'est pas toute : ce mot est lu comme le nom de famille, et le prénom, qui est parfois le vrai nom de famille, part cité seul (« Pascal doit 3 000 € » part avec une fiche « Pascal Durandal », « Pascal DÉCÈS » ou « Pascal LIQUIDATION », comme avec un mot ordinaire qui n'est dans aucune liste du module, prénoms courants, mots de métier et mots-outils de `mots-courants.ts` ; un mot-outil, qui n'est pas un mot plein, fait bloquer les deux mots : « Martin Plus »). Depuis la reprise n° 2 du contrôle adverse du 23/12/2026 (M2), une règle remplace la liste pour les prénoms courants qui sont aussi des noms de famille répandus (`PRENOMS_NOMS_DE_FAMILLE` : Martin, Bernard, Thomas, Robert, Richard, Laurent, Simon, Michel, David, Vincent, André, François, Nicolas, Henri, Mathieu ; depuis la reprise n° 3 du contrôle adverse, R5, aussi Denis, Marie, Lucas, Gérard, Roger, Philippe, Guillaume, Louis, Charles, Adam, Hervé, Julien, Daniel, Rémy et Antoine, tous parmi les deux cents noms de famille de la base (f) de L14) : dans une fiche de deux mots pleins, ils bloquent seuls, quel que soit l'autre mot (« Martin DÉCÈS », « Martin LIQUIDATION », « Martin Succ », « Martin EHPAD », « Martin Durandal », « Martin Kerbrat », « Martin Petit » : « Martin doit 3 000 € » fait poser une question, ou est refusé sans fenêtre). Avant, sur 214 mentions nouvelles absentes de la liste, « Martin » cité seul partait en clair pour 121 d'entre elles écrites en capitales et pour 151 avec la majuscule seule ou en minuscules ; la liste, complétée avec la sonde des 117 mentions, ne couvrait qu'elle. Reprise n° 3 (R5) : pour 39 autres prénoms courants essayés, « X doit 300 € » partait en clair avec une fiche « X MENTION », pour 112 des 166 mentions essayées en capitales et 131 avec la majuscule seule ou en minuscules (« Denis DÉCÈS », « Marie LIQUIDATION », « Roger Succ ») ; pour les quinze ajoutés, seules « SCP » et « SELARL » le laissent encore partir (sonde rejouée, quinze formats de fiche ; fiche lue comme une société, ci-dessous). Pierre, Jean, Clément et Olivier n'y sont pas : ce sont aussi des mots ordinaires (« une pierre », « un jean », « un hiver clément », « un olivier ») ; pour eux et pour un prénom courant qui n'est pas un nom de famille répandu, la mesure reste celle d'avant (« Pascal DÉCÈS » : 112 et 131 sur 166). « Henri » y reste, porté aussi comme nom de famille ; le nom répandu s'écrit « Henry », qui n'est pas un prénom de la liste et bloque seul comme tout mot propre. Une fiche lue comme une société laisse partir le prénom cité seul, pour les trente prénoms comme pour les autres et comme sur `3325928e2` (« Martin SCP JUDICIAIRE », « Denis SELARL LOT 12 » : « Martin doit 300 € » part ; « Martin SCP » bloque). Coût : une question sur « Martin » pour une fiche « Martin Durandal », sur « Michel » pour « Michel Simon », sur « Bernard » pour « THOMAS Bernard » ; depuis R5, sur « Marie » pour « Marie Trémeur » (« Cordialement, Marie », « la marie-louise du cadre »), sur « Philippe » pour une fiche « Philippe X » (« Bien à vous, Philippe », « Bonjour Philippe, ») : L14 a, b et d ; avec une fiche « Marie X », « il est marié » aussi (« marié » se lit « marie »), de même « rue Sainte-Marie » et « Marie-Claire » ; avec « Julien X » ou « Louis X », « le calendrier julien » et « un louis d'or ». Chaque fois, « Mot ordinaire » laisse partir le texte intact : aucun des quinze n'est retiré. « Nathalie » de « Nathalie Martin » et « Paul » de « MARTIN Paul » partent toujours. Depuis la reprise du contrôle adverse du 23/12/2026 (M-B), la liste porte aussi les plis revenus et les décès (« NPAI », « PND », « DCD », « Feu »), l'indivision et la succession (« indivis », « hoirie »), la vente et les impayés (« VENDU », « ancien », « nouveau », « IMPAYÉS », « contentieux », « procédure »), la situation et le rang dans la famille (« divorcée », « séparé », « associé », « aîné », « cadet », « JUNIOR », « senior », « bis », « ter »), l'occupation (« RESIDENT », « EXPLOITANT », « preneur », « absent », « parti », « représenté », « copro », « acheteur », « membre ») et la place d'un local (« villa », « réserve », « gauche », « droite », « face », « fond », « cour », « rue ») ; à côté d'un prénom courant, un mot de métier (« Martin COUVREUR », « Thomas Plombier », « Martin Jardin ») ou un sigle inconnu (« Martin XKZ ») fait bloquer les deux mots. Sonde des 117 mentions rejouée : aucune ne laisse partir le prénom, en capitales, avec la majuscule seule, en minuscules ni avec la mention en tête (38 sur 117 avant) ; elle ne mesure que la liste, pas une mention qu'elle ne porte pas (M2 ci-dessus). Coût : bases de 40 et de 200 noms inchangées quand leurs fiches sont saisies « Prénom Nom » ; saisies avec le nom de famille en capitales (« Prénom NOM », « NOM Prénom »), un nom de famille de trois ou quatre lettres se lit comme un sigle et fait poser une question sur le prénom (« Pierre BRUN », « Marie ROY » ; « M. et Mme ROUX Philippe » fait bloquer « Philippe ») : L14 d et f, choix figé par un essai (reprise n° 2 du contrôle adverse, m-3). Un mot qui manque se corrige en l'ajoutant à la liste. Un prénom courant, d'une liste de 185 (« Jean a rappelé hier »), quand sa fiche « Prénom Nom » montre qu'il n'est pas le nom de famille : voir le point à valider sur le prénom seul. Ce qui se lit « Prénom Nom » peut être saisi « Nom Prénom » : une fiche sans capitales ni virgule, nue ou derrière une civilité de couple ou « Succession » (« M. et Mme Pascal Paul »), laisse partir son vrai nom de famille cité seul (« Pascal doit 3 000 € » part ; « Paul » bloque) ; un essai fige ce cas (reprise n° 5 du 23/12/2026, décision à prendre au point P1-e). Depuis la reprise n° 2 du contrôle adverse (M2), ce vrai nom de famille bloque quand c'est un prénom qui est aussi un nom de famille répandu (« Simon Michel », « M. et Mme Martin Paul », « Succession Martin Paul » : « Simon » et « Martin » cités seuls sont demandés). Dans une fiche qui ne le montre pas (tout en capitales, virgule, mention après le nom, initiale ou particule en fin de fiche comme « MARTIN P. », deux lettres en capitales à côté du prénom comme « JP Martin », « Indivision » ou « Consorts » en tête), tous les prénoms bloquent (L14). Un prestataire enregistré sous un seul mot qui est un mot de métier ou un mot-outil des listes (« Confort », « Atlantique », « Plus ») : il n'est ni remplacé ni demandé, sous aucune graphie (« Confort doit passer jeudi » part ; le bloquer ferait poser une question sur « tout le confort », « de plus ») ; un essai fige ce choix. Un nom de famille qui est aussi un nom protégé (copropriétaire « Pierre Morlaix », ville « Morlaix » : « Morlaix a écrit hier » part ; « M. Morlaix » et « Pierre Morlaix » sont remplacés), ou le nom d'un prestataire d'un seul mot qui est aussi une copropriété citée sans « Résidence » (« Horizon »). Un nom de famille qui est un mot neutre ou un mot-outil de la liste (« Le » de « Minh Le » ; de même « Ma », « Son », « Do », « Bien », « Sans », « Tout », « Or »), cité seul ou derrière une initiale (« J.-P. Le », « A. Le » : une lettre suivie de « le » est trop courante pour bloquer, « il a le droit »). Un nom de famille fait de plusieurs mots neutres (« Le Dû », « Le Bien »), écrit en minuscules ou avec la seule majuscule du début de phrase (« le dû conteste », « Le dû conteste ») : il ne bloque qu'avec une majuscule à son second mot ; un nom de famille fait de particules seulement (« De La ») de même, et « De La » pas du tout si une mention le suit sans signe dans la fiche (« Paul De La gérant »). Un mot d'une raison sociale qui a plusieurs mots propres (« Hall » de « Net Hall Propreté », « Vue » de « SCI Belle Vue »). Un mot de métier d'une raison sociale (« Atelier », « Plomberie ») ; une raison sociale faite de mots de métier, citée sans sa forme juridique (« sécurité incendie »). Un artisan enregistré avec un mot de métier dans son nom (« Jean Lozach Couvreur ») est lu comme une société : son seul mot propre bloque (« Lozach »), pas son prénom. Un mot d'une source « nom complet seulement » sans forme juridique ni mention de tête : payeur ou bénéficiaire d'un relevé, contact saisi sans civilité (« Trevoux » seul pour le payeur « TREVOUX YANNIG », « Lesneven » seul pour le contact « Gurvan Lesneven »). Rien ne distingue ces libellés d'un libellé ordinaire (« TOTAL », « Accueil ») ; précédé d'une civilité, le mot est remplacé, et deux mots voisins du libellé bloquent. |
| L8 | Téléphones, IBAN et adresses postales sont encore vus par le serveur, qui les masque avant le modèle. Les adresses e-mail sont masquées dans le navigateur, lettres accentuées comprises, dans la partie locale comme dans le domaine ; chaque adresse a son jeton, rétabli dans la réponse. Une adresse en clé d'objet n'est pas masquée : la clé fait refuser l'envoi si un nom s'y lit. |
| L9 | Le serveur voit encore les pseudonymes, les soldes, les textes et, pour une facture, la pièce entière. |
| L10 | Une page ouverte avant la mise en ligne est refusée par le serveur (403 `ia_non_activee` si le niveau d'IA du cabinet est fermé, sinon 400 `pseudonymes_absents`) : l'écran affiche le message d'indisponibilité existant jusqu'au rechargement. |
| L11 | Le remplacement, le contrôle final et la lecture des noms se font dans le fil principal du navigateur (pas de Web Worker). Pire cas du remplacement tenu par un test : base de 1 000 noms et envoi d'environ 180 000 caractères, moins de 5 s exigées. Le contrôle final lit chaque texte sous plusieurs lectures (jusqu'à une vingtaine pour un texte qui porte des balises, des points entre lettres et des octets encodés) ; la recherche d'un nom collé est linéaire, et un test tient sous 200 ms un mot de 200 lettres répétées, avec un prestataire « A.A. Plomberie » (24 lettres prenaient 79 s avant la reprise du 22/12/2026). Un historique de vingt tours de courriels en HTML (132 000 caractères, liens encodés, entités, césures), lu avec 1 000 fiches, prend 0,9 s mesuré seul le 23/12/2026 après la reprise n° 4 (trois mesures : 863, 866 et 882 ms ; 0,4 s avant la reprise n° 3 ; test, borne à 4 s pour la suite entière) : chaque mot écrit n'est replié qu'une fois par contrôle, et une suite de mots déjà lue ne l'est pas deux fois. Les mesures hors Vitest du 19/12/2026 (environ 1,1 s à la première lecture) datent d'avant le contrôle final et n'ont pas été refaites. Lecture des noms : onze tables entières, dont toutes les écritures comptables, relues à la première question qui suit une écriture dans l'une de ces tables. Non mesuré dans un navigateur réel, ni en mémoire consommée. |
| L12 | Sources secondaires. Une source secondaire au nom d'une personne déjà connue, écrit dans l'autre ordre (copropriétaire « Jean Duffour », payeur « M DUFFOUR JEAN »), rejoint sa fiche : un seul pseudonyme, et le paiement est attribué à cette personne sans preuve qu'il s'agit d'elle. Deux fiches principales aux noms inversés restent deux personnes. Une personne citée par sa civilité et un nom qui n'est pas celui d'une fiche reconnue par ses parties (« Mme Le », « M. Lesneven » pour un contact saisi sans civilité) reçoit un autre pseudonyme que sa fiche ; la réponse rétablit ce qui a été écrit. Il en va de même d'un nom à particule cité avec sa civilité (« Mme Da Silva », « M. Dos Santos », « M. Le Gall », « Mme Le Goff » pour des fiches « Maria Da Silva »…) : « Personne N » et non le pseudonyme de la fiche, que le modèle ne peut donc pas relier au contexte. Rien ne fuit. |
| L13 | Texte collé depuis un PDF : les ligatures (« ﬀ », « ﬁ ») et les césures invisibles sont traitées, dans le texte comme dans un nom enregistré, et retirées ou dépliées dans le texte envoyé (L15). Un nom coupé par un trait d'union en fin de ligne (« Ker- » puis « valiec ») n'est pas remplacé : le contrôle final le recolle et refuse l'envoi. |
| L14 | Questions posées (faux refus avant le 23/12/2026) : envois qui ouvrent la fenêtre alors qu'ils ne citent personne, ou qu'ils citent quelqu'un sous une forme qui n'est pas sûre. Rien ne part avant le choix ; « Mot ordinaire » envoie le texte tel qu'il est écrit, « C'est un nom » le mot sous pseudonyme ; sans fenêtre (écran hors de la coquille), l'envoi est refusé comme avant, et il faut reformuler, ou écrire le nom complet ou la civilité devant le nom. Dans les mesures qui suivent, « refusé » se lit : refusé sans fenêtre, question posée avec la fenêtre. Rejouées par l'envoi réel avec une fenêtre simulée (sonde hors du dépôt), refaites après la reprise du contrôle adverse du 23/12/2026 (M-A à m-5), après sa reprise n° 2 (M1 à M3, m-1 à m-7), puis après sa reprise n° 3 (R1 à R5), sur les mêmes textes : autant de questions que de refus sur `3325928e2` (avant la fenêtre) — (c) 2 sur 20, (f) 10 sur 60, 18 sur 20, 7 sur 13 et 21 sur 58 —, sauf : en (d), une signature de plus au format « M. et Mme NOM Prénom » (1 sur 10, coût de M-B) ; depuis la reprise n° 3 (R5), une question de plus sur « Marie » ou « Philippe », qui sont aussi des noms de famille répandus : (a) 20 sur 81 (18 refus sur `3325928e2` ; « Cordialement, Marie », « la marie-louise du cadre »), (b) 21 sur 58 (20 ; « Bien à vous, Philippe »), (d) 1 sur 10 pour « Prénom Nom », « M. et Mme Prénom Nom » et « Succession Prénom Nom » (0 ; « Bonjour Philippe, ») ; aucun refus sans question, aucun refus quand toutes les lignes sont tranchées « C'est un nom », aucune fenêtre sans issue, aucun nom qui part sans choix ; une ou deux lignes par fenêtre (22 lignes pour les 20 questions de (a) — 20 pour 18 avant R5, 19 sur `135a2c10a` et 20 sur `012623240` : la ligne de plus est « Michel » de « rue Saint-Michel, puis place Saint Michel », M2 ; 22 pour les 21 de (b), 22 pour les phrases de (b) dans la base de (f), une par question ailleurs) ; « Mot ordinaire » (« C'est un nom » sur les lignes de deux mots d'un même nom) laisse partir chaque texte intact, sauf les cinq de (i). Sonde des fiches (formes des fiches du corpus, chacune au milieu d'une phrase), rejouée après la reprise n° 3 du contrôle adverse : 19 647 formes, dont 600 de la fiche « Marie Trémeur » ajoutée au corpus (R1) ; 10 087 sont refusées sur `3325928e2` ; sur la tête, 9 346 font poser la question et 770 sont refusées sans question ; 29 formes qui partaient sur `3325928e2` font poser la question (« Michel » cité seul pour la fiche « Michel Simon », M2) ; tout tranché « C'est un nom », 894 sont refusées (dont 124 après la fenêtre, L4), aucune ne laisse partir un mot du nom, aucune n'est rétablie sous le seul nom d'une autre fiche (20 l'étaient sur `135a2c10a`, 18 sur `012623240`, M3), aucune fenêtre n'est sans issue ; 96 partent sous une liste de pseudonymes (« Copropriétaire 1 ou Copropriétaire 2 », un pour chaque mot porté par deux fiches, L15) : 48 formes « `Erwan&nbsp;Charpentier` » et, depuis R5, 48 formes « `Marie&nbsp;Trémeur` », refusées sans question avant (« Marie » n'y bloquait pas seul). Entre `700452b41` et R3, seuls dix rétablissements changent (« MORLAIXPIERRE » rétabli « Pierre Morlaix », R1) ; après R4, aucun total ne change. Sur les 19 021 formes de la mesure d'avant, la tête de la reprise n° 2 (`700452b41`) posait 9 032 questions et refusait 770 formes sans question. Sur `135a2c10a` : 9 027 questions, 772 refus sans question, 894 refus tout tranché « C'est un nom » ; sur `012623240`, 7 031 questions, 2 768 refus sans question et 354 après la fenêtre. Neuf mesures, de (a) à (g) figées par des tests, (h) et (i) mesurées hors du dépôt ; aucune n'est un taux d'usage réel : les phrases sont choisies pour porter des homonymes. La base lue est celle de tout le cabinet : `lireNomsConnus` lit toutes les copropriétés, leurs copropriétaires, payeurs, bénéficiaires, contacts et parties de sinistre, et l'équipe, sans filtre par copropriété ; un mot qui bloque pour l'une bloque pour toutes. Les bases de (b) (quarante noms) et de (f) (deux cents noms) en donnent l'ordre de grandeur pour un petit et un moyen cabinet. (a) Quatre-vingt-une phrases ordinaires choisies pour porter des homonymes de la base du corpus : 20 refusées (25 % ; 18 avant la reprise n° 3 du contrôle adverse, R5 : « Cordialement, Marie », « la marie-louise du cadre ») ; 25 (31 %) si un prénom courant seul bloquait ; 30 (37 %) si tout mot propre d'une raison sociale bloquait seul ; 21 (26 %) avec l'ancienne règle du nom écrit en morceaux. (b) Cinquante-huit phrases ordinaires lues avec une base « réaliste » de quarante copropriétaires qui portent les quarante noms de famille les plus répandus en France, chacun avec un prénom courant, et trois prestataires : 21 refusées (36 % ; 20 avant la reprise n° 3 du contrôle adverse, R5) ; 26 (45 %) avec l'ancienne règle du nom écrit en morceaux, qui refusait en plus « du bois », « le grand hall », « du pont » et les deux phrases sur « le grand livre ». Dix le sont à cause de cinq noms qui sont aussi des mots courants (« petit » 4 fois, « blanc » 3 fois, « fontaine », « roux », « bonnet ») ; trois à cause d'une voie au nom d'un saint ou d'une personne, quand ce nom est aussi un nom de famille de la base (« rue Saint-Martin », « boulevard Saint-Michel », « place Saint-Laurent », « rue Claude Bernard ») ; une à cause d'une marque enregistrée avec sa forme juridique et citée sans elle (« contrat Otis » pour « Otis SAS ») ; six sont des signatures ou des salutations par un prénom qui est aussi un nom de famille de la base (« Cordialement, Michel », « Bonjour Thomas », « Bien à vous, François », « Vincent passera demain », « Bonne journée, David », « Cordialement, Laurent ») : onze des quarante noms de famille les plus portés sont aussi des prénoms courants de la liste, et les six signatures essayées sont toutes refusées. Des cinq signatures ou salutations par un prénom qui n'est le nom de famille de personne de la base, une est refusée depuis R5 : « Bien à vous, Philippe », « Philippe » étant aussi un nom de famille répandu ; les quatre autres (« Cordialement, Nathalie ») ne le sont pas ; cela ne vaut que pour des fiches saisies « Prénom Nom », comme celles de cette base : voir (d). (c) Vingt phrases ordinaires lues avec une base de quatorze copropriétaires dont le nom se lit comme un article suivi d'un mot courant (« Laporte », « Lemaire », « Lacour », « Larue », « Lebon », « Legros », « Laplace », « Lasalle », « Delacour », « Lebas », « Leblanc », « Legrand », « Dubois », « Dupont ») et d'un prestataire à sigle (« A.B.C. Plomberie ») : 2 refusées (10 %), 20 sur 20 avec l'ancienne règle. Les deux qui restent sont écrites en capitales : « Escaliers A B C D » (lettres en capitales séparées par des espaces, lues comme le sigle) et un titre tout en capitales (« DEVIS — REMPLACEMENT DE LA PORTE DU GARAGE »). Les trente-six premières phrases de (b) ne portaient ni prénom, ni voie, ni marque : la mesure d'origine (10 sur 36) ne voyait pas ces causes. Dans un cabinet dont la base porte un « Petit » ou un « Blanc », dans n'importe laquelle de ses copropriétés ou parmi ses payeurs, toute phrase qui porte ce mot est refusée, quelle que soit la copropriété dont elle parle ; si elle porte un « Michel » ou un « Thomas » de nom de famille, tout courriel signé ou adressé par ce prénom l'est aussi. Cas connus : un mot courant qui est aussi un nom de famille de la base ou le seul mot propre d'un prestataire (« un roc » pour « Basile Roc », « un petit dégât » pour « Rose Petit », « le moulin », « le charpentier », « couverture en zinc » pour « L'Atelier du Zinc », « le portail du parc » pour « SARL du Parc ») ; deux mots voisins qui sont ceux d'un même nom (« belle vue » pour « SCI Belle Vue », « rue Saint-Michel », « le Mont-Blanc », « Jean & Pierre » ou « Jean-Pierre » seul pour « Jean-Pierre Duffour ») ; un nom complet relié par une virgule ou une barre (« KERVALIEC, Ondine ») ; un prénom courant qui tient la place du nom de famille dans sa fiche : écrit en capitales à côté d'un mot qui ne l'est pas (« MARTIN Paul »), ou dernier mot d'une fiche « Prénom Nom » (« Roy Martin », « Nathalie Martin », « Michel Simon ») ; tout prénom courant d'une fiche qui ne montre pas sûrement son nom de famille — tout en capitales (« DUFFOUR JEAN », « MARTIN NATHALIE » : « Jean a appelé », « Cordialement, Nathalie » sont refusés ; avec « DUFFOUR Jean », « Jean » part), avec une virgule, une parenthèse, un chiffre, une mention ou un mot après le nom (« Paul Martin et son épouse » : « Paul » bloque aussi), ou de plus de deux mots pleins. Un export de logiciel de syndic tout en capitales met donc tous les prénoms courants de ses fiches parmi les mots qui bloquent (point P1-e) ; un prestataire d'un seul mot écrit sous une autre casse que sa fiche (« edf relance », « contrat KONE ») ; une marque enregistrée avec sa forme juridique et citée sans elle (« Otis » pour « Otis SAS ») ; un article suivi d'un mot courant qui, collés, font un nom de famille de la base, dès qu'un des deux porte une majuscule ailleurs qu'en début de phrase ou que le texte est en capitales (« Réparation de La Porte », « REMPLACEMENT DE LA PORTE », « Le Maire a signé » en milieu de phrase avec un « Laporte » ou un « Lemaire » ; en minuscules, « la porte » et « le maire » partent) ; des lettres en capitales à la suite qui épellent un sigle ou un nom court de la base (« Escaliers A B C D » avec « A.B.C. Plomberie ») ; un prestataire d'un seul mot qui est aussi un mot courant, un prénom ou le nom d'une personne de la base, sous toute graphie (« peinture orange vif » avec un prestataire « Orange », « Petit a payé » avec un prestataire « Petit » et une copropriétaire « Rose Petit ») ; un article suivi d'un prénom, quand une fiche porte ce prénom et un nom de famille neutre (« le jean du voisin » avec un « Jean-Pierre Le »). La réponse du modèle revient dans l'historique : s'il écrit un homonyme (« un petit dégât », « Cordialement, Michel »), la question suivante le fait demander (« plus haut dans la discussion ») ; tranché, il ne l'est plus jusqu'à la fin de la discussion ; sans fenêtre, la question suivante est refusée tant que la conversation porte ce tour. Le contexte de la base part avec chaque question d'un agent : un texte libre de la base (notification, motif du mandat, note, tâche) qui porte un tel mot (« Fuite dans le petit local vélos ») le fait demander à la première question de la discussion, même « Bonjour » (« dans un texte de la base joint à la question », sans nommer la fiche), puis plus ; sans fenêtre, il fait refuser toutes les questions tant qu'il n'est pas corrigé. Une clé d'objet qui porte un nom bloque de la même façon, sauf les noms de champ écrits par le code (`CLES_DU_CODE`), qui ne sont pas lus ; les clés des écrans de démonstration (mode démonstration seulement) n'en font pas partie et restent lues. (d) Signature ou salutation par le prénom, selon la façon dont la fiche est saisie (reprise n° 4 du 23/12/2026 ; dix fiches par format, prénoms courants, noms de famille qui ne sont pas des prénoms) : 1 refusée sur 10 pour « Prénom Nom », « M. et Mme Prénom Nom » et « Succession Prénom Nom » (0 avant la reprise n° 3 du contrôle adverse : « Bonjour Philippe, » avec la fiche « Philippe Roux », R5), 1 sur 10 pour « M. et Mme NOM Prénom » (0 avant la reprise du contrôle adverse du 23/12/2026 : dans « M. et Mme ROUX Philippe », un nom de famille de quatre lettres en capitales à côté d'un prénom courant peut être un sigle, comme « NPAI » ou « DCD », et le prénom bloque, M-B ; même règle pour une fiche « Prénom NOM » dont le nom de famille a trois ou quatre lettres, « Pierre BRUN », « Marie ROY », « Jean GAY », « Anne JOLY » : le prénom fait poser une question partout ; choix figé par un essai, reprise n° 2 du contrôle adverse, m-3 ; voir (f)) ; 10 sur 10 pour « NOM PRÉNOM » tout en capitales, « Prénom Nom (indivision) », « Indivision Prénom Nom », une fiche de trois mots pleins (« Jean Pierre Durand ») et « Prénom Nom et son épouse ». (e) Avec la base (c) : quatre tournures judiciaires sur six sont refusées (« Monsieur le Maire », « La Cour d'appel », « la Cour de cassation », « Le Maire et le Préfet » : la majuscule de « Maire » ou de « Cour » est l'indice d'un nom écrit en deux mots, et « Le Maire » est une graphie de « Lemaire ») ; un devis collé une ligne par poste part ; deux paragraphes (un courriel, un procès-verbal) qui partent écrits sur une seule ligne sont refusés 7 fois sur 10 une fois coupés en lignes de 50 à 90 caractères, parce qu'un article finit une ligne et qu'un mot courant ouvre la suivante (« de la », retour à la ligne, « porte » ; « Le », retour à la ligne, « bon ») : le retour à la ligne entre deux morceaux est l'indice qui fait refuser « Kerva », retour à la ligne, « liec », et rien ne distingue les deux cas (point P1-m). Un texte copié d'un PDF ou d'un courriel en texte brut, dans un cabinet dont la base porte un « Laporte » ou un « Legrand », est donc souvent refusé tant que ses lignes ne sont pas recollées. (f) Base du cabinet (reprise n° 5 du 23/12/2026) : deux cents copropriétaires qui portent les deux cents noms de famille les plus répandus en France, chacun avec un prénom courant, en fiches « Prénom Nom », dix prestataires et trois personnes de l'équipe. Soixante textes courants d'un administrateur provisoire (procès-verbal, courriel, devis) : 10 refusés (17 % ; « blanc » 5 fois, « petit » 3, « Lemaire » 2). Vingt phrases de devis et de procès-verbal qui portent un mot courant qui est aussi un nom de famille répandu (« carré », « léger », « brun », « boucher », « marchand », « Paris », « barré », « berger », « fontaine », « bonnet », « cousin », « charpentier », « roche », « boulanger ») : 18 refusées (90 %). Treize signatures ou salutations par un prénom : 7 refusées (54 %). Les cinquante-huit phrases de (b) : 21 refusées (36 %). Saisies avec le nom de famille en capitales (« Prénom NOM », « NOM Prénom », « M. NOM Prénom » ou « Mme Prénom NOM »), les mêmes fiches donnent 9 signatures sur 13 et 23 phrases sur 58 (7 et 21 sur `3325928e2` et dans la saisie « Prénom Nom ») ; textes et mots courants inchangés : douze des deux cents noms de famille ont quatre lettres ou moins (« Roux », « Brun », « Roy », « Gay »…), et la règle du sigle (M-B) fait douter de leur prénom (mesure du 23/12/2026, reprise n° 2 du contrôle adverse, m-3). Mesuré hors du dépôt avec des fiches de formats mêlés (60 % « Prénom Nom », 15 % de couples, 10 % « NOM Prénom », 5 % tout en capitales, 5 % de trois mots pleins, le reste « Prénom Nom (indivision) ») : 10 textes sur 60, 10 signatures sur 13 (77 %), 23 phrases sur 58 (40 %). (g) Comportements mesurés et non changés, à trancher (reprise n° 5) : la signature par son propre prénom, quand ce prénom usuel n'est pas dans la liste des 185 et que la personne qui écrit est dans la base (fiche « Prénom Nom » de l'équipe), est refusée pour les 63 prénoms essayés (« Florence », « Delphine », « Benoît », « Erwan »… : un prénom hors de la liste est un mot propre ; point P1-a) ; avec un prestataire « Total Energies » ou « TOTAL ENERGIES » (deux mots propres, aucune forme juridique), les six lignes de devis essayées qui portent « total » (« Total HT », « Montant total des travaux », « Sous-total »…) sont refusées, et depuis le 23/12/2026 aussi avec un prestataire « Total » d'un seul mot (avant, « Total HT … Total TTC » et « Total des charges » partaient réécrits ; point P1-h) ; une fiche « Prénom + initiale » fait bloquer son prénom même en minuscules : avec « Pierre D. », 4 phrases sur 6 (« en pierre de taille », « escalier en pierre », « Cordialement, Pierre », « rue Saint-Pierre ») ; avec « Rose K. », « marbre rose » ; avec « Jean M. », « porte un jean » (point P1-e). (h) Coût de la reprise n° 5, mesuré hors du dépôt : sur les 18 327 cas distincts de la sonde des fiches (18 473 lignes ; têtes de couple et de succession, formats de nom, mentions de fin ; chaque mot de la fiche cité seul), 1 086 passent de « part » à « refusé », aucun dans l'autre sens. Ce sont des fiches où un mot en capitales voisine avec une mention ou un autre nom (« MARTIN Paul (indivision) », « Paul MARTIN et son épouse », « MARTIN PAUL née Thomas ») : « Paul » bloque maintenant dans 606 cas, « Thomas » dans 323, « Martin » dans 157. Le retour sur B1 refuse de nouveau un prestataire d'un seul mot dont un payeur porte le mot : dans la base de cabinet d'une sonde, « le contrat d'entretien de la chaudière avec Dalkia », avec un payeur « DALKIA SA » (1 texte refusé sur 15 qui citent un nom sous une forme sûre, aucun avant) ; « Le contrat Kone » avec « KONE SA ». Prestataire d'un seul mot qui est aussi le mot d'une personne de la base, d'un payeur ou un prénom courant (prestataire « Petit » et copropriétaire « Rose Petit », prestataire « Kone » et payeur « KONE SA » depuis la reprise n° 5, prestataire « Martin ») : son champ du contexte est remplacé, le modèle répond « Prestataire 1 », l'écran rétablit « Petit », et cette réponse revient dans l'historique, où « Petit » n'est pas remplacé : la question suivante le fait demander (« plus haut dans la discussion »), une fois par discussion et par graphie ; sans fenêtre, toutes les questions suivantes de la conversation sont refusées jusqu'à une nouvelle conversation ; un essai fige ce comportement sans fenêtre (point P1-h). Une signature par son propre prénom est refusée quand ce prénom est un nom de famille de la base, le prénom d'une fiche qui ne montre pas son nom de famille, ou un prénom absent de la liste des 185 que porte une fiche, celle de la personne qui écrit comprise (g) ; écrire « Mme » ou « M. » devant, comme le message le conseille, la fait partir sous le pseudonyme de la fiche qui porte ce prénom (« Mme Nathalie » prend le pseudonyme de « Nathalie Martin »), que l'utilisateur soit ou non cette personne : le modèle lit alors une signature fausse (V7). (i) Lignes où « Mot ordinaire » n'est pas proposé (deux mots d'un même nom, règle `suite`, choix C3), mesurées hors du dépôt le 23/12/2026 : 5 des 18 questions de (a) (« belle vue » deux fois pour « SCI Belle Vue », « rue Saint-Michel, puis place Saint Michel », « le Mont-Blanc », « remplacement du zinc » pour « L'Atelier du Zinc ») ; aucune dans les autres mesures. Ces textes ne partent que réécrits (« Appartement avec Personne 1 sur la mer », « rue Personne 1, puis place Personne 1 »), la réponse les rétablissant, ou reformulés par la personne (L15). (j) Coûts connus, non mesurés (contrôle adverse du 23/12/2026) : le retrait des exceptions du mot d'un lot (P1-n) et du prestataire d'un seul mot en tête de phrase (L15) fait poser des questions de plus, non chiffrées ; un prestataire d'un seul mot que le modèle écrit en tête de phrase revient dans l'historique tel quel et fait poser la question à la question suivante, une fois par discussion et par graphie . Les lignes qui se recouvraient pour un même passage n'en font plus qu'une dans les cas relevés (reprise du contrôle adverse du 23/12/2026, m-3 : trois pour « Relance KERVALIEC, Ondine », cinq pour « `Signé : Anne-Sophie<br>Le Galloudec` »), pas partout : sur la sonde des fiches, 836 fenêtres montrent encore deux à quatre lignes pour un seul passage (nom collé, « OndineKervaliec » : la suite, « Ondine » et « Kervaliec » ; point ou tiret bas, « M. Le_Minh » : « Minh » et « Le_Minh » ; initiales, « J.P. Thomas a appelé. » : trois lignes), et 681 fenêtres montrent un extrait qui n'est pas le texte écrit (« Relance vers LeMinh envoyée hier. » pour « Le.Minh » ; dans 20, l'extrait porte un pseudonyme posé par le premier passage, « Relance vers Personne 1_Minh envoyée hier. ») ; chiffres inchangés par la reprise n° 2, écrits en limite (m-4) ; une graphie citée aussi hors de ce passage garde sa ligne (« `Ondine<br>Kervaliec`, puis Ondine a appelé » : deux lignes) ; la présentation (forme écrite en gras, lecture en second) est à valider par le référent métier (V16). (k) Coûts de la reprise du contrôle adverse, mesurés sur la sonde des fiches : le passage de deux mots d'un même nom ne s'étend plus au-delà d'une fin de ligne ou de phrase (m-1) ; un nom d'une source « nom complet seulement » écrit avec un « ; » entre chaque mot (« LE;GALLOUDEC;ANNE;SOPHIE », 44 formes) est refusé sans question, il partait « LE;Personne 1 » ; un export séparé par « ; » entre des champs de deux mots (« LE GALLOUDEC;ANNE SOPHIE;300 ») part comme avant. Un mot plein d'un nom écrit dans la même chaîne qu'une suite de ce nom tranchée « C'est un nom » fait refuser l'envoi s'il n'est pas lui-même tranché « C'est un nom », ou « Mot ordinaire » et écrit tout en minuscules, même quand il désigne quelqu'un d'autre (« DUFFOUR, Jean. Jean Moulin a appelé. » avec une fiche « Jean Duffour », refusé sans question) ; aucune forme de la sonde des fiches n'en est refusée de plus (M-A). Reprise n° 2 du contrôle adverse (M1) : après une suite tranchée « C'est un nom », les mots du nom qui sont aussi des mentions comptent parmi ceux qui ne doivent pas rester lisibles (« Virement reçu de Anne Sophie, épouse Grenier. » pour le payeur « MME GRENIER ANNE SOPHIE », « BUREAU, Ondine a appelé. Bureau doit 300 €. » pour « Ondine Bureau » : refusés ; ils partaient « Personne 1, épouse Grenier », « Copropriétaire 1 a appelé. Bureau doit 300 €. ») ; un nom de famille fait de mots neutres (« Lê » de « Minh Lê », « Le Du » de « M LE DU YVES MARIE ») compte quand il touche le pseudonyme par un séparateur qui n'est pas une simple espace (« Minh／Lê », « `Minh<br>Lê` », « `Minh&nbsp;Lê` »), ou quand il porte une majuscule ou un accent à deux mots au plus du pseudonyme, sans fin de ligne ni de phrase entre les deux (partout depuis la reprise n° 4, ci-dessous). Coût : « MINH, Lê a appelé, Le syndic aussi. » est refusé sans question (le « Le » du syndic est à deux mots) ; « Virement de MINH, Lê le 12 juin. » part « Virement de Copropriétaire 1 le 12 juin. » ; 46 formes de la sonde des fiches (« `Relance vers Minh&nbsp;Le envoyée hier.` ») sont refusées sans question, alors que la fenêtre laissait partir « `Copropriétaire 1&nbsp;Le` ». Reprise n° 3 du contrôle adverse (R2 à R4, mesures du 23/12/2026). R3 : ce contrôle lit le nom comme le contrôle final, dans toutes les chaînes du corps posté — lettres espacées, coupé d'un tiret ou d'une espace, en lettres barrées ou en petites capitales (« G a l l o u d e c », « Gal-loudec », « Gal loudec », « Ǥalloudec », « ɢᴀʟʟᴏᴜᴅᴇᴄ »), dans une autre chaîne que le pseudonyme (question précédente de l'historique, tâche, résolution voisine d'un procès-verbal : « Présente : Anne Sophie », puis « Le Galloudec vote contre »), avec un caractère invisible entre deux mots (espace sans chasse ou césure entre « SOPHIE » et « LE GALLOUDEC ») : l'envoi est refusé, avec la fenêtre comme avec la mémoire (il partait « ANNE Personne 1 GALLOUDEC ») ; une ligne d'un seul mot ou d'un mot collé tranchée « C'est un nom » compte comme une suite ; aucun chiffre de la sonde des fiches ni de (a) à (f) ne change (R3 avait pourtant un coût, vu à la reprise n° 4 : avec la mémoire, des fenêtres sans issue). R2 : le nom de famille neutre compte aussi près du pseudonyme d'une ligne d'un seul mot ou d'un mot collé (« Minh, épouse Lê, a appelé », « Minh née Lê », « Lê née Minh », « `MINH&shy;LÊ` », « `MINH&zwnj;LÊ` » : refusés ; ils partaient « Copropriétaire 1, épouse Lê »). Mesure sur 755 formes par nom (151 séparateurs, cinq ordres et casses ; sonde hors du dépôt), envois partis avec le pseudonyme et le nom neutre lisible : « Minh Lê » 22 (120 sur `700452b41`), « Thi Do » 22 (118), « Rémi-Loïc Le » 22, payeur « M LE DU YVES MARIE » 16 (20), « Anne Le » 14, « Awen Le Dû » et « Maria Da Costa » 0 ; sur `3325928e2`, 14, 14, 14, 8, 14 et 0. Restent, écrits en limite : derrière une civilité, sans fenêtre, comme sur `3325928e2` (« Mme Minh, née Lê » et « Lê M. Minh a appelé » partaient aussi, demandés depuis le 25/12/2026, ci-dessous ; « Mme Anne Sophie, épouse Grenier, a payé. » part « Personne 1, épouse Grenier, a payé. » pour le payeur « MME GRENIER ANNE SOPHIE ») : à soumettre au responsable du projet ; à plus de deux mots du pseudonyme ou derrière deux-points, comme pour une suite (« Minh et son épouse Lê », « Lê nom : Minh », « Yves Marie et son épouse Le Du ») : huit formes de plus que sur `3325928e2` pour quatre des sept noms, que `3325928e2` refusait (refusées depuis la reprise n° 4). R4 : une mention de la liste `MENTIONS_SANS_NOM` (mot d'un lot, fonction ou qualité, lien de famille, local, état d'un dossier : « lot », « bat », « syndic », « locataire », « usufruitier », « gérant », « fille ») ne compte plus parmi les mots du nom quand elle tient la place d'une mention dans la fiche d'une personne (depuis la reprise n° 4 ; R4 l'écartait partout et rouvrait M1, ci-dessous) ; les mentions qui sont des noms de famille répandus (« Grenier », « Bureau », « Maison », « Place », « Cadet », « Juge », « Maire », « Gardien ») n'y sont pas et comptent toujours. « Mot ordinaire » sur sa ligne laisse partir le texte, le nom sous pseudonyme et la mention en clair (« MARTIN, Paul a appelé pour le lot 12. » part « Copropriétaire 1 a appelé pour le lot 12. ») ; avant, il faisait refuser l'envoi, et seul « C'est un nom » le laissait partir (« le Copropriétaire 1 12 ») : de même pour les six autres textes du contrôle adverse (« LANVAUX, Gwendal viendra avec sa fille. », « KERBRAT, Yann a vu le gérant du commerce. », « LHOSTIS, Soizic : son locataire est parti. », « LEGOFF, Erwan est usufruitier du lot. », « Martin, Paul : relancer aussi le syndic pour le lot 3. », « KERVALIEC, Ondine signale une fuite côté bat B. »). Reprise n° 4 du contrôle adverse (24/12/2026 ; critère : est majeur un défaut introduit depuis `3325928e2`, qui refusait tous les textes ci-dessous). Mentions : R4 rouvrait M1, car la liste porte aussi des noms de famille (« Lot », « Mineur », « Majeur », « Fond », « Junior », « Bailleur », « Gauche ») : « Virement reçu de Anne Sophie, épouse Lot. » partait « Virement reçu de Personne 1, épouse Lot. » pour le payeur « MME LOT ANNE SOPHIE », et « MINEUR, Paul a appelé ; Mineur rappellera. » partait avec « Mineur » pour « Paul Mineur ». Une mention n'est plus écartée que dans la fiche d'une personne, quand chacune de ses occurrences suit deux mots pleins hors de la liste dont un peut être le nom de famille (« Paul Martin - LOT 12 », « Erwan Legoff usufruitier » ; règle resserrée le 25/12/2026, ci-dessous) ; jamais pour un payeur, un libellé de compte ou une société ; les mots de métier d'un nom qui n'est pas celui d'une société comptent aussi (« MME NOTAIRE ANNE SOPHIE »). Mesure sur 178 mots (la liste et cinq mots de métier), en payeur « MME X ANNE SOPHIE » (deux textes) et en copropriétaire « Paul X » (suite « C'est un nom », « X » « Mot ordinaire ») : sur `2e1816abe`, 174 à 177 mots partaient avec le nom selon le motif ; ici, aucun, sauf « Veuve » en payeur (« MME VEUVE ANNE SOPHIE » : lu comme une civilité en tête, que `3325928e2` ne lit pas non plus comme un nom ; le texte y part aussi). Les sept textes de R4 partent toujours, mention en clair. Nom de famille neutre, quand il finit la fiche (« Minh Lê », « Awen Le Dû ») ou ouvre un libellé devant des prénoms courants (« M LE DU YVES MARIE ») : écrit avec une majuscule ou un accent, il est cherché dans toutes les chaînes ; en minuscules sans accent, seulement collé au pseudonyme (« Minh a appelé hier. Lê rappellera demain. », « Prénom : Minh⏎Nom : Lê », « Yves Marie a payé pour la famille Le Du. », « FILS, Ondine a appelé. Fils doit 300 €. » : ils partaient ; refusés, puis demandés depuis le 25/12/2026, fin de L14). Sonde des phrases du contrôle adverse : 18 fuites sur `2e1816abe`, 0 ici ; sonde des séparateurs (755 formes par nom) : « Minh Lê » 14, « Anne Le » 14, « Awen Le Dû » 0, payeur « M LE DU YVES MARIE » 8, « Rémi-Loïc Le » 14, « Thi Do » 14, « Maria Da Costa » 0 (22, 14, 0, 16, 22, 22, 0 sur `2e1816abe`) : ceux qui restaient partaient sans fenêtre, comme sur `3325928e2` (« Lê M. Minh a appelé », demandé depuis le 25/12/2026, ci-dessous). Suites : une suite étendue au prénom composé d'une autre fiche est récrite sous la fiche dont elle porte tous les mots (« Martin, Anne-Sophie a appelé. » avec « Anne Martin » et « Anne-Sophie Martin » était rétablie « Anne Martin a appelé. ») ; étendue au-delà d'une virgule (« Duffour, Jean, Paul ont appelé. »), aucune fiche n'est choisie et l'envoi est refusé sans fenêtre (il partait rétabli « Jean Duffour ont appelé. »). Sonde des suites du contrôle adverse (huit jeux de fiches, 71 textes, tout « C'est un nom ») : 53 envois partis (43 depuis le 25/12/2026 : dix textes à parenthèses, « Duffour (Jean Paul) a appelé. », sont refusés sans fenêtre), dont 10 sans fenêtre comme sur `3325928e2`, tous rétablis sous la fiche dont les mots sont écrits ; sur `2e1816abe`, 57 partaient, dont 33 rétablis sous une autre fiche ou avec un mot avalé. Mémoire : la fenêtre ne s'ouvre plus quand un nom gardé d'un tour précédent fait refuser les deux réponses (« Ondine », puis « On&shy;dine ») : refus avant la fenêtre, comme `3325928e2` ; « Le pe&shy;tit mur », « Le peti&#116; mur » et « Le char&shy;pentier », lus en minuscules, partent depuis la relecture du 25/12/2026 s'ils sont tranchés « Mot ordinaire ». Reste, écrit ici : « Mot ordinaire » sur une autre graphie, écrite avec une majuscule, d'un mot d'un nom tranché « C'est un nom » (dans l'envoi ou plus tôt dans la discussion) fait refuser l'envoi (« Kerbrat a payé. KERBRAT est à jour. ») : le choix déborde de sa graphie, dans le sens de la prudence. Tout en minuscules, « Mot ordinaire » est suivi depuis la relecture de la page de validation (25/12/2026) : « Le petit mur est à reprendre. » après « Petit » tranché « C'est un nom » part tel quel ; il était refusé (P13, réglé). La même relecture donne une ligne à un mot du nom qui n'ouvre pas la fenêtre seul (« Pascal » à côté de « Durand », « jean » à côté de « Durand » pour « Jean Durand ») ; « Mot ordinaire » sur « Pascal », écrit avec sa majuscule, reste refusé quand « Durand » est tranché « C'est un nom » ; quand le texte porte une suite de deux mots de ce nom (« Durand, Pascal. Pascal a rappelé. », ou « Relance DUFFOUR, Jean. » puis « Jean a rappelé. »), le refus vient avant la fenêtre tant que « Pascal » n'a pas été tranché « C'est un nom » plus tôt dans la discussion ; une suite d'une autre personne (« Relancer KERBRAT, Yann. ») n'y change rien. Prix de cette ligne : un texte ordinaire peut poser deux questions (« Le petit local à vélos est repeint en rose. » avec « Rose Petit » : « petit » et « rose ») ; « Pascal » gardé « C'est un nom » dans la discussion désigne la fiche partout où il est écrit (« Pascal Lemoine, le plombier » part « Copropriétaire 1 Lemoine, le plombier », « la rue Pascal » part « la rue Copropriétaire 1 »), sauf dans un nom de copropriété cité seul (« la copropriété Jean Moulin est en travaux » avec « Moulin » gardé ; s'il est aussi cité hors de ce nom dans le même envoi, les deux sont remplacés) ; écrit en morceaux, il est remplacé (« Ro-se » avec « Rose Petit ») ; coupé par une espace ou un retour à la ligne (« Pas⏎cal »), collé ou encodé, il ne peut pas l'être et l'envoi est refusé (« dossierPaul.pdf » avec « Paul Blanc », « Paul » tranché « C'est un nom » ; de même un nom de famille neutre, « dossierFils.pdf » avec « Paul Fils »). Au pluriel, un prénom part sous un pseudonyme à part (« Les Pascals » → « Les Personne 1 »). Un prénom absent de la liste des prénoms courants et le petit mot qui le suit, quand ils en forment un de la base (« Je sais que Ann a payé » avec « Anna Durand », « Durand » « C'est un nom ») : la ligne « Ann a », et un refus quelle que soit la réponse ; un prénom de la liste n'a pas de ligne (« Jean ne doit rien » avec « Jeanne Durand » part). « `L&ecirc;` » se lit « Le » : tranché « Mot ordinaire », il part, même avec « Lê » tranché « C'est un nom ». Un prénom protégé par le nom d'une copropriété (« Résidence Pascal ») n'a pas de ligne : « Pascal a rappelé. » part tel quel. Deux pseudonymes identiques séparés par un simple retour à la ligne n'en font qu'un (« Jean Duffour », ligne suivante « Jean Moulin », avec « Jean » gardé « C'est un nom » : « Copropriétaire 1 Moulin ») ; c'était déjà le cas pour un nom de famille. Dernière ronde (décision du 25/12/2026 : « dans le doute, refuser » ; `3325928e2` refusait les textes ci-dessous, et chaque refus vient avant la fenêtre quand aucune réponse ne laisse partir le texte). Mentions : une mention n'est plus écartée des mots du nom que derrière un prénom simple et un nom de famille, sans trait d'union entre eux (deux mots pleins, pas un de plus), et si la fiche l'écrit comme une mention : mot d'un lot suivi de son numéro ou de sa lettre (« LOT » en capitales seulement derrière un tiret, une virgule ou une parenthèse), mention derrière « son », « sa » ou « ses », ou en minuscules derrière deux mots à majuscule. Avant, un second prénom suffisait : « Jean-Louis a appelé hier. Majeur doit 300 €. » partait « Copropriétaire 1 a appelé hier. Majeur doit 300 €. » pour « Jean-Louis Majeur », de même « Marie-Claire Mineur », « Pierre-Antoine Fond », « Jean-Martin Mineur », « Gwendal Yann Lot ». Coût, avec un texte qui écrit aussi la mention : « Jean-Louis Martin - LOT 12 » ou « Paul Legoff LOT 12 », « MARTIN, Jean-Louis a appelé pour le lot 12. », « Mot ordinaire » sur « lot » faisait refuser l'envoi, et seul « C'est un nom » le laissait partir (« pour le Copropriétaire 1 12 ») ; depuis la relecture du 25/12/2026, « lot » en minuscules tranché « Mot ordinaire » part, et les refus mesurés ci-après, comptés avant elle, ne valent plus que pour une mention écrite avec une majuscule. Mesure hors du dépôt sur 900 couples de fiche à mention et de texte qui écrit la mention (six prénoms, six noms, cinq mentions, cinq écritures) : 642 refusés avec « Mot ordinaire » (0 sur `f39632591`, 900 sur `3325928e2`), dont 192 des 450 à prénom simple ; aucun refus de plus sur les 900 textes sans la mention. Civilités : « Maître », « Docteur » et « Veuve » qui ne sont pas en tête de la fiche comptent parmi les mots du nom (« Anne-Sophie Maître » : « Copropriétaire 1 a appelé hier. Maître doit 300 €. » partait) ; coût : avec « Mme Ondine Kervaliec veuve Morvan », « Veuve » écrit ailleurs dans le texte a sa ligne. Un nom de famille neutre suivi d'une mention aussi (« Minh Lê - LOT 12 », « Awen Le Dû (locataire) » ; sans la mention, il l'était déjà). Passage qui coupe une paire de signes (« Martin (Anne Sophie) a appelé. ») : refusé sans fenêtre, il partait « Copropriétaire 1) a appelé. », rétabli « Anne-Sophie Martin) a appelé. » (L4). Réponses contraires sur un même passage : refusées (« La Marche » et « Marche », ci-dessus dans la description de la fenêtre). Restent, écrits ici, avec leur pseudonyme à côté, dans des textes que `3325928e2` refusait à cause du prénom : un nom de famille enregistré en minuscules derrière deux prénoms à majuscule dont un absent de la liste (« Gwendal Yann majeur » : 186 des 726 textes de cette écriture dans une sonde hors du dépôt, 33 mentions, onze prénoms, douze écritures de la fiche, deux textes, toutes les réponses ; sur les 8 712 textes de la sonde, 190 partent ici avec la mention lisible à côté du pseudonyme, 7 088 sur `f39632591`), et un mot d'un lot numéroté porté comme nom de famille (« Gwendal Yann Bat 3 »). « Fils » en tête d'une fiche à deux prénoms (« Fils Gwendal Yann ») et un nom de famille neutre collé en capitales (« LEDU » pour le payeur « M LE DU YVES MARIE ») partaient aussi ; demandés depuis le 25/12/2026 (ci-dessous). Sonde des fiches (19 647 formes, rejouée sur `f39632591` et ici) : 9 346 questions, 770 refus sans question, 894 refus tout tranché « C'est un nom », dont 124 après la fenêtre, comme sur `2e1816abe` et `f39632591` ; 334 refus de « Mot ordinaire » après la fenêtre et 864 fenêtres de deux lignes ou plus (334 et 840 sur `2e1816abe` ; 328 et 643 sur `f39632591`, où m6 cachait des mots) ; aucune fenêtre où tout « C'est un nom » et tout « Mot ordinaire » font refuser l'envoi, aucun envoi parti que `3325928e2` relit comme portant encore un nom. Mesures (a) à (f) rejouées : mêmes questions, mêmes lignes, aucun refus de plus. Question du 25/12/2026 (décision du responsable du projet : « demande dans la fenêtre au lieu de refuser »). Quand une fiche est désignée dans l'envoi, les mots neutres de son nom de famille encore lisibles ont leur ligne (`neutresDeFamille`, `neutresRestes`), quelle que soit leur place (« LÊ Minh », « Paul Fils ou sa fille », « Paul Son - LOT 12 », « LEDU »). Fiche tranchée « C'est un nom », dans la fenêtre ou plus tôt dans la discussion : tous, avec une majuscule ou un accent, y compris un titre, une forme juridique ou une civilité hors de la tête (« Paul Sas », « Paul Monsieur »). Fiche seulement remplacée d'office : de même pour un mot qui ne peut être qu'un nom (« LÊ Minh ») ; pour une particule ou un article possible (« LE GOFF YANN », « Le Minh Thi »), seulement avec une majuscule au milieu d'une phrase ; jamais pour un titre. Pas de ligne pour la particule qui suit un prénom (« Le » de « Yann Le Goff »), ni pour une mention détachée d'un nom complet ou écrite après « et » (« MARTIN PAUL - EN VENTE », « ET SA FILLE »). La réponse donnée à « Le » ne vaut pas pour « Le Goff », qui a sa ligne. Coût : avec « LÊ Minh » désigné, « Le lot 12 est vendu. » ou une réponse de l'agent qui commence par « Le solde… » pose une question, une fois par discussion (« Mot ordinaire » reste en mémoire) et à chaque envoi sur un écran sans discussion. Mesuré hors du dépôt par l'envoi réel ; entre parenthèses, la version qui refusait (`9acc2912e`), puis celle d'avant (`a2046db86`). 75 fiches, 46 phrases, cinq situations, 17 250 textes : 3 537 fenêtres (3 171, 3 411), 1,04 ligne par fenêtre (1,00, 1,00), deux au plus, jamais de seconde fenêtre ; refus sans fenêtre ou après les réponses naturelles : aucun (579, 100). Discussions de trois tours (2 231 tours, une base de cabinet, mémoire et historique) : une question sur 12,4 % des phrases ordinaires (1,8 % sur `a2046db86`), un refus (83 sur `a2046db86`). Selon la taille de la base (25/12/2026, hors du dépôt, fiches « Prénom Nom » ; les 75 fiches ci-dessus sont lues une à la fois) : 58 questions ordinaires qui ne citent personne n'ouvrent aucune fenêtre avec 1, 40 ou 200 fiches ; soixante textes courants (procès-verbal, courriel, devis) en ouvrent 0, 8 (13 %) et 10 (17 %). Avec 200 fiches et deux de plus qui portent leur numéro de lot (« GARNIER THIERRY - LOT 7 »), « lot » est demandé à son tour : 4 questions sur 58 (7 %), 12 textes sur 60 (20 %), et 17 discussions de cinq questions sur 58 (29 %), une seule fois dans chacune. 25 noms de famille neutres, 22 formes de fiche, sept textes, un cas sur trois, toutes les réponses : aucun mot parti avec une majuscule ou un accent sans avoir été tranché « Mot ordinaire » (405, 2 268), sauf 259 titres d'une fiche seulement remplacée d'office (« Paul Sas »). Limites acceptées : un sigle ou une abréviation porté comme nom (« Paul Sarl ») ; une lettre seule (« Paul Y ») ; un nom de famille qui est aussi un nom protégé (« Résidence Lê ») ; une particule entre un prénom et un mot propre (« Minh Le Kerbrat », même forme que « Yann Le Goff » ; « Lê » avec son accent est demandé) ; un texte encodé au milieu d'un mot (« Marche&shy;pied » : « C'est un nom » fait refuser l'envoi) ; un mot tout en minuscules et sans accent (« ledu rappellera ») ; « Le doit 300 € » en tête de phrase quand « Le Minh Thi » n'est écrit qu'en entier. Une mention que la fiche n'écrit pas comme une mention (« MARTIN PAUL - EN VENTE », « DA COSTA MANUEL - VENDU », « GARNIER THIERRY - GARAGE 3 », « M. LAURENT (AU 2E ETAGE) ») compte comme un mot du nom : écrite aussi dans l'envoi ou la discussion avec une majuscule (« Vente prévue le 14 mai. »), « Mot ordinaire » sur elle et « C'est un nom » sur « Martin » font refuser l'envoi, comme sur `a2046db86` ; tout en minuscules (« La vente est prévue le 14 mai. »), elle part depuis la relecture du 25/12/2026. Refusés sans fenêtre, comme sur `3325928e2` et `a2046db86` : « Garnier (Thierry) a payé. », « Garnier (lot 7) doit 300 €. » pour « GARNIER THIERRY - LOT 7 », « MARTIN PAUL (EN INDIVISION) » cité en entier, « Anne a payé. Voir avec Le Du. » pour « Anne Le Du ». Avec « GARNIER THIERRY - LOT 7 », « Relancer Garnier, lot 7. » part « Relancer Copropriétaire 1 7. » : le mot « lot » passe avec le nom, tant qu'il n'a pas été tranché « Mot ordinaire ». Avec « DE SOUSA MARIA » et « SOUSA JOSÉ », « De Sousa » écrit avec sa majuscule désigne la première seule, même en tête de phrase (« De Sousa, aucune nouvelle. ») ou dans un texte en capitales (« SOLDE DE SOUSA »), où « de » peut être la préposition ; la ligne montre le passage entier. Un petit mot de la fiche voisin du nom, ou le prénom qui ouvre la phrase suivante, passe avec le nom : « Relancer Durand par courrier. » part « Relancer Copropriétaire 1 courrier. » pour « Mme Durand par son fils », et « Relancer Durand. Pascal est au courant. » part « Relancer Copropriétaire 1 est au courant. » pour « Pascal Durand » ; la ligne montre le passage entier (« Durand par », « Durand. Pascal »). |
| L15 | Faux remplacements : texte ordinaire réécrit à tort. Deux mots courants qui se suivent et forment, dans un ordre ou dans l'autre, le nom complet d'une fiche : « mosaïque rose petit format » et « le petit rosé du buffet » avec une copropriétaire « Rose Petit » partent sous la forme « Copropriétaire 1 » et reviennent avec le nom de la fiche. Une rue qui porte le nom complet d'une personne de la base (« 3 rue Armel Moulin ») part sous la forme « 3 rue Copropriétaire 1 » ; la réponse la rétablit telle quelle si elle était écrite dans l'ordre de la fiche, dans l'ordre de la fiche sinon. Rien ne fuit, mais le modèle lit une phrase fausse. Le corpus fige ces cas. Une fonction écrite avec une majuscule après une civilité et un article, quand elle n'est pas dans la liste des fonctions (`FONCTIONS`, environ quatre-vingts mots : président, liquidateur, gestionnaire, huissier, comptable…), part sous la forme « Personne N » (« Madame La Paysagiste » → « Personne 1 ») et revient telle qu'elle a été écrite. Un prestataire d'un seul mot dont le nom est aussi un mot ordinaire, écrit avec sa majuscule au milieu d'une phrase, quand ce mot n'est dans aucune des listes de mots courants et n'est le mot d'aucune personne de la base (prestataire « Total » : « Le montant Total des charges » part sous la forme « Le montant Prestataire 1 des charges » ; prestataire « Orange » : « La peinture Orange vif » sous la forme « La peinture Prestataire 1 vif »). En tête de texte, de ligne ou de phrase, après « : » ou un tiret, et dans une suite de mots en capitales (« Total des charges : 1 200 € », « Total HT », « TOTAL TTC », « Orange vif pour la porte du hall »), il n'est plus remplacé depuis le 23/12/2026 : une question est posée ; en minuscules ou sous une autre casse, de même (L14). S'il est aussi le mot d'une personne de la base, un prénom courant, un mot de métier ou un mot-outil, il n'est jamais remplacé (reprise n° 3 du 23/12/2026) : une question est posée, sauf pour un mot de métier ou un mot-outil, qui part en clair (L7). Quand un payeur, un bénéficiaire ou la partie d'un sinistre porte le même mot (« TOTAL SA », « ORANGE », « KONE SA »), le prestataire n'est pas remplacé et une question est posée (reprise n° 5 du 23/12/2026, retour sur la reprise n° 4 : elle le remplaçait, « Total HT : 3 330,00 € » partait sous la forme « Prestataire 1 HT : 3 330,00 € »). Mot ordinaire tranché « C'est un nom » (décision du 23/12/2026) : il part sous pseudonyme, comme un nom (« Reprendre le petit mur » devient « Reprendre le Copropriétaire 1 mur » avec une copropriétaire « Rose Petit » ; « Copropriétaire 1 ou Copropriétaire 2 » si deux fiches portent le mot), et la réponse le rétablit avec le nom de la fiche (« le copropriétaire Rose Petit mur »). Un mot tranché « Mot ordinaire » qui est aussi un mot de deux mots d'un même nom tranchés « C'est un nom » dans la même chaîne ne part plus sous pseudonyme : l'envoi est refusé (« Petit mur à reprendre ; PETIT, Rose a rappelé. », « Petit » tranché « Mot ordinaire » ; tout en minuscules, « Reprendre le petit mur ; PETIT, Rose a rappelé. » part depuis la relecture du 25/12/2026 ; reprise du contrôle adverse du 23/12/2026, m-2 et M-A : il partait « Reprendre le Copropriétaire 1 mur ; Copropriétaire 1 a rappelé. »). Un prestataire enregistré sous un seul mot, tranché « C'est un nom » sous une autre graphie que sa fiche, part sous son pseudonyme (« lostanvec passe jeudi » → « Prestataire 1 passe jeudi » pour « Ets. Lostanvec », rétabli « Ets. Lostanvec passe jeudi » ; m-5 : il partait « Personne 1 », que le modèle ne reliait pas au prestataire du contexte). Quand une autre source porte aussi ce mot, il part sous les deux pseudonymes (« Kone » : prestataire, et payeur « KONE SA » de la base du corpus, « Personne 1 ou Prestataire 1 », rétabli « KONE SA ou Kone » ; reprise n° 2 du contrôle adverse, m-7 : il partait « Personne 1 », rétabli « KONE SA »). Un nom collé en une seule casse et tranché « C'est un nom » part sous le pseudonyme du nom de la base fait exactement de ses morceaux, dans un ordre ou dans l'autre, que la fenêtre montre en lecture (« PIERRESTERVINOU », « pierrestervinou », « Facture_PIERRESTERVINOU.pdf » → « Prestataire 1 », rétabli « Pierre Stervinou » ; « JEANLOZACH » → « Prestataire 1 », rétabli « Jean Lozach Couvreur » ; « LEMINH » → « Copropriétaire 1 », rétabli « Minh Le » ; « MARIETREMEUR » et « TREMEURMARIE » rétablis « Marie Trémeur », « YVESMARIETREMEUR » rétabli « Yves-Marie Trémeur ») ; s'il n'y a aucun nom de cette sorte, ou plusieurs, aucun n'est choisi : il part sous la liste des pseudonymes des noms dont les mots le font (« MARIEKERVELLA » avec « Marie-Anne Kervella » et « Anne-Marie Kervella » : « Copropriétaire 1 ou Copropriétaire 2 », que la fenêtre montre en lecture reliés par « ou »). Un mot tranché « C'est un nom » que portent plusieurs fiches, prestataires compris, part sous la liste de leurs pseudonymes. Reprise n° 2 du contrôle adverse (M3) : le mot collé était lu par son prénom seul, et « C'est un nom » posait le pseudonyme d'une autre fiche de ce prénom (« PIERRESTERVINOU » rétabli « Pierre Morlaix », « JEANLOZACH » rétabli « Jean P. Duffour »). Reprise n° 3 (R1) : il était lu comme le premier nom enregistré dont les mots le font, même s'il n'en couvrait qu'une partie (« MARIETREMEUR » rétabli « Yves-Marie Trémeur », enregistrée avant « Marie Trémeur » ; « PIERREMORVAN » rétabli « Jean-Pierre Morvan » à côté d'une fiche « Pierre Morvan ») ; la phrase « aucune depuis » de la reprise n° 2 ne valait que pour les 32 fiches sondées. Mesure après R1 (sonde hors du dépôt, chaque fiche de deux ou trois mots collée dans deux ordres et deux casses) : des 176 mots collés de la base du corpus, aucun n'est rétabli sous le seul nom d'une autre fiche (4 sur `700452b41`) ; avec cinq fiches voisines ajoutées (196 formes : « Jean-Pierre Morvan » et « Pierre Morvan », « Anne-Marie Kervella » et « Marie Kervella », « Jean Duffour » à côté de « Jean P. Duffour »), 4 (16 sur `700452b41`), toutes des graphies de « JEANDUFFOUR » sondées pour « Jean P. Duffour » et rétablies « Jean Duffour », la fiche voisine dont elles sont exactement le nom : le bon choix. Sur `3325928e2`, 4 des 176 partent sans fenêtre, les autres sont refusés. Derrière une civilité, un mot porté par plusieurs fiches part sous le pseudonyme d'une seule, sans question, comme sur `3325928e2` (« M. Pierre » part « Copropriétaire 1 », rétabli « Pierre Morlaix », alors que le prestataire « Pierre Stervinou » porte aussi ce prénom ; de même « Mme Nathalie », L14 h et V7) : la règle des porteurs multiples (« A ou B ») ne vaut que pour une graphie tranchée dans la fenêtre ; à trancher par le responsable du projet. Une suite écrite avec l'octet « %20 » d'une adresse web part sous pseudonyme collé à l'octet et revient rétablie (« Kervaliec%20Ondine%20P » → « Copropriétaire 1%20P », « SCI%20Ondine%20Kervaliec » → « SCI%20Copropriétaire 1 » ; reprise n° 2, m-5 : le premier ne revenait pas rétabli, une espace était ajoutée au second ; 100 formes de la sonde des fiches). Un nom écrit avec une balise ou une entité entre ses mots, tranché « C'est un nom », part avec un pseudonyme par mot, de part et d'autre du séparateur (« `Ondine<br>Kervaliec` » → « `Copropriétaire 1<br>Copropriétaire 1` », « `Ondine <b>Kervaliec</b>` » → « `Copropriétaire 1 <b>Copropriétaire 1</b>` ») ; une particule, qui n'est pas un mot plein, y reste (« `Anne-Sophie<br>Le Galloudec` » → « `Copropriétaire 1<br>Le Copropriétaire 1` ») ; un nom collé à un trait bas et à des chiffres peut partir mêlé d'un autre pseudonyme (« M. Le_Minh2026 » → « Personne 1_Copropriétaire 1 2026 » pour « Minh Lê »). Aucun mot plein du nom ne part, mais le modèle lit deux personnes là où il y en a une (reprise du contrôle adverse du 23/12/2026). Deux mots d'un même nom qui sont du texte ordinaire (« belle vue » pour « SCI Belle Vue », « rue Saint-Michel », « du zinc » pour « L'Atelier du Zinc ») n'offrent que « C'est un nom » (choix C3) : ils partent réécrits (« Appartement avec Personne 1 sur la mer »), ou la personne revient au message et reformule (L14 i). Normalisation du texte envoyé : tout texte qui part est normalisé, qu'il cite un nom ou non. Les caractères de format sont retirés (césure conditionnelle, espace sans chasse, marques de sens, liant sans chasse des émojis composés), les lettres de compatibilité dépliées (ligatures « ﬁ », lettres pleine chasse « Ｒ », « ſ »), puis le texte est mis en forme composée NFC (« e » suivi d'un accent combinant devient « é ») ; les caractères réservés U+E000 à U+E003 sont retirés. « Ofﬁce notarial » part sous la forme « Office notarial », un mot coupé par une césure invisible sans elle, une famille d'émojis en trois émojis séparés. La réponse n'est pas ramenée à la forme d'origine, et « Mot ordinaire » envoie le mot tel qu'il est après cette normalisation. Exposants, espaces insécables, guillemets et points de suspension ne changent pas (« m² », « 3ᵉ étage »). Deux mots d'une note écrite dans le champ du nom peuvent être pris pour deux mots du nom (seul « C'est un nom » est proposé) : « VU LE DEVIS » avec « Kerbrat Anne (vu le 12/03) ». |

## Suite prévue

Brancher la succursale sur Supabase (base multi-utilisateurs, droits RLS par cabinet) à la place de la base locale,
puis remplacer les actions « Simulation » par de vraies actions (envoi de courriers, signature, banque…).
Toute migration de la base de production nécessite une validation explicite.
