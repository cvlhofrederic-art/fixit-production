# 📱 Vitfix Pro — appli mobile (Android et iPhone)

## Principe (décision du 12/11/2026)

L'appli est une coque Capacitor qui affiche le site en direct, au départ `https://vitfix.io/pro/mobile/`
(`server.url` + `server.appStartPath` dans `capacitor.config.ts`) : l'espace mobile artisan, ou l'écran propre au
rôle du compte (voir « Rôles » et « Salariés d'une société BTP » ci-dessous). Pas d'export statique : connexion, données et
mises à jour sont celles du site, sans nouvelle version à envoyer aux stores. Le pont Capacitor (`window.Capacitor`)
est injecté dans les pages de vitfix.io ; `estAppMobile()` (`lib/app-mobile.ts`) dit si une page tourne dans l'appli.

- **Langue** : le départ `/pro/mobile/` est sans langue ; le middleware la choisit (cookie, puis pays : France et pays
  francophones → `/fr/`, Portugal et pays lusophones → `/pt/`, puis langues du téléphone). L'espace mobile n'existe
  qu'en français et en portugais : hors de ces pays, un téléphone dont la liste de langues contient l'anglais aboutit
  à la connexion en portugais.
- **Rôles** : dans l'appli, un artisan connecté arrive sur l'espace mobile (`destinationApresConnexion`, option
  `appMobile`). Les autres comptes sont renvoyés vers leur espace par le middleware, y compris un compte BTP
  (`pro_societe`…), qui a aussi une fiche `profiles_artisan` mais n'a pas accès à `/pro/mobile` (règle n° 1
  artisan / BTP). La déconnexion ramène à la page de connexion.
- **Salariés d'une société BTP** (23/11/2026) : l'appli s'ouvre sur le pointage, `/{langue}/pro/dashboard/?p=pointage`,
  pour les rôles d'équipe dont le poste est le chantier — ouvrier, chef de chantier, conducteur de travaux
  (`pageAppliSocieteBtp`, `lib/auth/destination-par-role.ts`). Le gérant, la secrétaire et le comptable gardent le
  tableau de bord. Même décision pour les deux chemins d'entrée : le middleware pour une session déjà ouverte au
  démarrage, la table des destinations pour une connexion au formulaire ou par Google. Aucun autre rôle de compte
  n'est touché. Le module du pointage sait déjà qu'il tourne dans l'appli (`appliNative()`,
  `components/dashboard/btp/pointage/arrierePlan.ts`, lu par `useArrierePlan` depuis `OngletPointer`) : c'est là
  que s'affiche le pointage « téléphone en poche » (géorepérage du système, `@capgo/background-geolocation`), sur
  iPhone seulement depuis le 26/11/2026 (voir « Téléphone en poche retiré de l'appli Android » plus bas).
- **Portée exacte de cette règle** : le middleware ne peut pas distinguer l'appli d'un navigateur (`estAppMobile()`
  ne vit que côté navigateur), elle s'applique donc à toute visite de `/{langue}/pro/mobile`, d'où qu'elle vienne.
  En pratique seule l'appli y va : aucun écran du site ne porte de lien vers `/pro/mobile`. Le même salarié qui
  s'identifie dans un navigateur ordinaire garde, lui, le tableau de bord (`appMobile` faux). Sans session ouverte,
  l'appli part sur la page de connexion, comme avant.
- **Ce qui démarre, et ce qui ne démarre pas** : l'écran du pointage remplace l'accueil au démarrage, mais il ne
  demande JAMAIS la localisation de lui-même. `usePointageAuto` ne relance `watchPosition` au montage que si
  l'employé avait déjà activé le pointage automatique sur CE téléphone (clé `vitfix_btp_pointage_auto`, posée par le
  bouton et effacée par « Arrêter » ou par un refus) **et** que l'autorisation est déjà accordée
  (`navigator.permissions`, état `granted`) — « sans autorisation, on ne déclenche pas de demande sans geste de sa
  part ». La demande système ne part que d'un bouton. Il faut en plus que le gérant ait activé le pointage
  automatique de la société (faux par défaut), que le compte soit relié à une fiche employé, qu'au moins un chantier
  en cours affecté porte une position GPS, qu'aucun pointage à la main ne soit en cours, et que ce téléphone ne
  pointe pas en arrière-plan. Dans ce seul cas, la localisation haute précision tourne dès le démarrage au lieu
  d'attendre l'ouverture du module : batterie consommée plus tôt. Pour tout autre salarié, l'écran s'ouvre et rien
  ne tourne.
- **Téléphone en poche : inchangé par ce lot.** Le géorepérage du système tourne appli fermée, indépendamment de
  l'écran affiché, et les deux modes s'excluent (le pointage page ouverte ne démarre pas tant que l'arrière-plan est
  actif). Seul l'entretien de ses zones avance : relecture de l'autorisation, `synchroniserZones`, repose Android
  (au plus toutes les 12 h) et retrait des zones orphelines ont désormais lieu à chaque démarrage au lieu de
  l'ouverture du module — gain de fiabilité, pas de suivi nouveau.
