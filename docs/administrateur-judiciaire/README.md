# Succursale « Administrateur Judiciaire »

Logiciel du syndic judiciaire / administrateur provisoire de copropriété (loi du 10 juillet 1965, décret du
17 mars 1967), séparé du logiciel Syndic. Il reprend à l'identique la maquette
**« VitFix Syndic Judiciaire » v0.13.1** (application React autonome de 76 écrans).

- Route : `/administrateur-judiciaire` (et `/fr/…`, `/pt/…` par réécriture). Navigation interne par ancre (`#cockpit`, `#mandats`…).
- Accès : réservé aux comptes **syndic** (`role` = `syndic` ou `syndic_*` dans `app_metadata`) et au `super_admin`
  (`middleware.ts`). Non connecté → connexion syndic (`/syndic/login`, qui ramène ensuite au tableau de bord syndic :
  rouvrir l'adresse de la succursale) ; autre rôle → `/auth/login`, qui renvoie vers son propre espace.
  Tests : `tests/administrateur-judiciaire/acces-middleware.test.ts`.
- Activation : `lib/administrateur-judiciaire/flag.ts` — `ADMINISTRATEUR_JUDICIAIRE_LIVE = true` : la route est
  servie en production (derrière la connexion ci-dessus). Le repasser à `false` la retire (404 en production,
  accessible en développement) sans supprimer de code.
- Jamais indexée (`robots` noindex + en-tête `X-Robots-Tag`).
- Données : base locale du navigateur (IndexedDB via Dexie, base `vitfix-administrateur-judiciaire`), mode
  **démonstration** (date figée au 04/06/2026, jeu de données de démo) ou **données réelles** (date du jour, base vide).
  Aucune donnée n'est envoyée au serveur à ce stade, sauf la boucle prestataire ci-dessous.
- Boucle prestataire (écran « Ordres de service ») : « Envoyer au prestataire » transmet une intervention à un
  prestataire Vitfix du cabinet (fiche `syndic_artisans` avec compte), **réellement, même en mode démonstration** :
  mission `syndic_missions` sans signalement (`demandeur_role = 'administrateur_judiciaire'`), ordre de mission dans
  Messagerie > Pro du prestataire (`metadata.origine`, numéro `reference_aj`), comme une mission du Syndic v54. Le
  statut, les échanges et les documents du prestataire reviennent dans « Suivi prestataire » (rafraîchi toutes les
  15 s). Route `app/api/administrateur-judiciaire/ordres-prestataire` (cookie, rôle syndic ou super admin), règles
  dans `lib/administrateur-judiciaire/ordres-prestataire.ts` ; côté client, seuls des types sont importés de
  `lib/syndic/`, plus la marque des ordres (`lib/syndic/ordres-module-judiciaire.ts`, fichier sans dépendance).
  Tests : `tests/api/administrateur-judiciaire-ordres-prestataire.test.ts`,
  `tests/administrateur-judiciaire/ordres-service-vitfix.test.tsx`.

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

La marque est réservée en écriture : la création d'une mission depuis l'espace Syndic la refuse (400, « Valeur
réservée »), et la validation d'une demande qui la porterait donne une mission sans rôle de demandeur.

**Ce qu'il ne fait pas.**

- Les mêmes comptes lisent toujours ces ordres par la route du module (`ordres-prestataire`). La restriction des
  personnes ne vient pas de ce cloisonnement : elle dépend du contrôle d'accès de la route du module.
- Le sens inverse repose sur `filOrdre` seul : la route du module lit les messages de toutes les conversations du
  cabinet, puis ne renvoie que les fils du module. Un échange du Syndic qui suit un ordre du module dans la conversation
  entre encore dans le fil « Suivi prestataire » (cas figé par un test, question posée au référent métier).
- L'assistant de l'espace Syndic : un contexte de missions envoyé par le navigateur remplace le contexte chargé côté
  serveur. Le filtrage serveur ne couvre pas ce que le client envoie lui-même (en pratique, il le tient de la liste
  des missions, filtrée).
- Le parcours du prestataire ne change pas : il ne lit jamais la marque (Messagerie > Pro, notification, agenda,
  acceptation, démarrage, fin). `/api/booking-detail` ouvre le rendez-vous au compte qui a envoyé l'ordre : lecteur
  côté émetteur, laissé tel quel.

**Canal « Professionnels » : règle des messages.** Le module et l'espace Syndic écrivent au même prestataire dans la même
conversation. Un message y reste visible dans le Canal s'il n'est pas écrit par le module, et : s'il est rattaché à un
ordre (acceptation, démarrage, fin), que cet ordre n'est pas du module ; s'il vient du prestataire sans rattachement
(réponse libre, document), que le dernier message côté donneur d'ordre qui le précède n'est pas du module (règle du
dernier interlocuteur). Une conversation n'est retirée de la liste que si elle ne porte plus aucun message visible et
que tous ses messages ont été lus.

**Limites connues, non traitées.**

- Pas de règle en base (RLS) sur la marque : le titulaire lit encore la conversation partagée et `syndic_missions` par
  l'API directe. Non retenu par la décision (les mêmes comptes lisent par la route du module).
- Recherche de l'assistant : 50 lignes lues pour 10 rendues ; au-delà de 40 ordres du module qui répondent à la
  recherche, la réponse peut compter moins de 10 missions. Le texte du modèle entre toujours sans échappement dans le
  filtre de recherche existant (le filtre du module n'y entre pas).
- Canal : les 50 conversations sont choisies sur l'activité tenue par la base, que le module fait encore bouger.
- Messages de réservation recopiés dans la conversation : sans marque, ils suivent la règle du Canal.
- Données déjà sorties, non effacées : réponses de l'assistant gardées dans l'historique, données reçues par le
  fournisseur d'IA, sauvegardes déjà déposées, copies déjà écrites dans `syndic_messages`.
- À confirmer sur une base réelle : un chemin JSON dans un filtre `or` (`metadata->>origine`). En cas de refus, le
  Canal répond 500 : la panne est visible, il n'y a pas de fuite.
- Une conversation propre au module supprimerait le partage : chantier à part.

Ce cloisonnement relève de la protection des données par défaut (RGPD, art. 25, paragraphe 2, applicable depuis le
25/05/2018). Le texte n'a pas été relu pour ce chantier et le partage des obligations entre le cabinet et l'éditeur
reste ouvert. Ce n'est pas un avis juridique.

Tests : `tests/lib/syndic-ordres-module-judiciaire.test.ts`, `tests/api/syndic-missions-hors-module.test.ts`,
`tests/api/fixy-syndic-hors-module.test.ts`, `tests/api/syndic-canal-pro-hors-module.test.ts`,
`tests/api/pro-messagerie-ordre-module.test.ts`, `tests/lib/scheduler-sauvegarde-hors-module.test.ts`, ajouts dans
`tests/api/copro-espace.test.ts`, `tests/lib/syndic-livraison-mission.test.ts`, `tests/api/syndic-demandes-valider.test.ts`.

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
