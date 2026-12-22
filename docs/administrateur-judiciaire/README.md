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
  `lib/syndic/`. Tests : `tests/api/administrateur-judiciaire-ordres-prestataire.test.ts`,
  `tests/administrateur-judiciaire/ordres-service-vitfix.test.tsx`.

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
(« Copropriétaire 1 », « Prestataire 2 », « Personne 3 ») et les remet dans la réponse affichée. Seul changement à
l'écran : la phrase ajoutée au message d'indisponibilité quand un envoi est refusé (texte à valider). Dans la page d'un
agent, un tour refusé reste affiché mais n'est pas renvoyé avec les questions suivantes.

| Étape | Fichier |
|---|---|
| Lecture de tous les noms de la base locale (copropriétaires, identités, prestataires et leurs contacts, magistrat et administrateurs du mandat, parties d'un sinistre, payeurs des relevés…), gardée en mémoire tant qu'aucune table lue n'a changé | `lib/administrateur-judiciaire/db/noms-connus.ts` |
| Remplacement des formes sûres d'un nom, et rétablissement (fonctions pures) | `lib/administrateur-judiciaire/ia/pseudonymes.ts` |
| Contrôle final : relit tout ce qui partirait et signale ce qui ressemble encore à un nom connu (fonction pure, écrite sans rien partager avec le remplacement) | `lib/administrateur-judiciaire/ia/controle-envoi.ts` |
| Listes de mots qui ne désignent personne à eux seuls (185 prénoms courants, 122 mots de métier, 68 mots-outils) | `lib/administrateur-judiciaire/ia/mots-courants.ts` |
| Seul point d'envoi : nom neutre pour le fichier d'une pièce, adresses e-mail masquées, pseudonymes, corps écrit une seule fois, contrôle final de ce corps qui refuse l'envoi, marqueur `pseudonymes: 1` | `lib/administrateur-judiciaire/ia/envoi-ia.ts` |
| Contrôle du serveur : marqueur obligatoire, champs de nom du contexte au format d'un pseudonyme ; sinon 400, sans appel au modèle | `lib/administrateur-judiciaire/ia/format-pseudonymes.ts` |

### Conception : « bloquer si doute » (décision du 19/12/2026)

Trois tours de correction n'avaient pas convergé : chaque règle qui rattrapait une forme de nom (mot seul avec une
majuscule, nom sans sa forme juridique, mots reliés par une virgule) abîmait du texte ordinaire ailleurs. Le
remplacement ne touche donc plus qu'aux formes qui ne peuvent presque jamais être un texte ordinaire, et un contrôle
final refuse l'envoi dès qu'il reste un doute. Dans le doute, un texte ne part pas plutôt que d'être réécrit. Il reste
des faux remplacements, rares et écrits en L15 : deux mots courants qui forment à eux deux le nom complet d'une fiche.

**Ce qui est remplacé (formes sûres).** Dans toute casse, accents, ligatures et caractères invisibles normalisés :

- le nom complet d'une fiche, s'il a au moins deux mots, dans l'ordre enregistré ou dans un autre ordre de ses mots,
  ses mots reliés par une espace, un trait d'union, un tiret bas, une apostrophe ou un point collé (« Ondine
  Kervaliec », « KERVALIEC Ondine », « ondine_kervaliec », « ondine.kervaliec ») ; une initiale intercalée peut manquer
  (« Jean Duffour » pour « Jean P. Duffour ») ; un sigle se lit avec ou sans ses points (« A.B.C. Plomberie », « ABC
  Plomberie ») ;
- une civilité suivie d'un nom (« Mme Kervaliec », « M. Le ») : la civilité désigne une personne, que le nom soit dans
  la base ou non. Jamais une fonction (« M. Le Président », « Mme la Maire »), ni un repère après la lettre « M »
  (« Bâtiment M Escalier B ») ;
- la raison sociale d'un prestataire, avec sa forme juridique, ou sans elle s'il lui reste au moins deux mots hors
  particules dont un qui n'est pas un mot de métier (« Atelier Brumaire », « Kerdraon et Fils ») ;
- le libellé entier d'une source secondaire (payeur d'un relevé, libellé de couple « M. OU MME FALHUN CORENTIN », SCI
  avec sa forme juridique), et ses deux mots dans l'un ou l'autre ordre ;
