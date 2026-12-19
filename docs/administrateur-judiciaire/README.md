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
(« Copropriétaire 1 », « Prestataire 2 », « Personne 3 ») et les remet dans la réponse affichée. L'écran ne change pas.

| Étape | Fichier |
|---|---|
| Lecture de tous les noms de la base locale (copropriétaires, identités, prestataires et leurs contacts, magistrat et administrateurs du mandat, parties d'un sinistre, payeurs des relevés…), gardée en mémoire tant qu'aucune table lue n'a changé | `lib/administrateur-judiciaire/db/noms-connus.ts` |
| Remplacement et rétablissement (fonctions pures) | `lib/administrateur-judiciaire/ia/pseudonymes.ts` |
| Seul point d'envoi : adresses e-mail masquées (nom du fichier compris, lettres accentuées comprises, dans la partie locale comme dans le domaine), mots du nom de fichier décollés (sauf le mot composé d'un nom protégé), pseudonymes, contrôle final (aucun nom complet connu ne reste, dans les bornes de L1), marqueur `pseudonymes: 1` | `lib/administrateur-judiciaire/ia/envoi-ia.ts` |
| Contrôle du serveur : marqueur obligatoire, champs de nom du contexte au format d'un pseudonyme ; sinon 400, sans appel au modèle | `lib/administrateur-judiciaire/ia/format-pseudonymes.ts` |

Règles à tenir :

- Un écran n'appelle jamais ces routes lui-même : il passe par `posterIA` (garde
  `tests/administrateur-judiciaire/garde-envoi-ia.test.ts`).
- Une table ajoutée à la base se classe dans `INVENTAIRE_NOMS` (source de noms, texte libre, sans nom) : un test
  échoue sinon.
- Un champ de nom ajouté au contexte des agents se déclare dans `CHAMPS_NOMS` et dans `CHAMPS_NOMS_CONTEXTE`.
- Une table que `lireNomsConnus` lit sans qu'elle porte de nom (comme `positions`) s'ajoute à `TABLES_LUES` : une
  écriture dans une table absente de cette liste ne fait pas relire les noms.
- Un écran ne passe en `nomsEcran` que des noms de personnes. Un expéditeur collectif (« Conseil syndical ») n'en est
  pas un : ses mots seraient remplacés dans tous les textes.
