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
| `AJ_CABINETS_IA_TEXTE` | les cinq assistants (Fixy, Max, Léa, Tempo, Alfredo) et le projet de PV | la question, l'historique et le contexte de la base locale |
| `AJ_CABINETS_IA_PIECES` | la lecture de factures et l'analyse de devis | la pièce entière (fichier de la facture, texte collé du devis) |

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
  (tout traitement ajouté plus tard dans ces deux fichiers, pseudonymes compris, vient après lui). Ces attributs ne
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

## Suite prévue

Brancher la succursale sur Supabase (base multi-utilisateurs, droits RLS par cabinet) à la place de la base locale,
puis remplacer les actions « Simulation » par de vraies actions (envoi de courriers, signature, banque…).
Toute migration de la base de production nécessite une validation explicite.