- un champ de nom du contexte, en entier, et un nom affiché par l'écran (`nomsEcran`) ;
- une adresse e-mail, masquée par un jeton (elle porte souvent le nom).

Ne sont pas remplacés dans un texte, par choix : un mot seul du nom (nom de famille, prénom), même avec sa majuscule ;
un nom enregistré d'un seul mot (prestataire « Horizon », « EDF » : ce peut être un mot ordinaire, « TOTAL HT ») ; une
raison sociale faite de mots de métier, citée sans sa forme juridique (« sécurité incendie » pour « Sécurité Incendie
SAS ») ; un libellé sans aucun mot propre (contact « Service dépannage ») ; un ordre inverse qui s'ouvre par une
particule (« Le Minh » pour « Minh Le ») ; un prestataire sans sa forme juridique quand il ne lui reste qu'un mot hors
particules (« Le Goffic ») ; une personne morale qui n'est pas un prestataire sans sa forme juridique ; les mots d'un
nom reliés par une virgule, une barre, « & », « + » ou un retour à la ligne. Selon le cas, ces formes font refuser
l'envoi ou partent comme du texte ordinaire (ci-dessous et L7).

Un nom protégé de plusieurs mots (copropriété, tribunal) est mis à l'abri avant tout remplacement : « Résidence Armel
Moulin » reste entière quand « Armel Moulin » est aussi un copropriétaire.

**Ce qui bloque (contrôle final).** Le corps de l'envoi est écrit une seule fois (`JSON.stringify`), et c'est ce texte,
relu, qui est contrôlé puis posté. Toutes les chaînes et toutes les clés d'objet sont lues : question, historique,
contexte, courriel, devis collé, résolutions et contexte du projet de PV, nom des copropriétés (`copropriete`,
`coproprietes[].nom`). `agent`, `tache` et `dateDuJour` doivent avoir la forme d'un identifiant ou d'une date, sinon
rien ne part. Ne sont pas lus : la pièce d'une facture (`fichier`) et l'adresse des copropriétés (L3, L5).

Chaque texte est lu sous plusieurs lectures, et un nom vu dans une seule suffit à refuser : texte brut et texte décodé
jusqu'au bout (octets « %20 », entités HTML, « \n » écrit en clair, texte de courriel « =C3=A9 », cinq passes au
plus) ; balises retirées, remplacées par une espace, ou gardées ; points entre deux lettres gardés ou retirés ; mot
coupé en fin de ligne recollé. Chaque lecture est réduite à une suite de mots repliés (minuscules, sans accents), une
fois en coupant un mot collé à sa majuscule (« FactureKervaliec »), une fois sans le couper (« KErvaliec »,
« McDonald »), et les morceaux voisins d'un mot collé sont recollés (« FactureMcDonald »). L'envoi est refusé, avant
tout appel réseau, s'il reste :