- Le texte lu, le texte du contrôle final et les noms du répertoire (base, champs de nom du contexte, noms de l'écran)
  sont normalisés par la même fonction (`normaliser`, appelée aussi par `replier`) : caractères de format retirés,
  ligatures dépliées. Le vrai nom rétabli dans la réponse reste celui de la fiche, tel qu'il est enregistré.
- Échec local (lecture des noms, remplacement, contrôle final) : rien ne part.
- Toute évolution de la reconnaissance se lit dans le corpus d'invariants
  (`tests/administrateur-judiciaire/corpus-pseudonymes.ts`, lu par `ia-pseudonymes-corpus.test.ts` et
  `ia-envoi-corpus.test.tsx`). Il engendre chaque nom d'un jeu fictif de 24 fiches sous les formes de sa table : nom
  entier (ordre des mots, civilité simple ou de couple, initiale, points du sigle, « & » ou « et », apostrophe, casse,
  raison sociale d'un prestataire sans sa forme juridique, nom de famille qui est une particule, nom et prénom de deux
  mots chacun,
  jointure par n'importe quel signe, chiffre collé avant ou après, civilité collée à un chiffre, adresse e-mail avec ou
  sans accent, ligature, césure, nom de fichier, clé d'objet) et nom partiel (nom de famille seul, prénom seul, civilité
  et nom, mot seul collé à un chiffre, « 2026-12-Nom.pdf »), dans chaque canal d'envoi. Il vérifie : aucune forme du
  nom ne part ou l'envoi est bloqué (I1), la réponse rend le nom (I2), deux personnes n'ont jamais le même pseudonyme et
  une même personne n'en a qu'un (I3), une forme remplacée n'est pas bloquée (I4), les noms protégés restent intacts
  (I5). Douze figurants hors gabarit portent les cas à deux fiches : listes de noms (virgules, retours à la ligne,
  barres) où une famille a un prénom composé, deux prénoms reliés par « & », libellés de couple d'un relevé, SCI et
  SARL au nom fait de mots courants, prestataire au nom d'une copropriété. Trois canaux apportent un nom absent de la
  base : nom de l'écran, champ de nom du contexte, champ de nom réduit à un mot en minuscules. Le contrôle final est
  vérifié seul : chaque forme de nom complet, laissée dans une valeur, y est vue. Ce que le module ne sait pas traiter y est écrit comme limite attendue, avec son numéro ci-dessous : une limite
  levée ou une fuite nouvelle fait échouer le corpus. Le corpus ne prouve rien sur une forme qu'il n'engendre pas. Une
  clé d'objet n'est jamais réécrite : celle qui porte un nom que le remplacement changerait bloque l'envoi ; celle qui
  porte une forme non reconnue (limites L1, L4, L12) part.
- La table de correspondance ne vit que le temps de l'appel, en mémoire : ni stockage du navigateur, ni journal, ni
  trace. Langfuse ne reçoit que des métadonnées.

### Limites connues

Les données envoyées restent des données personnelles : le nom est remplacé, pas ce qui permet de reconnaître la
personne par recoupement. Ce n'est pas un avis juridique.

| N° | Ce qui part encore en clair, ou ce qui peut surprendre |
|---|---|
| L1 | Un nom écrit seul en minuscules (« dupont doit combien ? ») n'est pas reconnu, pour ne pas remplacer des mots courants. Plusieurs mots du nom en minuscules le sont s'ils se suivent dans le nom enregistré, reliés par n'importe quelle suite de signes : espace, trait d'union, tiret bas, point collé au mot suivant (« jean.duffour »), virgule, barre, tiret long, point-virgule, parenthèse, « + », caractère de contrôle, exposant, symbole ou ponctuation de n'importe quelle écriture, séparateur encodé (« %20 », « %2C », « &nbsp; », « &#10; », « <br> », « </p> ») ; une initiale intercalée est ignorée (« jean duffour » pour « Jean P. Duffour »), pas un autre mot (« jean duffour » pour « Jean Pierre Duffour » part en clair). Ne sont pas reconnus, et le contrôle final ne les voit pas (l'envoi part) : les mots du nom collés sans aucun séparateur (« OndineKervaliec », « ondinekervaliec ») ; un nom collé à une lettre (« FactureDuffour ») ; un nom d'un seul mot relié à un autre mot par un trait d'union (« 2026-12-Duffour », un prestataire d'un seul mot dans « Dossier-Lostanvec »), c'est la règle qui protège « Roc-sur-Mer » ; deux mots du nom séparés par une fin de phrase, c'est-à-dire « . », « ! », « ? » ou « … » suivi d'une espace (« ondine. kervaliec » ; « Virement Trevoux. Yannig a payé » pour un payeur de relevé, qui n'est reconnu que par son nom complet) ; une civilité d'une ou deux lettres sans point collée à un chiffre (« 2026M Lesneven » : « M » y est lu comme une unité, et un nom qui ne se reconnaît que par sa civilité part ; « 2026M. Lesneven » et « 2026Mme Lesneven » sont lus) ; une abréviation enregistrée en minuscules sans point et citée épelée (« S.T.E. Pradivel » pour « Sté Pradivel ») ; un prestataire cité par un seul mot de sa raison sociale (« Lostanvec » pour « Ets. Lostanvec », « Brumaire » pour « Atelier Brumaire SARL »). Un nom collé à un chiffre est reconnu (« Duffour2026 » part sous la forme « Copropriétaire 1 2026 », une espace séparant le pseudonyme du chiffre). Un nom complet de plusieurs mots est reconnu même bordé de traits d'union ou de tirets bas ; ce qui le précède reste collé au pseudonyme (« Marie-Jean Duffour » part sous la forme « Marie-Copropriétaire 1 »). Un nom enregistré avec des points est reconnu sans eux, et inversement pour un sigle de deux à quatre capitales ou une abréviation de deux ou trois lettres (« A.B.C. Plomberie », « ABC Plomberie », « A B C Plomberie », « ABC. Plomberie » ; « D.E.F. Toiture » pour « DEF Toiture » ; « Ets. Lostanvec », « Ets Lostanvec », « E.T.S. Lostanvec »), avec sa forme juridique, pointée ou non (« Atelier Brumaire S.A.R.L. »). Sans sa forme juridique, seul un prestataire est reconnu, s'il lui reste au moins deux mots : « Atelier Brumaire », « Kerdraon et Fils », « Kerdraon & Fils », quelle que soit la casse ; quand il ne reste qu'un mot hors particules (« Le Goffic » pour « Le Goffic SARL », « Da Silveira »), ce mot doit porter sa majuscule (« Le Goffic », « LE GOFFIC », « le Goffic » sont remplacés ; « le goffic » part en clair, comme « le portail du parc » reste intact à côté d'un prestataire « Du Parc SARL »). Une personne morale qui n'est pas un prestataire n'est jamais lue sans sa forme juridique (L12). La ponctuation d'un nom n'en fait pas partie : « Kerbrat & Fils » est reconnu écrit « Kerbrat et Fils » ou « Kerbrat Fils », « L'Atelier du Zinc » avec l'une ou l'autre apostrophe. Une civilité collée à un chiffre est lue (« 20261203Mme Trevoux », « 2026M.Lesneven »), sauf le cas ci-dessus. Ne relient pas deux mots du nom, et laissent donc partir un nom en minuscules : une lettre d'une autre écriture, un chiffre (« ondine5kervaliec »), une marque combinante (elle tient à la lettre qui la précède), un retour à la ligne ou une tabulation écrits en clair (« ondine\nkervaliec » : la lettre « n » colle au mot), une balise ou une entité que le code ne cite pas (« <x> », « &eacute; »), l'octet encodé d'une lettre. Les mots d'une partie de nom (deux mots d'un nom de trois, « yves-marie ») ne sont reliés que par une espace, un trait d'union, un tiret bas ou un point collé : ni « & », ni « / », ni « + », ni virgule, ni retour à la ligne (« Yves & Marie » sont deux personnes). Le nom exact d'une fiche l'emporte sur la variante d'une autre : « Jean Duffour » et « Jean P. Duffour », s'ils ont chacun leur fiche, gardent chacun leur pseudonyme. Une clé d'objet n'est jamais réécrite (cas que les écrans ne produisent pas : leurs clés sont des noms de champ) : l'envoi est bloqué dès que la clé porte un nom que le remplacement changerait (nom complet, partie de nom avec majuscule, civilité suivie d'un nom) ; une adresse e-mail en clé n'est pas masquée, et une clé qui porte une forme non reconnue (mots collés, nom seul en minuscules) part. |
| L2 | Dans un devis collé, un entrepreneur absent de la base et cité sans civilité n'est pas reconnu. |
| L3 | La pièce entière d'une facture (image ou PDF) part telle quelle. Le nom du fichier est traité comme un texte : ses adresses e-mail sont masquées d'abord (« o.duffour@exemple.fr.pdf » part sous la forme d'un jeton, rétabli dans la réponse), puis ses mots sont décollés (« - », « _ » et « . » lus comme des espaces, extension gardée) : « 2026-12-Duffour.pdf » part sous la forme « 2026 12 Copropriétaire 1.pdf ». Le mot composé d'un nom protégé garde ses traits d'union : « PV_AG_Roc-sur-Mer.pdf » part tel quel si « Roc-sur-Mer » est une copropriété, une ville, un métier, un tribunal ou un assureur de la base, même quand « Roc » est aussi le nom d'un copropriétaire ; un composé que la base ne protège pas est décollé (« Devis_Saint-Jean-de-Luz.pdf » part sous la forme « Devis Saint Copropriétaire 1 de Luz.pdf » si un copropriétaire se prénomme Jean, L7). Une civilité collée à un chiffre y est lue (« 20261203Mme_Trevoux.pdf »), sauf « M », « Me », « Mr », « Dr » sans point (« 2026M_Lesneven.pdf », L1). Un nom de fichier où rien n'est reconnu une fois décollé part tel qu'il a été choisi, lu lui aussi comme un texte. Les limites des textes s'y appliquent : un nom seul en minuscules (« facture-duffour.pdf », L1), un nom collé à d'autres lettres (« FactureDuffour.pdf », L1) ou un nom absent de la base (L4) partent en clair. |
| L4 | Un nom absent de la base et cité sans civilité, dans un texte libre ou dans la question, n'est pas reconnu. |
| L5 | Les identifiants indirects restent en clair : copropriété, tribunal, numéro RG, lot, solde, dates. |
| L6 | Un nom effacé de la base n'est plus reconnu, sauf avec sa civilité (le journal d'activité n'est pas lu). |
| L7 | Faux remplacements. Un mot courant qui est aussi un nom de famille de la base, écrit avec une majuscule, est remplacé à tort ; si la réponse le reprend, l'écran affiche le nom complet de la personne. Les noms de copropriété, de métier, de ville et de tribunal sont protégés. Un contact d'entreprise saisi sans civilité (« Service dépannage ») est lu comme une personne, par son libellé entier seulement : « appeler le service dépannage » part sous la forme « appeler le Personne 1 », mais « service » et « dépannage » seuls ne changent pas. Un libellé de service d'un seul mot (« Accueil », « Direction ») est remplacé partout où il porte une majuscule. Un payeur ou une personne morale d'un seul mot (« EDF », « KERVALIEC ») aussi ; quand ce mot est un mot courant (« Total », « Orange »), « Total des charges » part sous la forme « Personne 1 des charges ». Fuite liée à cette protection : un nom de famille de la base qui figure aussi dans un nom protégé (copropriétaire « Pierre Morlaix », tribunal « de Morlaix ») n'est pas remplacé quand il est cité seul sans civilité (« Morlaix a écrit » part en clair ; « M. Morlaix » et « Pierre Morlaix » sont remplacés) : rien, dans la forme, ne distingue la personne de la ville. Depuis le 19/12/2026, tout signe relie les mots d'un nom complet, sauf une fin de phrase : le prénom et le nom de deux propositions séparées par une virgule sont lus comme un seul nom (« Rendez-vous avec Léa, Stanguen viendra aussi » part sous la forme « Rendez-vous avec Copropriétaire 1 viendra aussi »), et « Landriec, née Ploumar » comme le nom entier « Landriec née Ploumar ». Une unité séparée du chiffre par une espace devant un mot qui est aussi un prénom de la base se lit comme une civilité (« mur de 3 m pierre apparente » part sous la forme « mur de 3 Copropriétaire 1 apparente ») ; collée au chiffre (« 2m pierre », « 150M ROC »), elle ne l'est pas. Un signe qui borde un nom remplacé peut rester seul (« Jean (Duffour) » part sous la forme « Copropriétaire 1) »). De même, le prénom et le nom d'une même fiche reliés par « & », « / » ou « + » sont lus comme son nom complet (« Paul & Martin ont signé » part sous la forme « Copropriétaire 1 ont signé » si « Paul Martin » est un copropriétaire). Depuis le tour 3 du 19/12/2026 : le mot composé d'un nom protégé écrit sans ses traits d'union reste intact (« Résidence Roc sur Mer », « Saint Martin » pour « Saint-Martin »), même quand l'un de ses mots est le nom d'une personne ; les mots courants d'une SCI ou d'une société qui n'est pas un prestataire ne sont plus remplacés (« belle vue », « rue Saint-Michel », « le Mont-Blanc ») ; dans une liste, chaque nom garde son pseudonyme (« Pierre Duffour, Jean Kervaliec » n'est plus lu « Jean-Pierre Duffour » suivi de « Kervaliec »). Reste : la raison sociale d'un prestataire sans sa forme juridique est remplacée quelle que soit la casse dès qu'il lui reste deux mots hors particules (« Atelier Brumaire SARL » : « atelier brumaire » dans une phrase est remplacé). |
| L8 | Téléphones, IBAN et adresses postales sont encore vus par le serveur, qui les masque avant le modèle. Les adresses e-mail sont masquées dans le navigateur par une règle propre à l'envoi, lettres accentuées comprises dans la partie locale (« kervaliec.éloïse@exemple.fr », « m.kerbellé@exemple.fr ») comme dans le domaine (« @société.fr ») ; chaque adresse a son jeton, rétabli dans la réponse, à chaque endroit du corps où elle figure (un objet cité deux fois est lu deux fois). Une adresse en clé d'objet n'est pas masquée (L1). |
| L9 | Le serveur voit encore les pseudonymes, les soldes, les textes et, pour une facture, la pièce entière. |
| L10 | Une page ouverte avant la mise en ligne est refusée par le serveur (400) : l'écran affiche le message d'indisponibilité existant jusqu'au rechargement. |
| L11 | Le remplacement et la lecture des noms se font dans le fil principal du navigateur (pas de Web Worker). Remplacement, pire cas mesuré en test : base de 1 000 noms et envoi d'environ 180 000 caractères qui en cite des centaines, moins de 5 s exigées ; remesuré le 19/12/2026 hors Vitest (Node, poste de développement) : environ 1,1 s à la première lecture, environ 0,35 s ensuite, contre 0,9 s et 0,25 s avant la règle « tout signe relie les mots d'un nom ». Après le tour 3 du même jour (copie de lecture pour les signes rares et les séparateurs encodés, toutes les rotations d'un nom) : environ 1,12 s et 0,38 s. La liste des signes est écrite en clair pour cette raison : une classe « ni lettre ni chiffre » portait la première lecture à 4,8 s. Lecture des noms : onze tables entières, dont toutes les écritures comptables (pour le payeur et le bénéficiaire d'un relevé), relues à la première question qui suit une écriture dans l'une de ces tables. Mesure du 19/12/2026 sur une base simulée en mémoire (fake-indexeddb, Node) : environ 10 ms pour 1 000 écritures, environ 400 ms pour 50 000. Non mesuré dans un navigateur réel, ni en mémoire consommée. |
| L12 | Une source secondaire (payeur ou bénéficiaire d'un relevé, libellé d'un compte 450, partie d'un sinistre, personne morale, contact sans civilité) est reconnue par son nom complet. Par un mot seul, uniquement si le nom n'a qu'un mot distinctif (« KERVALIEC », « Succession Kervaliec »), écrit avec une majuscule ou après une civilité. Avec deux mots distinctifs ou plus (« Indivision Lostanvec Pradigou »), « Pradigou » seul n'est pas reconnu. Une personne morale qui n'est pas un prestataire (SCI copropriétaire, société payeuse d'un relevé) n'est reconnue qu'avec sa forme juridique : « SCI Pradigou Lanvern » est remplacé, « Pradigou Lanvern » seul part en clair, là où la version précédente le remplaçait ; c'est le prix payé pour que « belle vue » ne soit pas lu « SCI Belle Vue », ni « Saint-Michel » « SCI Saint Michel ». Un nom et un prénom de deux mots chacun (« M LE GALLOUDEC JEAN PIERRE ») sont reconnus dans les deux ordres, avec ou sans traits d'union. Un nom de famille qui est aussi une particule (« Minh Le », « Ana Sá », « Anh Do ») est reconnu dans les deux ordres par son nom complet ; cité seul avec sa civilité (« Mme Le »), il est remplacé par un autre pseudonyme que sa fiche. Le libellé de couple d'un relevé (« M. OU MME FALHUN CORENTIN », « M. ET MME », « MR ET MME », « MR & MME », « M.OU MME », « M ET MME. », « MLE ») est reconnu par son prénom et son nom, dans les deux ordres, avec ou sans ses civilités ; « Falhun » seul part en clair. Une source secondaire au nom d'une personne déjà connue, écrit dans l'autre ordre (copropriétaire « Jean Duffour », payeur « M DUFFOUR JEAN »), rejoint sa fiche : un seul pseudonyme, et le paiement est attribué à cette personne sans preuve qu'il s'agit d'elle. Deux fiches principales aux noms inversés (deux copropriétaires « Gwenhael Stervinou » et « Stervinou Gwenhael ») restent deux personnes, chacune avec son pseudonyme. De même, une personne de contact d'un prestataire saisie sans civilité (« Gurvan Lesneven ») n'est reconnue que par son nom complet : citée par son seul nom de famille (« Lesneven rappelle »), elle part en clair, là où la version précédente de la branche la remplaçait ; citée avec une civilité (« M. Lesneven »), elle est remplacée, mais par un autre pseudonyme que son nom complet (choix fait pour ne plus lire un service comme une personne, L7). Si le mot unique d'une source secondaire est déjà porté par une personne de la base (payeur « MME KERVALIEC », copropriétaire « Ondine Kervaliec »), il est rendu par le pseudonyme de cette personne. Trois effets de ce choix, sans fuite (le mot reste remplacé). Dans un même envoi, un champ qui ne contient que le libellé (« MME KERVALIEC ») devient « Personne 1 », alors que « Mme Kervaliec » dans une phrase devient « Copropriétaire 1 » : deux pseudonymes pour un même libellé. Dans la réponse, « Copropriétaire 1 » s'affiche « Ondine Kervaliec » : le paiement de « MME KERVALIEC » est attribué au copropriétaire, sans preuve qu'il s'agit de la même personne. Enfin, deux sources secondaires au même mot unique, sans personne de la base (« MME PRADIGOU » et « M. PRADIGOU » de deux relevés) : « Pradigou » seul prend le pseudonyme de la première enregistrée et s'affiche « MME PRADIGOU », même s'il s'agit de l'autre. |
| L13 | Texte collé depuis un PDF : les ligatures (« ﬀ », « ﬁ ») et les césures invisibles sont traitées, dans le texte comme dans un nom enregistré dans la base, dans un champ de nom du contexte ou dans un nom de l'écran. Un nom coupé par un trait d'union en fin de ligne (« Ker- » puis « valiec ») ou écrit avec des lettres d'un autre alphabet qui se ressemblent n'est pas reconnu. |

## Suite prévue

Brancher la succursale sur Supabase (base multi-utilisateurs, droits RLS par cabinet) à la place de la base locale,
puis remplacer les actions « Simulation » par de vraies actions (envoi de courriers, signature, banque…).
Toute migration de la base de production nécessite une validation explicite.