- **Téléphone en poche retiré de l'appli Android** (26/11/2026, décision de Frédéric pour la première version publiée
  sur Google Play, « sans pour la v1 ») : `ACCESS_BACKGROUND_LOCATION` est retirée du manifeste fusionné
  (`tools:node="remove"` dans `AndroidManifest.xml`) ; sous Android, ni carte, ni demande ou lecture de l'autorisation
  « Toujours », ni texte qui annonce ce mode (`arrierePlanRetireIci()`). Le module n'est plus compilé dans l'appli
  Android : `capacitor.config.ts` donne la liste fermée des plugins Android (`android.includePlugins`, tous ceux du
  `package.json` sauf `@capgo/background-geolocation`), que `cap sync android` applique dans les deux workflows
  Android avant Gradle ; ni récepteurs de zones, ni service, ni canal de notification « Pointage téléphone en poche »,
  ni permission `FOREGROUND_SERVICE`. **Un plugin ajouté au `package.json` doit aussi entrer dans cette liste**, sinon
  il manque à l'appli Android (le test d'invariants le refuse). L'iPhone garde le module (pas de liste iOS). Ce qu'un
  APK de test plus ancien, qui contient encore le module, y avait activé est coupé à l'ouverture de l'écran : zones
  et envois en attente retirés, téléphone retiré du serveur, employé averti. Le pointage appli ouverte et le pointage
  à la main restent ; le site et l'iPhone ne changent pas. Retour par une mise à jour : module remis dans
  `android.includePlugins` (puis `cap sync android`), permission rendue au manifeste, déclaration de la localisation
  en arrière-plan dans la Play Console (https://support.google.com/googleplay/android-developer/answer/9799150), et
  `arrierePlanRetireIci()` à revoir (une version installée sans le module ni la permission ne peut pas accorder
  « Toujours »). Gardes : `tests/mobile/capacitor-config.test.ts`, `tests/components/btp-pointage-arriere-plan.test.tsx`.
- **Cadre légal** : le pointage géolocalisé des salariés reste à cadrer avec Frédéric, en France comme au Portugal
  (point ouvert depuis le 16/11/2026, note hors dépôt).
- **Hors connexion** : page locale `mobile/www/index.html` (`server.errorPath`), en français ou en portugais selon le
  téléphone, avec un bouton « Réessayer ». Sous Android, elle s'affiche aussi pour toute erreur HTTP d'une page
  entière (404, 500, page de défi Cloudflare 403/503 comprises).
- **Liens vers un autre site** (PDF stockés chez Supabase, cartes, e-mail, SMS) : ouverts par les applis du téléphone.
- **« Continuer avec Google »** : voir plus bas — Google refuse de s'authentifier dans une WebView, l'appli ouvre
  donc une fenêtre du navigateur du système et reprend la main par un lien profond.
- `mobile/www/pro/mobile/index.html` n'est jamais affichée : iOS exige un fichier local au chemin de départ, sinon
  l'appli quitte au lancement.

### Limites connues

- Capacitor présente `server.url` comme prévu pour le rechargement à chaud (« not intended for use in production »).
- Apple peut refuser une appli qui n'est « qu'un site » (règle 4.2 de l'App Store). En cas de refus : export limité à
  l'espace mobile, pour l'iPhone seulement.
- Sans réseau, seule la page « hors connexion » s'affiche.
- Téléchargements (rapport PDF, export FEC de l'onglet Documents) : sans effet dans l'appli Android pour l'instant
  (aucun gestionnaire de téléchargement dans Capacitor ; à brancher plus tard sur les plugins Filesystem et Share).
- Une page de défi Cloudflare (mode « Under Attack », Bot Fight Mode, règle WAF) ne peut pas être résolue dans
  l'appli Android : la page hors connexion la remplace.
- Les photos du Proof of Work sont gardées dans le stockage local de la page (comme sur le web) : volume à surveiller.
- Règle 4.8 de l'App Store : proposer « Continuer avec Google » dans l'appli iPhone peut obliger à offrir aussi
  « Se connecter avec Apple ». À trancher avant le dépôt sur l'App Store ; sans effet sur Android, qui part le premier.
- Une autre application du téléphone peut déclarer le même schéma `io.vitfix.pro://` et intercepter le retour, ou
  ouvrir l'appli sur un faux lien : gêne, jamais vol de session (le code ne vaut rien sans le vérificateur). La parade
  est un lien `https://vitfix.io/…` vérifié par `assetlinks.json`, possible une fois l'appli signée pour les stores.
- Icône et écran de démarrage : encore ceux par défaut de Capacitor (logo bleu), à remplacer par ceux de Vitfix.

## Architecture

```
capacitor.config.ts                    ← identité (io.vitfix.pro, « Vitfix Pro »), server.url, page hors connexion
mobile/www/index.html                  ← page « hors connexion », seul contenu affiché depuis l'appli elle-même
mobile/www/pro/mobile/index.html       ← jamais affichée : fichier de départ exigé par iOS
lib/auth/google-app-mobile.ts          ← « Continuer avec Google » : fenêtre du système + retour par lien profond
app/(commun)/auth/callback/route.ts    ← échange du code contre la session, puis aiguillage selon le rôle
app/(commun)/pro/mobile/page.tsx       ← espace mobile artisan (page du site)
lib/app-mobile.ts                      ← estAppMobile()
android/                               ← projet Android (Android Studio)
ios/                                   ← projet iOS (Xcode) ; WKAppBoundDomains = vitfix.io et localhost
scripts/build-mobile.sh                ← cap sync (npm run mobile:build, mobile:android, mobile:ios)
.github/workflows/mobile-android.yml   ← APK de test construit par GitHub
tests/mobile/capacitor-config.test.ts  ← invariants : origine, départ, page hors connexion, identité identique partout
```

## Fonctionnalités de l'espace mobile

- **Accueil** : résumé du jour (rendez-vous du jour et du lendemain), statistiques, actions rapides, alerte des
  rendez-vous en attente.
- **Agenda** : calendrier mensuel, rendez-vous du jour choisi, création rapide.
- **Interventions** : tous les rendez-vous, filtrés (en attente, confirmés, terminés), accès à Proof of Work.
- **Proof of Work** : photos avant / pendant / après avec GPS et horodatage, puis signature du client à l'écran.
- **Documents** : preuves d'intervention archivées, photos, motifs.
- **Paramètres** : informations de l'entreprise, jours travaillés, acceptation automatique, déconnexion.

## « Continuer avec Google » dans l'appli

Google refuse l'authentification dans une WebView intégrée (politique « Use secure browsers », erreur 403
`disallowed_useragent`) : une appli doit passer par une fenêtre du navigateur du système. C'est la méthode de
toutes les applis qui proposent ce bouton — onglet personnalisé Chrome sur Android, SFSafariViewController sur
iPhone — et c'est ce que fait `lib/auth/google-app-mobile.ts` :

1. l'appli demande à Supabase l'URL d'autorisation sans la suivre (`skipBrowserRedirect`), ce qui écrit au passage
   le vérificateur PKCE dans les cookies de vitfix.io **côté WebView** ;
2. elle ouvre cette URL dans la fenêtre du système (plugin `@capacitor/browser`) ;
3. Supabase renvoie vers `io.vitfix.pro://auth/callback?code=…` ; Android (intent-filter de `AndroidManifest.xml`)
   et iPhone (`CFBundleURLTypes` d'`Info.plist`) rendent la main à l'appli, jamais au navigateur ;
4. l'appli referme la fenêtre et va sur `/{langue}/auth/callback?code=…&app=1` : la route serveur échange le code
   contre la session — le vérificateur est dans ses cookies — et aiguille selon le rôle (artisan → espace mobile).

Le lien profond ne porte qu'un code d'autorisation, inutilisable sans le vérificateur de cette WebView : une autre
application du téléphone qui l'imiterait n'ouvrirait aucune session.

**Réglage obligatoire côté Supabase** (une fois, par Frédéric) : tableau de bord du projet →
**Authentication** → **URL Configuration** → **Redirect URLs** → **Add URL** → `io.vitfix.pro://auth/callback`
→ **Save**. Sans cette ligne, Supabase ignore l'adresse de retour, renvoie vers la Site URL, et l'appli ne reçoit
jamais la main : l'utilisateur reste sur le formulaire. Rien à changer dans la console Google : elle ne connaît que
l'adresse de retour de Supabase, inchangée.

Plus tard, pour l'écran de choix du compte Google sans navigateur du tout (`signInWithIdToken` et le SDK natif
Google), il faudra un identifiant OAuth par plateforme dans la console Google, lié à l'empreinte de la clé de
signature de l'appli : à voir quand l'appli sera signée pour les stores.

## Tester sur un téléphone Android (sans Android Studio)

1. Sur GitHub, onglet **Actions** → **App Android — APK de test**. Le workflow tourne seul sur une PR qui touche
   l'appli ; sinon **Run workflow** sur la branche voulue.
2. Ouvrir le run terminé (coche verte), rubrique **Artifacts** → **vitfix-pro-apk-test** : un zip qui contient
   `app-debug.apk`, gardé 14 jours.
3. Copier `app-debug.apk` sur le téléphone, l'ouvrir et autoriser l'installation depuis cette source quand Android le
   demande.
4. Chaque APK est signé par une clé de debug différente : désinstaller l'ancienne version avant d'installer la
   nouvelle. Désinstaller efface les données gardées dans l'appli (photos du Proof of Work, documents de conformité)
   que le miroir serveur `user_storage` n'a pas reprises (il ignore toute valeur de plus de 5 Mo) : essayer avec un
   compte de test.
5. L'APK charge toujours la production : un changement du site apporté par une PR (redirection après connexion…) ne
   s'y voit qu'après sa fusion et son déploiement.

## Construire en local (facultatif)

- `npm run mobile:android` (ou `mobile:ios`, ou `mobile:build` pour les deux) lance `cap sync`, puis
  `npm run mobile:open:android` (Android Studio, JDK 21) ou `npm run mobile:open:ios` (Xcode, sur Mac).
- Rechargement à chaud sur un serveur de dev : remplacer `server.url` par l'adresse du poste
  (`http://192.168.x.x:3000`) et ajouter cette adresse IP à `android/app/src/debug/res/xml/network_security_config.xml`
  (seuls localhost, 127.0.0.1 et 10.0.2.2 y acceptent le HTTP en clair ; `cleartext: true` est ignoré quand le
  manifeste déclare cette configuration), le temps de l'essai seulement : le test d'invariants refuse un tel
  `server.url` dans un commit.

## Publication sur les stores

Deux workflows manuels font tout l'envoi, sans Mac ni Android Studio. Ils ne tournent que sur demande
(**Actions** → le workflow → **Run workflow**), jamais sur une PR : chaque exécution consomme un numéro de version
que le store refusera ensuite de réutiliser.

| | Workflow | Ce qu'il produit |
|---|---|---|
| iPhone | **App iPhone — envoi TestFlight** (`mobile-ios.yml`) | archive signée déposée sur App Store Connect, puis TestFlight |
| Android | **App Android — envoi Play** (`mobile-android-release.yml`) | bundle AAB signé déposé sur le canal Play choisi (test interne par défaut) ; au tout premier envoi, laissé un jour en artefact pour un dépôt à la main |

Les runners macOS standards sont **gratuits et sans limite sur un dépôt public** : aucun Mac n'est nécessaire.

> **Signature iPhone : archive non signée, signature à l'export.** Deux pièges, tous deux constatés sur un
> envoi réel :
> - `CODE_SIGN_IDENTITY` figé dans `project.pbxproj` (« iPhone Developer » du gabarit Capacitor, ou même
>   « Apple Distribution ») entre en conflit avec la signature automatique : *« App has conflicting
>   provisioning settings »* ;
> - en signature automatique, l'archive réclame un profil **de développement**, qu'Apple refuse à une équipe
>   sans appareil enregistré : *« Your team has no devices from which to generate a provisioning profile »*.
>   Un runner n'a pas d'iPhone à déclarer.
>
> D'où le choix : l'archive est fabriquée **sans signature** (`CODE_SIGNING_ALLOWED=NO`) et la signature a lieu
> une seule fois, à l'export, avec un profil **App Store** — qui ne contient aucun appareil. Les deux
> invariants sont gardés par `tests/mobile/chaine-publication.test.ts`.

### Numéros de version

- Le **numéro d'envoi** est automatique et pris sur le numéro du run : `CURRENT_PROJECT_VERSION` côté iPhone,
  `versionCode` côté Android. Il ne recule jamais, et les deux stores refusent un numéro déjà déposé.
- Le **numéro affiché aux utilisateurs** reste à la main : `MARKETING_VERSION`
  (`ios/App/App.xcodeproj/project.pbxproj`) et `versionName` (`android/app/build.gradle`).
- L'identifiant `io.vitfix.pro` ne pourra plus changer une fois l'appli publiée.

### Secrets à créer une fois (Settings → Secrets and variables → Actions)

**iPhone** — une clé d'API App Store Connect suffit : elle laisse Xcode créer lui-même le certificat de
distribution et le profil sur le runner, donc rien à fabriquer dans un trousseau.

1. App Store Connect → **Utilisateurs et accès** → **Intégrations** → **App Store Connect API** → **+**,
   rôle **Admin**, clé d'équipe générée par le détenteur du compte.
   Le rôle compte : `-allowProvisioningUpdates` doit créer un certificat de distribution et un profil, et
   seul **Admin** ouvre « Certificates, Identifiers & Profiles » par l'API. Avec App Manager, le build
   compile puis s'arrête sur « You haven't been given access to cloud-managed distribution certificates ».
2. Le fichier `AuthKey_XXXXXXXX.p8` ne se télécharge **qu'une seule fois** : le garder hors du dépôt.
   S'il est perdu, il faut créer une nouvelle clé et refaire les trois secrets.

| Secret | Où le lire |
|---|---|
| `APPSTORE_KEY_ID` | colonne « Key ID » de la clé |
| `APPSTORE_ISSUER_ID` | « Issuer ID », au-dessus de la liste des clés |
| `APPSTORE_PRIVATE_KEY` | contenu entier du `.p8`, lignes `-----BEGIN PRIVATE KEY-----` comprises |
| `APPLE_TEAM_ID` | Apple Developer → Membership (identifiant d'équipe) |

**Android** — il faut une clé d'envoi (*upload key*, « clé d'importation » dans la Play Console) et un compte
de service Google.

1. Créer la clé, sans JDK, avec OpenSSL (livré avec Git pour Windows), **dans Git Bash** et hors du dépôt :
   `mkdir -p ~/cles-stores && cd ~/cles-stores`, puis trois collages, dans cet ordre.
   - Le certificat :
     ```bash
     MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:4096 -sha256 -days 10000 -nodes \
       -keyout upload.key -out upload.crt -subj "/CN=Vitfix Pro/O=Vitfix/C=PT"
     ```
   - Le magasin `upload.p12` : coller **cette ligne seule**, taper le mot de passe choisi (rien ne s'affiche,
     c'est voulu), puis **Entrée** :
     ```bash
     read -rs -p 'Mot de passe : ' MDP; echo; printf '%s' "$MDP" | openssl pkcs12 -export -inkey upload.key -in upload.crt -name upload -out upload.p12 -passout stdin; unset MDP
     ```
   - Le fichier à coller dans GitHub, puis l'empreinte du certificat :
     ```bash
     base64 -w0 upload.p12 > upload.p12.base64
     openssl x509 -in upload.crt -noout -fingerprint -sha256
     ```

   `MSYS_NO_PATHCONV=1` est indispensable sous Windows : sans lui, Git Bash prend le `/CN=…` pour un chemin et
   le réécrit, et le certificat sort avec un sujet absurde. PowerShell ne convient pas (la continuation `\`
   n'y existe pas). Le mot de passe passe par `read -s` parce que la question d'openssl peut rester bloquée
   dans Git Bash. Cette ligne se colle seule : collée avec la suivante, `read` prendrait la suivante pour le
   mot de passe.
   **Noter l'empreinte SHA-256** affichée par la dernière commande (`sha256 Fingerprint=…`) : la Play Console
   montrera la même pour le certificat de clé d'importation, et le workflow l'affiche à chaque run.
   Garder `upload.p12` et son mot de passe hors du poste et hors du dépôt. Perdue ou compromise, la clé ne
   condamne pas l'appli : avec la signature d'application Play (choix par défaut au premier envoi), Google
   garde la clé qui signe l'appli installée, et la clé d'importation se réinitialise — **Protégé avec Play** →
   **Protection Play Store** → **Gérer la signature d'application Play**, section « Certificat de clé
   d'importation » → **Demander la réinitialisation de la clé d'importation**, avec le certificat PEM d'une
   nouvelle clé (le `upload.crt` que produisent les mêmes commandes). Aucune mise à jour ne part tant que ce
   n'est pas fait. Une fois les secrets collés dans GitHub, effacer les fichiers intermédiaires du poste.
2. **Google Cloud Console** (https://console.cloud.google.com), dans un projet existant ou nouveau :
   **API et services** → **Bibliothèque** → *Google Play Android Developer API* → **Activer**. Il n'y a plus de
   projet à lier depuis la Play Console (l'ancienne page « Accès à l'API ») : l'API s'active dans le projet
   lui-même, et sans elle le premier appel échoue en 403.
3. Dans ce projet : **IAM et administration** → **Comptes de service** → **Créer un compte de service**, puis,
   sur ce compte, onglet **Clés** → **Ajouter une clé** → **Créer une clé** → **JSON** → **Créer** : le fichier
   téléchargé est le secret `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`. Piège : si Google refuse de créer la clé,
   l'organisation Google Cloud du compte applique la contrainte `iam.managed.disableServiceAccountKeyCreation`,
   active d'office pour les organisations créées à partir du 03/05/2024 ; la lever demande le rôle
   *Organization Policy Administrator* (`roles/orgpolicy.policyAdmin`) sur l'organisation.
4. **Play Console** → **Utilisateurs et autorisations** → **Inviter de nouveaux utilisateurs** : l'adresse du
   compte de service (`…@….iam.gserviceaccount.com`), puis, sous **Autorisations de l'application**, l'appli
   Vitfix Pro avec ces trois autorisations (il n'existe pas de rôle « Release manager ») :
   - « Afficher les informations sur l'application (lecture seule) » (*View app information (read-only)*) ;
   - « Déployer les applications sur des canaux de test » (*Release apps to testing tracks*) ;
   - « Mettre les applications à disposition de tous les utilisateurs, exclure des appareils et utiliser la
     signature d'application Play » (*Release to production, exclude devices, and use Play App Signing*).

   Puis **Inviter un utilisateur**. L'appli doit déjà exister dans la Play Console (voir le premier envoi
   ci-dessous). Les droits mettent parfois quelques minutes à se propager : un premier essai en 403 juste
   après l'invitation n'est pas une erreur de configuration.

| Secret | Contenu |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | contenu de `upload.p12.base64` |
| `ANDROID_KEYSTORE_PASSWORD` | mot de passe tapé à la création de `upload.p12` |
| `ANDROID_KEY_ALIAS` | `upload` (le `-name` ci-dessus) |
| `ANDROID_KEY_PASSWORD` | **le même** mot de passe : un `.p12` protège la clé par le mot de passe du magasin, et le workflow refuse deux valeurs différentes |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | le fichier JSON du compte de service, en entier (inutile au premier envoi) |

L'envoi lui-même passe par `scripts/mobile/publier-play.mjs` (API Google Play en fetch direct, aucune action
tierce ni dépendance ajoutée). Avant la construction, l'étape « Contrôler la clé d'envoi » ouvre le magasin
avec `keytool` : un fichier qui n'est pas un `.p12` lisible, un mot de passe faux ou un alias absent arrêtent
le run sur un message clair, sans afficher aucun secret, et l'empreinte SHA-256 du certificat s'affiche dans le
résumé du run. Hors premier envoi, l'AAB signé n'est jamais publié en artefact : sur un dépôt public, il serait
téléchargeable par n'importe qui.

### Le premier envoi Android se dépose à la main

L'API Google Play ne modifie qu'une appli dont un premier bundle a été déposé à la main dans la Play Console
(« you will have to upload at least one APK through the Play Console before you can use this API »,
https://developers.google.com/android-publisher/edits). Le workflow fabrique quand même ce bundle, signé par
la clé d'envoi des secrets : aucun JDK n'est nécessaire sur le poste.

1. **Play Console** → **Créer une application** (une seule fois), si l'appli Vitfix Pro n'existe pas encore.
2. GitHub → **Actions** → **App Android — envoi Play** → **Run workflow**, cocher **premier_envoi**, puis
   **Run workflow**. Le canal, le statut et les notes sont ignorés ; le secret du compte de service n'est pas
   encore nécessaire.
3. Run terminé (coche verte) : rubrique **Artifacts** → **vitfix-pro-aab-premier-envoi**, un zip qui contient
   `app-release.aab`, gardé **un jour** (passé ce délai, relancer le workflow). Le zip téléchargé, supprimer
   l'artefact (icône de corbeille à droite de son nom) : il ne contient que le code public du dépôt et ne
   permet pas de signer à la place de Vitfix, mais sur un dépôt public il resterait téléchargeable par
   n'importe qui jusqu'au lendemain.
4. **Play Console** → Vitfix Pro → **Tester et publier** → **Tests** → **Tests internes** → **Créer une
   version** (en haut à droite ; grisé tant que des tâches de configuration attendent sur le **Tableau de
   bord**). Garder la **signature d'application Play** proposée par défaut : Google génère et garde la clé qui
   signe l'appli installée, la clé d'envoi ne sert qu'à prouver que le bundle vient de Vitfix. Dans **App
   bundles** → **Importer**, choisir `app-release.aab` (sorti du zip), puis **Enregistrer comme brouillon** →
   **Suivant**, vérifier l'écran « Prévisualiser et confirmer » et **Démarrer le déploiement**. Les testeurs
   s'ajoutent dans l'onglet **Testeurs** du même canal.
5. Contrôle : **Protégé avec Play** → **Protection Play Store** → **Gérer la signature d'application Play** :
   l'empreinte SHA-256 du certificat de clé d'importation doit être celle notée à la création de la clé.

Ensuite, chaque envoi passe par le workflow, **premier_envoi décoché** et le secret du compte de service en
place. Tant que l'appli n'a jamais été publiée, Google la tient pour un brouillon et **refuse** une version
déposée en `completed` : garder l'entrée **statut** à `draft`, sa valeur par défaut ; la version apparaît dans
le canal choisi et se publie d'un clic dans la Play Console. Une fois l'appli publiée une première fois,
basculer **statut** sur `completed` pour que les envois suivants partent directement aux testeurs. Un refus
« Only releases with status draft may be created on draft app » signifie que l'appli est encore un brouillon :
relancer en `draft`.

### Ce qui reste manuel dans les consoles

- Fiche du store : description, captures d'écran, catégorie, adresse de la politique de confidentialité
  (`https://vitfix.io/fr/confidentialite/`).
- Google Play : formulaire **Sécurité des données**, classification du contenu, statut de professionnel par appli.
  Adresse de suppression du compte : la page publique `https://vitfix.io/pt/privacidade/eliminar-conta/` (jumelle
  française `https://vitfix.io/fr/confidentialite/suppression-compte/`, chacune reliée à l'autre). Les réponses du
  formulaire disent la même chose que cette page : les fichiers du compte (photo de profil, logo, photos de chantier,
  documents de Conformité, photos des Références chantiers, justificatifs d'inscription) et ses sessions de suivi GPS
  (type Localisation : position, nom affiché, intitulé et adresse de l'intervention, liens des photos, heure de
  départ), quel que soit leur âge, sont effacés avec lui ; pour une société, les documents de ses salariés et de
  l'entreprise, ses notes de frais et leurs justificatifs et les documents pour l'équipe de ses chantiers aussi, jamais
  avec le compte d'un salarié (la page invite à les télécharger avant, sur vitfix.io : pas d'archive ZIP dans l'appli) ;
  les fichiers les plus anciens, rangés hors du dossier du
  compte, sont effacés à la main par le support dans les 30 jours, après vérification (réponse 207 : le support en est
  prévenu par un e-mail que la route envoie avant de répondre ; docs/conformite/sentry-alerts.md, alerte 8 — l'alerte
  Sentry, elle, ne part pas du Worker) ; une demande par e-mail ou un compte refusé en ligne suit la même procédure, à
  la main (même document, « Suppression faite à la main »). Conservés, avec leur durée et leur raison : devis et
  factures, leur numérotation et leurs brouillons, avec le profil professionnel qu'ils désignent réduit aux mentions de
  l'émetteur que portent ces documents (nom, forme juridique, capital, adresse, identifiants légaux, assurance et
  médiateur), et les autres pièces comptables d'une société (dépenses saisies dans les chantiers, situations de travaux,
  retenues de garantie : 10 ans, la loi), les chantiers auxquels ces documents se
  rattachent (titre, dates, budget, statut, taux et montants et rayon du pointage, sans client, adresse, description, équipe ni
  position : 10 ans, comme eux), ce qu'un salarié a fait pour sa société (à
  elle, qui le gère : pointages et leur position, notes de frais et documents de sa fiche compris) et le journal de
  sécurité (1 an : export des données et
  demande de suppression). Une copie d'un fichier effacé peut rester dans un
  cache 24 heures au plus (un an pour une photo ou un logo envoyé avant la mise en production de ce correctif) : l'offre
  FREE de Supabase n'invalide pas le cache à l'effacement. Relevé de la production du 27/11/2026 : aucune session de
  suivi, aucune pièce jointe ; les 9 fichiers que plus rien ne désigne relèvent d'un effacement à la main, dont la page
  ne dépend pas ; après la mise en production, relancer le relevé unique (images remplacées restées à la racine de
  `profile-photos`, fichiers des comptes supprimés avant, fichiers posés à la racine des seaux de dépôt que plus rien
  ne désigne : docs/conformite/sentry-alerts.md, « Relevé unique… », ses trois requêtes) avant de donner l'adresse.
- **Avant de donner l'adresse de la page à Google Play, et au plus tard avant le 19/03/2027** : appliquer en production
  `supabase/migrations/20261128_audit_logs_cleanup.sql` (Frédéric clique Run dans l'éditeur SQL de Supabase). La page
  promet un journal de sécurité gardé 1 an ; le 28/11/2026, aucune tâche ne purge `audit_logs` en production (la tâche
  de la migration 042 n'y existe pas ; plus ancienne ligne du 19/03/2026). Contrôle :
  `select jobname, schedule, active from cron.job where jobname = 'audit_logs_cleanup';`.
- **Une fois le déploiement de la branche feat/stores-android-v1 terminé et vérifié, jamais avant, et avant de donner
  l'adresse de la page à Google Play** : appliquer en production
  `supabase/migrations/20261128b_profiles_artisan_user_id_set_null.sql` (Frédéric clique Run dans l'éditeur SQL de
  Supabase). Déploiement terminé : GitHub → **Actions** → **Deploy to Cloudflare Workers**, le run du commit de fusion
  est vert (environ 7 minutes après la fusion ; tant qu'il tourne ou s'il échoue, c'est la route de main qui répond).
  Relevé du 28/11/2026 : `profiles_artisan.user_id` est en cascade, si bien que la suppression du compte emporte la
  fiche, et la base la refuse (500, rien n'est effacé) pour tout professionnel qui a reçu une réservation (28 en
  production), un avis, une déclaration sociale ou un filleul, un refus que la page ne nomme pas ; la migration passe la
  clé en `set null` et pose un déclencheur qui dépublie la fiche dont le compte disparaît. Jamais avant la fin du
  déploiement : la route de main supprimerait le compte et laisserait la fiche, avec ses données et ce qui la désigne,
  sans prévenir le support ; celle de la branche l'efface avec ce qui la désigne. Entre la fin du déploiement et la
  migration, une demande refusée ainsi (500) se traite à la main (cas A de docs/conformite/sentry-alerts.md). Contrôle :
  `select conname, confdeltype, convalidated from pg_constraint where conrelid = 'public.profiles_artisan'::regclass and
  contype = 'f' and confrelid = 'auth.users'::regclass;` rend une ligne, `n`, `true` ; `select tgname from pg_trigger
  where tgrelid = 'public.profiles_artisan'::regclass and tgname = 'ab_depublier_fiche_sans_compte';` rend une ligne.
  Ensuite, pour une suppression faite à la main : jamais « Delete user » avant la requête 3 de
  docs/conformite/sentry-alerts.md, sans quoi la fiche resterait, `user_id` vide, dépubliée mais avec ses données. Et
  tant que la clé est en `set null`, jamais de retour du site à une version antérieure à cette branche (retour arrière
  du Worker dans Cloudflare, annulation de la fusion) sans remettre d'abord la clé en cascade (Frédéric clique Run ;
  `<nom>` : le `conname` du contrôle) : `alter table public.profiles_artisan drop constraint <nom>, add constraint <nom>
  foreign key (user_id) references auth.users (id) on delete cascade;`.
- **Avant de donner l'adresse de la page à Google Play** : décider, avec le comptable, de la durée réelle de
  conservation des devis et des factures : la page dit 10 ans, aucune tâche ne les supprime (la migration 083
  anonymise le client à 11 ans).
- **Avant de donner l'adresse de la page à Google Play** : valider le cas B de la procédure du support avec le
  comptable (docs/conformite/sentry-alerts.md, liste d'actions) : colonnes gardées dans la fiche (assurance, médiateur,
  forme juridique, capital), compte qui n'a que la numérotation ou que des brouillons, conservation des brouillons,
  colonnes gardées des chantiers que désignent les documents conservés, forme de la fermeture du compte, effacement
  des notes de frais et de leurs justificatifs avec le compte de la société. La page annonce l'état d'aujourd'hui ; la
  réaligner sur la décision.
- **Avant de donner l'adresse de la page à Google Play** : appliquer en production
  `supabase/migrations/20261128c_suppression_compte_avis_rapports_messages.sql` (Frédéric clique Run ; le plus simple,
  juste après la 20261128b ; elle ne dépend d'aucune version du site, aucun retour arrière n'est nécessaire). Relevé du
  28/11/2026 : un avis laissé (`booking_reviews.client_id`), un rapport (`rapports_btp.owner_id`) ou un message envoyé
  (`conversation_messages.sender_id`) font refuser la suppression en ligne (500, rien n'est effacé), un refus que la
  page ne nomme plus ; la migration passe les deux premières clés en cascade et la troisième en `set null`. Contrôle :
  la requête de l'en-tête de la migration rend trois lignes (`booking_reviews client_id c true true`,
  `conversation_messages sender_id n true false`, `rapports_btp owner_id c true true`). La note des fiches n'est pas
  corrigée quand un avis part avec le compte : à décider avec la fermeture des écritures directes de `booking_reviews`,
  ouvertes à tout compte connecté (docs/conformite/sentry-alerts.md, liste d'actions).
- Journal anti-fraude du parrainage, décidé le 28/11/2026 (effacer) : quand un filleul supprime son compte, la route et
  la requête 3 effacent le journal anti-fraude de son parrainage, vident ce que celui-ci a noté de son inscription
  (adresses IP, dates du clic et de l'inscription, identifiants de paiement) et retirent sa fiche de la description du
  crédit du parrain ; le parrainage reste au parrain, sans rien qui le désigne. La page dit effacés « vos parrainages ».
- Fin de la suppression du compte : les phases 3 (tables sans cascade) et 4 (fichiers) de
  `DELETE /api/user/delete-account`, et l'e-mail au support, tournent dans une promesse confiée à `after()` (OpenNext la
  passe à `ctx.waitUntil` du Worker) et attendue par la réponse : si l'appli est fermée pendant la suppression, le
  Worker la mène à son terme. Son début est journalisé avec le compte : une suppression arrêtée en cours de route se
  voit au journal du Worker (docs/conformite/sentry-alerts.md, alerte 8).
- Limites connues de la suppression du compte (à reprendre avant ou après la publication, sans changer la page) :
  - Sentry serveur muet depuis le Worker : son SDK envoie par `node:https`, que le Worker (`compatibility_date`
    2024-09-23, sans `enable_nodejs_http_modules`) remplace par le module d'unenv, dont `request` lève ; les alertes des
    routes serveur n'arrivent pas (à confirmer en lecture dans Sentry ; correctif global à décider à part) ;
  - ordre de mise en production : la correction future de l'espace mobile qui ajoutera l'en-tête
    `Authorization: Bearer` aux appels `/api/tracking/*` (aujourd'hui sans jeton, ils reçoivent 401 et rien n'est écrit)
    ne doit pas précéder cette branche : sans l'index `tracking/proprietaires/{compte}/{jeton}` qu'elle écrit avant
    chaque session, les sessions enregistrées ne seraient rattachées à aucun compte et ne partiraient jamais avec lui.
    Le jeton du lien porte 128 bits d'aléa depuis le 19/12/2026 (`lib/security/tracking-token.ts`).
- App Store : classification d'âge, statut de commerçant par appli, et — pour une publication publique — un compte
  artisan de démonstration pour la revue Apple.
- Inviter les testeurs : **Test interne** côté Play, **TestFlight → testeurs internes** côté Apple.

Le questionnaire de chiffrement à l'export, lui, n'est plus à remplir à chaque build : `Info.plist` déclare
`ITSAppUsesNonExemptEncryption` à `false` (l'appli ne fait que du HTTPS). Sans cette clé, chaque build reste
en « Conformité manquante » et TestFlight refuse de la distribuer, même en interne.

## Vitfix Equipa — l'appli des salariés (iPhone)

**Pourquoi une seconde appli.** Vitfix Pro affiche le site (`server.url`) : Apple refuse ce type d'appli à la
revue publique (règle 4.2, « not sufficiently different from a web browsing experience »). Sur décision de
Frédéric (24 puis 26/11/2026, « tout en mode officiel, fini les TestFlight »), l'iPhone reçoit donc **Vitfix
Equipa** (`apps/equipe`, `io.vitfix.equipe`) : ses écrans (connexion, pointage, chantiers et, depuis la 1.1, la
fiche d'une obra) sont **dans le binaire**, vitfix.io ne sert plus que d'API. Android garde Vitfix Pro sur Google Play.

**Ce qui la rend soumissible** (gardé par `tests/mobile/app-equipe-*.test.ts`) :
- aucun `server.url`, `CapacitorHttp` activé (le dépôt n'expose aucun en-tête CORS) ;
- connexion par e-mail et mot de passe seulement : ni « Continuer avec Google » (règle 4.8), ni inscription
  (règle 5.1.1(v)), ni tarif (règle 3.1.3(c)) ; un salarié est invité par son gérant ;
- la localisation n'est **jamais** une condition pour pointer (règle 5.1.2(i)) et ne quitte pas le téléphone :
  le pointage envoie le chantier, l'heure et le mode ;
- iPhone seul (`TARGETED_DEVICE_FAMILY = 1`), aucune identité de signature figée en Release,
  `ITSAppUsesNonExemptEncryption` à `false`, texte de localisation en pt-PT et en fr (`InfoPlist.strings`),
  manifeste de confidentialité `PrivacyInfo.xcprivacy`, icône de Vitfix Pro (1024, sans transparence).

**Construire en local** (Windows suffit pour tout sauf l'archive) :
```bash
cd apps/equipe
NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_ANON_KEY=… ../../node_modules/.bin/vite build
../../node_modules/.bin/cap sync ios
```
Le build échoue exprès sans ces deux variables : sinon l'appli s'ouvrirait sur un écran blanc.
Après un `cap sync` dans un worktree dont `node_modules` est une jonction, `ios/App/CapApp-SPM/Package.swift`
pointe vers le dossier réel de la jonction : remettre `../../../../../node_modules/@capacitor/<plugin>` avant de
committer (le test l'exige).

**Deux workflows** :

| Workflow | Quand | Ce qu'il fait |
|---|---|---|
| **App iPhone Vitfix Equipa — vérification macOS** (`mobile-ios-equipa-verif.yml`) | chaque PR qui touche `apps/equipe` | types, écrans, `plutil -lint`, archive **non signée** ; aucun secret |
| **App iPhone Vitfix Equipa — envoi App Store Connect** (`mobile-ios-equipa.yml`) | à la demande, depuis `main` | archive non signée, export signé, dépôt sur App Store Connect |

L'envoi réutilise les quatre secrets Apple de Vitfix Pro et `NEXT_PUBLIC_SUPABASE_ANON_KEY` ; l'adresse de
Supabase est lue dans `wrangler.toml` (production). Un workflow ne se lance à la main que s'il existe sur `main` :
le premier envoi suit donc la fusion de la PR.

**Préalables côté Apple, une fois** (Frédéric connecté, Claude peut saisir les champs) :
1. developer.apple.com → Certificates, Identifiers & Profiles → **Identifiers** → **+** → App IDs → App :
   description « Vitfix Equipa », Bundle ID explicite `io.vitfix.equipe`, aucune capability.
2. App Store Connect → **Apps** → **+** → Nouvelle app : iOS, nom « Vitfix Equipa », langue principale
   Portugais (Portugal), identifiant `io.vitfix.equipe`, UGS `VITFIXEQUIPA01`. Sans cette fiche, le dépôt
   échoue (« No suitable application records were found »).

**Avant de soumettre à la revue** :
- un essai du build sur un iPhone, par le groupe de test interne TestFlight de la fiche Equipa (le seul moyen sans
  Mac ; Apple demande une appli « tested on-device », règle 2.1(a)) : connexion, pointage, demande de localisation
  et refus, « mot de passe oublié ». Le même build est ensuite soumis ;
- un compte de démonstration d'un **salarié de terrain** d'une société de démonstration, avec au moins une obra
  « En cours » affectée et géolocalisée (jamais les données d'une société cliente) ;
- le questionnaire « Confidentialité de l'app » (e-mail, identifiant, registos de horas ; localisation **non**
  collectée ; aucun suivi) ;
- les captures, **deux tailles** : « iPhone avec Dynamic Island, écran moyen » (1179 × 2556 ou 1206 × 2622) et, faute
  de « Dynamic Island, grand écran », « Face ID, grand écran » (1284 × 2778 ou 1242 × 2688). Pas d'iPad (iPhone seul),
  mais l'appli s'installe sur iPad en mode compatibilité : la vérifier aussi pendant l'essai.

**Mise à jour 1.1 : la fiche d'une obra** (planning et documents envoyés par la direction). La 1.0 est en ligne depuis
le 19/12/2026, en public : la recherche « vitfix » la trouve. Une mise à jour garde ce mode, sans le formulaire du
paragraphe suivant. En plus de la liste ci-dessus :
- App Store Connect : créer la version 1.1, avec le texte « Nouveautés de cette version » en pt-PT et en fr ;
- les notes de revue de la 1.0 disent « no remote web content », ce qui n'est plus exact. Décrire la fiche (onglet
  Obras, puis une obra) et dire que les PDF et les photos envoyés par la société s'ouvrent dans la feuille Safari, et
  « Abrir no mapa » dans Plans ;
- « Informations de l'app » : revoir « Droits de contenu » (l'appli affiche maintenant des documents déposés par la
  société, dont des fiches de fabricants) et relire le questionnaire d'âge ; les réponses reviennent à Frédéric ;
- dans la démonstration, une obra affectée au salarié avec au moins un document et une étape du Gantt non terminée, sur
  un jour travaillé des 31 prochains : sans eux, le relecteur d'Apple verrait une fiche vide ;
- pendant l'essai sur iPhone : ouvrir un PDF, une photo et Plans, puis revenir à l'appli.

**Soumission et distribution non répertoriée** (prévu pour la 1.0, publiée finalement en public ; clics de Frédéric) :
régler la version sur **« Publier manuellement cette version »** AVANT de soumettre (sinon une approbation arrivée
avant l'accord d'Apple publierait Equipa en public), écrire « unlisted distribution » dans les notes de revue,
soumettre, puis envoyer le formulaire
https://developer.apple.com/contact/request/unlisted-app/ juste après la soumission (Apple le refuse avant). Après
l'accord, la méthode de distribution passe à « App non répertoriée » pour toutes les versions ; publier alors la
version, et donner le lien direct aux salariés.

## Icônes et écran de démarrage

À partir d'une icône 1024 × 1024 : `@capacitor/assets` (`capacitor-assets generate`), ou à la main dans
`android/app/src/main/res/` et `ios/App/App/Assets.xcassets/`.