- un mot qui désigne à lui seul quelqu'un de la base. Pour une personne (copropriétaire, contact, artisan enregistré
  sans forme juridique) : tout mot de son nom qui n'est ni un prénom courant ni un mot neutre, même si c'est un mot de
  métier (« Charpentier », « Conseil », « Jardin ») ; son nom de famille même s'il est un prénom courant, quand la fiche
  le montre par ses capitales (« MARTIN Paul ») ou par sa place (dernier mot) ; les deux mots quand la fiche n'est faite
  que de prénoms courants sans indice (« Michel Simon »). Pour une société (forme juridique, ou prestataire dont le
  nom porte un mot de métier) : son seul mot propre (« Brumaire » d'« Atelier Brumaire SARL »), ou son nom s'il n'a
  qu'un mot (« EDF »). Le mot est aussi reconnu au pluriel (« les Kervaliecs ») et précédé d'une lettre collée
  (« okervaliec ») ;
- deux mots voisins d'un même nom, dans n'importe quel ordre, même si aucun ne bloque seul (« Anne Le », « net hall ») ;
- plusieurs mots d'un même nom collés (« ondinekervaliec ») ;
- le nom entier d'une fiche, mot à mot.

Ne bloquent pas seuls : les particules et articles, les formes juridiques, les civilités, les mots-outils, un mot de
métier dans le nom d'une société, un prénom courant qui n'est pas le nom de famille de sa fiche (L7), et un nom protégé
cité en entier (copropriété avec ou sans « Résidence », ville, tribunal). Un nom de famille qui est lui-même un mot
neutre (« Le », « Du ») ne bloque que par la règle des deux mots. Le prénom courant d'un payeur de relevé rattaché à un
copropriétaire (« M MORLAIX PIERRE ») ne fait pas bloquer « pierre ».

L'écran affiche alors le message d'indisponibilité qui existait déjà, complété d'une phrase qui cite jusqu'à trois
mots en cause et dit où ils ont été lus : dans ce qui vient d'être écrit, plus haut dans la conversation, ou dans un
texte de la base joint à la question (texte à valider par le référent métier). Ces mots ne figurent ni dans le message
de l'erreur, ni dans sa sérialisation, ni dans la console. Dans la page d'un agent, la question refusée et la réponse
affichée à sa place ne sont pas renvoyées avec les questions suivantes : la même question, récrite, part.

**Nom du fichier d'une pièce** (facture, devis). Il ne part jamais : « Pièce 1 » suivi de l'extension si elle est d'un
format accepté (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`).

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
  final, ou s'écrit comme limite. Le remplacement ne doit lire que des formes qui ne peuvent pas être un texte
  ordinaire.
- Échec local (lecture des noms, remplacement, contrôle final) : rien ne part.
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
  Soixante-huit phrases ordinaires (procès-verbal, courriel, devis), choisies pour porter des homonymes de noms de la
  base, mesurent les faux refus ; trente-six autres sont lues avec une base « réaliste » (les quarante noms de famille
  les plus portés en France). Les deux mesures sont figées par un test (L14). Ce que les deux étapes ne voient pas y est écrit comme limite attendue, avec son numéro
  ci-dessous : une limite levée ou une fuite nouvelle fait échouer le corpus. Le corpus ne prouve rien sur une forme
  qu'il n'engendre pas.
- Sabotage (`ia-envoi-sabotage.test.tsx`) : le contrôle final est rendu muet, tout le reste est réel ; plus de la
  moitié des formes « jamais en clair » partent alors en clair. Si cet essai échoue, le corpus ne garde plus le contrôle
  final.
- La table de correspondance ne vit que le temps de l'appel, en mémoire : ni stockage du navigateur, ni journal, ni
  trace. Langfuse ne reçoit que des métadonnées.

### Limites connues

Les données envoyées restent des données personnelles : le nom est remplacé, pas ce qui permet de reconnaître la
personne par recoupement. Ce n'est pas un avis juridique.

| N° | Ce qui part encore en clair, ou ce qui peut surprendre |
|---|---|
| L1 | Formes qu'aucune des deux étapes ne voit ; elles partent. Un nom collé en minuscules à un mot étranger au nom (« facturekervaliec ») ; un nom épelé lettre à lettre, avec des espaces ou des tirets bas (« K e r v a l i e c », « K_e_r_v… ») ; un nom coupé par une espace (« Ker valiec ») ; un nom écrit avec une lettre d'un autre alphabet qui lui ressemble ; un texte encodé plus de cinq fois, ou par un autre codage que ceux lus (base64…). |
| L2 | Dans un devis collé, un entrepreneur absent de la base et cité sans civilité n'est pas reconnu. |
| L3 | La pièce entière d'une facture (image ou PDF) part telle quelle, avec les noms qu'elle porte. Son nom de fichier ne part jamais (« Pièce 1.pdf ») : le modèle ne peut plus s'en servir pour lire la facture, et la consigne qui lui parle de pseudonymes dans le nom du fichier est devenue sans objet (`prompts-outils.ts`, non modifiée ici). Aucun pseudonyme n'étant posé dans cet envoi, les champs que le modèle lit dans la pièce (fournisseur, libellé) reviennent avec les vrais noms. |
| L4 | Un nom absent de la base et cité sans civilité, dans un texte libre ou dans la question, n'est pas reconnu. |
| L5 | Les identifiants indirects restent en clair : copropriété, tribunal, numéro RG, lot, solde, dates. Les noms et adresses des copropriétés partent tels quels. Le nom d'une copropriété est relu par le contrôle final ; son adresse ne l'est pas (une rue peut porter le nom d'une personne de la base). |
| L6 | Un nom effacé de la base n'est plus reconnu, sauf avec sa civilité (le journal d'activité n'est pas lu). |
| L7 | Mots d'un nom connu qui ne bloquent pas seuls ; cités seuls, ils partent. Un prénom courant, d'une liste de 185 (« Jean a rappelé hier »), quand il n'est pas le nom de famille de sa fiche : voir le point à valider sur le prénom seul. Un nom de famille qui est aussi un nom protégé (copropriétaire « Pierre Morlaix », ville « Morlaix » : « Morlaix a écrit hier » part ; « M. Morlaix » et « Pierre Morlaix » sont remplacés), ou le nom d'un prestataire d'un seul mot qui est aussi une copropriété citée sans « Résidence » (« Horizon »). Un nom de famille qui est un mot neutre (« Le » de « Minh Le »). Un mot d'une raison sociale qui a plusieurs mots propres (« Hall » de « Net Hall Propreté », « Vue » de « SCI Belle Vue »). Un mot de métier d'une raison sociale (« Atelier », « Plomberie ») ; une raison sociale faite de mots de métier, citée sans sa forme juridique (« sécurité incendie »). Un artisan enregistré avec un mot de métier dans son nom (« Jean Lozach Couvreur ») est lu comme une société : son seul mot propre bloque (« Lozach »), pas son prénom. Un mot d'une source « nom complet seulement » sans forme juridique ni mention de tête : payeur ou bénéficiaire d'un relevé, contact saisi sans civilité (« Trevoux » seul pour le payeur « TREVOUX YANNIG », « Lesneven » seul pour le contact « Gurvan Lesneven »). Rien ne distingue ces libellés d'un libellé ordinaire (« TOTAL », « Accueil ») ; précédé d'une civilité, le mot est remplacé, et deux mots voisins du libellé bloquent. |
| L8 | Téléphones, IBAN et adresses postales sont encore vus par le serveur, qui les masque avant le modèle. Les adresses e-mail sont masquées dans le navigateur, lettres accentuées comprises, dans la partie locale comme dans le domaine ; chaque adresse a son jeton, rétabli dans la réponse. Une adresse en clé d'objet n'est pas masquée : la clé fait refuser l'envoi si un nom s'y lit. |
| L9 | Le serveur voit encore les pseudonymes, les soldes, les textes et, pour une facture, la pièce entière. |
| L10 | Une page ouverte avant la mise en ligne est refusée par le serveur (400) : l'écran affiche le message d'indisponibilité existant jusqu'au rechargement. |
| L11 | Le remplacement, le contrôle final et la lecture des noms se font dans le fil principal du navigateur (pas de Web Worker). Pire cas du remplacement tenu par un test : base de 1 000 noms et envoi d'environ 180 000 caractères, moins de 5 s exigées. Le contrôle final lit chaque texte sous plusieurs lectures (jusqu'à une vingtaine pour un texte qui porte des balises, des points entre lettres et des octets encodés) ; la recherche d'un nom collé est linéaire, et un test tient sous 200 ms un mot de 200 lettres répétées, avec un prestataire « A.A. Plomberie » (24 lettres prenaient 79 s avant la reprise du 22/12/2026). Il n'a pas d'autre borne de temps propre. Les mesures hors Vitest du 19/12/2026 (environ 1,1 s à la première lecture) datent d'avant le contrôle final et n'ont pas été refaites. Lecture des noms : onze tables entières, dont toutes les écritures comptables, relues à la première question qui suit une écriture dans l'une de ces tables. Non mesuré dans un navigateur réel, ni en mémoire consommée. |
| L12 | Sources secondaires. Une source secondaire au nom d'une personne déjà connue, écrit dans l'autre ordre (copropriétaire « Jean Duffour », payeur « M DUFFOUR JEAN »), rejoint sa fiche : un seul pseudonyme, et le paiement est attribué à cette personne sans preuve qu'il s'agit d'elle. Deux fiches principales aux noms inversés restent deux personnes. Une personne citée par sa civilité et un nom qui n'est pas celui d'une fiche reconnue par ses parties (« Mme Le », « M. Lesneven » pour un contact saisi sans civilité) reçoit un autre pseudonyme que sa fiche ; la réponse rétablit ce qui a été écrit. |
| L13 | Texte collé depuis un PDF : les ligatures (« ﬀ », « ﬁ ») et les césures invisibles sont traitées, dans le texte comme dans un nom enregistré. Un nom coupé par un trait d'union en fin de ligne (« Ker- » puis « valiec ») n'est pas remplacé : le contrôle final le recolle et refuse l'envoi. |
| L14 | Faux refus : envois refusés alors qu'ils ne citent personne, ou qu'ils citent quelqu'un sous une forme qui n'est pas sûre. Rien ne part et le texte n'est pas altéré ; il faut reformuler, ou écrire le nom complet ou la civilité devant le nom. Deux mesures, figées par un test ; aucune n'est un taux d'usage réel. (a) Soixante-huit phrases ordinaires choisies pour porter des homonymes de la base du corpus : 15 refusées (22 %) ; 20 (29 %) si un prénom courant seul bloquait ; 25 (37 %) si tout mot propre d'une raison sociale bloquait seul. (b) Trente-six phrases ordinaires écrites sans regarder la base, lues avec une base « réaliste » de quarante copropriétaires qui portent les quarante noms de famille les plus répandus en France : 10 refusées (28 %), à cause de cinq noms qui sont aussi des mots courants (« petit » 4 fois, « blanc » 3 fois, « fontaine », « roux », « bonnet »). Dans une copropriété où habite un « Petit » ou un « Blanc », toute phrase qui porte ce mot est refusée. Cas connus : un mot courant qui est aussi un nom de famille de la base ou le seul mot propre d'un prestataire (« un roc » pour « Basile Roc », « un petit dégât » pour « Rose Petit », « le moulin », « le charpentier », « couverture en zinc » pour « L'Atelier du Zinc », « le portail du parc » pour « SARL du Parc ») ; deux mots voisins qui sont ceux d'un même nom (« belle vue » pour « SCI Belle Vue », « rue Saint-Michel », « le Mont-Blanc », « Jean & Pierre » ou « Jean-Pierre » seul pour « Jean-Pierre Duffour ») ; un nom complet relié par une virgule ou une barre (« KERVALIEC, Ondine ») ; un prénom courant qui tient la place du nom de famille dans sa fiche (« Roy Martin », « DUFFOUR Jean », « MARTIN Paul ») ; les deux mots d'une fiche faite de deux prénoms courants (« Michel Simon » : « Michel » et « Simon » bloquent) ; un prestataire d'un seul mot cité dans un texte (« EDF relance ») : il n'a aucune forme remplacée dans un texte, il faut le citer autrement. Conséquence la plus lourde : le contexte de la base part avec chaque question d'un agent. Un texte libre de la base (notification, motif du mandat, note) qui porte un tel mot (« Fuite dans le petit local vélos ») fait donc refuser toutes les questions, même « Bonjour », tant qu'il n'est pas corrigé ; le message dit que le mot vient d'un texte de la base, sans nommer la fiche. Une clé d'objet qui porte un nom bloque de la même façon (les écrans n'envoient que des noms de champ). |
| L15 | Faux remplacements : texte ordinaire réécrit à tort. Deux mots courants qui se suivent et forment, dans un ordre ou dans l'autre, le nom complet d'une fiche : « mosaïque rose petit format » et « le petit rosé du buffet » avec une copropriétaire « Rose Petit » partent sous la forme « Copropriétaire 1 » et reviennent avec le nom de la fiche. Une rue qui porte le nom complet d'une personne de la base (« 3 rue Armel Moulin ») part sous la forme « 3 rue Copropriétaire 1 » ; la réponse la rétablit telle quelle si elle était écrite dans l'ordre de la fiche, dans l'ordre de la fiche sinon. Rien ne fuit, mais le modèle lit une phrase fausse. Le corpus fige ces cas. |

## Suite prévue

Brancher la succursale sur Supabase (base multi-utilisateurs, droits RLS par cabinet) à la place de la base locale,
puis remplacer les actions « Simulation » par de vraies actions (envoi de courriers, signature, banque…).
Toute migration de la base de production nécessite une validation explicite.
