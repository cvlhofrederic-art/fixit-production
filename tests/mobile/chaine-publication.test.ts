// @vitest-environment node
// tests/mobile/chaine-publication.test.ts — invariants des deux chaînes d'envoi vers les stores.
// Ces workflows ne tournent que sur demande : une dérive ne se verrait qu'au moment d'envoyer une version,
// trop tard. Les pièges couverts ici ont tous un coût réel — archive impossible sans schéma partagé, signature
// de développement refusée par App Store Connect, versionCode figé que la Play Console rejette au deuxième
// envoi, binaire signé publié en artefact sur un dépôt public (seule exception : le bundle du premier envoi
// Android, sous condition et pour un jour), clé d'envoi illisible découverte au bout de la construction.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import config from '@/capacitor.config'

// Fins de ligne normalisées : le dépôt est en core.autocrlf=true, donc ces fichiers arrivent en CRLF sur le
// poste Windows de Frédéric et en LF sur les runners. Sans cela, les assertions multilignes passeraient en CI
// et échoueraient chez lui dès le premier checkout.
const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), 'utf8').replace(/\r\n/g, '\n')

// Les commentaires de ces workflows citent les options qu'ils expliquent (« -allowProvisioningUpdates »…) :
// les retirer avant de découper le fichier, sinon une assertion tombe sur le commentaire et non sur la commande.
const sansCommentaires = (texte: string) =>
  texte
    .split('\n')
    .filter((ligne) => !/^\s*#/.test(ligne))
    .join('\n')

const SCHEMA = 'ios/App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme'
const PROJET = 'ios/App/App.xcodeproj/project.pbxproj'
const GRADLE = 'android/app/build.gradle'
const WF_IOS = '.github/workflows/mobile-ios.yml'
const WF_ANDROID = '.github/workflows/mobile-android-release.yml'
// Bundle fabriqué par Gradle et reçu par l'API Play : seul fichier qui peut sortir du runner, au premier envoi.
const AAB = 'android/app/build/outputs/bundle/release/app-release.aab'
const SI_PREMIER_ENVOI = '${{ inputs.premier_envoi }}'

// Contenu de la section nommée d'un project.pbxproj.
const section = (projet: string, nom: string): string => {
  const debut = projet.indexOf(`/* Begin ${nom} section */`)
  const fin = projet.indexOf(`/* End ${nom} section */`)
  return debut === -1 || fin === -1 ? '' : projet.slice(debut, fin)
}

// Contenu d'un bloc XCBuildConfiguration repéré par son nom de configuration, dans la section donnée.
const blocsConfiguration = (projet: string, nom: string): string[] =>
  section(projet, 'XCBuildConfiguration')
    .split('isa = XCBuildConfiguration;')
    .slice(1)
    .filter((bloc) => new RegExp(`name = ${nom};`).test(bloc))

// Étapes du job d'un workflow, commentaires retirés. Chaque étape commence par « - » au niveau d'indentation
// des étapes (six espaces) ; ses clés propres (name, if, uses, run…) sont sur cette ligne ou à huit espaces,
// celles de ses blocs with: et env: à dix, comme son script.
type Etape = { texte: string; cles: Record<string, string> }

const lireEtapes = (workflow: string): Etape[] => {
  const texte = sansCommentaires(workflow)
  const debut = texte.indexOf('\n    steps:\n')
  if (debut === -1) return []
  return texte
    .slice(debut + '\n    steps:\n'.length)
    .split(/\n(?= {6}- )/)
    .map((etape) => {
      const cles: Record<string, string> = {}
      for (const ligne of etape.split('\n')) {
        const cle = /^ {6}- ([\w-]+):(.*)$/.exec(ligne) ?? /^ {8}([\w-]+):(.*)$/.exec(ligne)
        if (cle) cles[cle[1]] = cle[2].replace(/\s#.*$/, '').trim()
      }
      return { texte: etape, cles }
    })
}

// Script d'une étape : la ligne run: et les lignes plus indentées qui la suivent.
const scriptDe = (etape: Etape | undefined): string => {
  const lignes = etape?.texte.split('\n') ?? []
  const debut = lignes.findIndex((ligne) => /^ {6}- run:|^ {8}run:/.test(ligne))
  if (debut === -1) return ''
  const fin = lignes.findIndex((ligne, i) => i > debut && ligne.trim() !== '' && !/^ {10}/.test(ligne))
  return lignes.slice(debut, fin === -1 ? undefined : fin).join('\n')
}

const estEnvoiArtefact = (etape: Etape) => (etape.cles.uses ?? '').startsWith('actions/upload-artifact@')

// Écarts à la règle « aucun binaire signé en artefact » : les artefacts d'un dépôt public sont téléchargeables
// par n'importe qui. Une seule exception, dans le seul workflow Android : le bundle du premier envoi, publié
// sous la condition premier_envoi et gardé un jour, parce que l'API Play exige un premier dépôt fait à la main.
// Toute autre mention d'upload-artifact — étape sans cette condition, durée plus longue, deuxième étape, appel
// depuis un script — est un écart. Rend la liste des écarts, vide quand la règle est tenue.
const ecartsArtefacts = (workflow: string, exception: 'premier envoi Android' | 'aucune'): string[] => {
  const mentions = sansCommentaires(workflow).split('upload-artifact').length - 1
  if (exception === 'aucune') return mentions === 0 ? [] : [`${mentions} mention(s) d'upload-artifact`]

  const envois = lireEtapes(workflow).filter(estEnvoiArtefact)
  const ecarts: string[] = []
  if (mentions !== envois.length) ecarts.push('upload-artifact mentionné hors d’une étape « uses: »')
  if (envois.length > 1) ecarts.push(`${envois.length} étapes upload-artifact, une seule permise`)
  for (const envoi of envois) {
    const nom = envoi.cles.name ?? envoi.cles.uses
    if (envoi.cles.if !== SI_PREMIER_ENVOI) {
      ecarts.push(`${nom} : condition « ${envoi.cles.if ?? 'aucune'} » au lieu de « ${SI_PREMIER_ENVOI} »`)
    }
    const duree = /^ {10}retention-days:(.*)$/m.exec(envoi.texte)?.[1].replace(/\s#.*$/, '').trim()
    if (duree !== '1') ecarts.push(`${nom} : retention-days « ${duree ?? 'absent'} » au lieu de 1`)
  }
  return ecarts
}

describe('iPhone — l’archive doit être fabricable sur un runner sans Xcode ouvert', () => {
  it('le schéma App est partagé et suivi par git', () => {
    // Xcode fabrique les schémas dans xcuserdata, qui n'est pas suivi : sans ce fichier, xcodebuild échoue
    // par « scheme not found » et aucune archive n'est produite.
    expect(existsSync(join(process.cwd(), SCHEMA))).toBe(true)
  })

  it('le schéma vise bien la cible App du projet et archive en Release', () => {
    const schema = lire(SCHEMA)
    const identifiant = /BlueprintIdentifier = "([0-9A-F]+)"/.exec(schema)?.[1]
    expect(identifiant, 'aucun BlueprintIdentifier dans le schéma').toBeDefined()

    // L'identifiant doit désigner une vraie cible native du projet, sinon le schéma pointe dans le vide.
    const cibles = section(lire(PROJET), 'PBXNativeTarget')
    expect(cibles).toContain(`${identifiant} /* App */`)

    expect(schema).toMatch(/<ArchiveAction[^>]*\n?\s*buildConfiguration = "Release"/)
    expect(schema).toContain('buildForArchiving = "YES"')
  })

  it('la configuration Release ne fige aucune identité de signature', () => {
    // La signature est automatique : Xcode choisit lui-même le certificat sur le runner. Toute identité
    // figée le met en conflit et l'archive s'arrête sur « App has conflicting provisioning settings » —
    // constaté au premier envoi TestFlight du 22/11/2026, avec « Apple Distribution » comme avec
    // « iPhone Developer », la valeur du gabarit Capacitor.
    for (const bloc of blocsConfiguration(lire(PROJET), 'Release')) {
      expect(bloc).not.toContain('CODE_SIGN_IDENTITY')
    }
  })

  it('aucun identifiant d’équipe Apple n’est écrit dans le dépôt public', () => {
    // Il arrive par secret au moment du build (DEVELOPMENT_TEAM sur la ligne de commande xcodebuild).
    expect(lire(PROJET)).not.toContain('DEVELOPMENT_TEAM')
    expect(lire(WF_IOS)).toContain('DEVELOPMENT_TEAM="$APPLE_TEAM_ID"')
  })

  it('l’archive est fabriquée sans signature, qui n’a lieu qu’à l’export', () => {
    // En signature automatique, `xcodebuild archive` réclame un profil « iOS App Development », qu'Apple
    // refuse à une équipe sans appareil enregistré — ce qu'un runner n'a jamais : « Your team has no devices
    // from which to generate a provisioning profile » (second envoi raté, 23/11/2026). Le profil App Store,
    // lui, ne contient aucun appareil : la signature se fait donc une seule fois, à l'export.
    // Bornes prises sur les noms d'étapes, dans un fichier dont les commentaires ont été retirés.
    const workflow = sansCommentaires(lire(WF_IOS))
    const debutArchive = workflow.indexOf("- name: Archiver l'application")
    const debutExport = workflow.indexOf('- name: Exporter et envoyer sur TestFlight')
    expect(debutArchive, 'étape d’archivage absente').toBeGreaterThan(-1)
    expect(debutExport, 'étape d’export absente, ou placée avant l’archivage').toBeGreaterThan(debutArchive)

    const archive = workflow.slice(debutArchive, debutExport)
    expect(archive).toContain('CODE_SIGNING_ALLOWED=NO')
    expect(archive).not.toContain('-allowProvisioningUpdates')

    const exportation = workflow.slice(debutExport)
    expect(exportation).toContain('-allowProvisioningUpdates')
    expect(exportation).toContain('-authenticationKeyPath')
  })

  it('la conformité au chiffrement est déclarée, sinon TestFlight bloque chaque build', () => {
    // Sans cette clé, l'archive arrive bien sur App Store Connect mais reste en « Conformité manquante » :
    // les testeurs internes ne voient rien tant que le questionnaire n'est pas rempli à la main, build par build.
    const plist = lire('ios/App/App/Info.plist')
    expect(plist).toMatch(/<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/)
  })

  it('le guide prescrit le rôle Admin pour la clé d’API, seul à ouvrir les certificats', () => {
    // App Manager compile puis échoue sur « cloud-managed distribution certificates ».
    const guide = lire('MOBILE_GUIDE.md')
    expect(guide).toContain('rôle **Admin**')
    expect(guide).not.toContain('rôle **App Manager**')
  })

  it('le guide donne la commande openssl utilisable dans Git Bash', () => {
    // Sans MSYS_NO_PATHCONV=1, Git Bash réécrit le -subj en chemin Windows et le certificat sort faux.
    const guide = lire('MOBILE_GUIDE.md')
    expect(guide).toMatch(/MSYS_NO_PATHCONV=1 openssl req/)
  })
})

describe('Android — le bundle doit être signé et numéroté par la CI', () => {
  const gradle = lire(GRADLE)

  it('le versionCode vient de l’environnement, pas d’une constante', () => {
    // La Play Console refuse un versionCode déjà envoyé : figé à 1, le deuxième dépôt échoue.
    expect(gradle).toContain('System.getenv("ANDROID_VERSION_CODE")')
    expect(gradle).not.toMatch(/versionCode\s+\d+/)
  })

  it('la clé d’envoi vient de l’environnement et sert au type release', () => {
    expect(gradle).toContain('System.getenv("ANDROID_KEYSTORE_FILE")')
    expect(gradle).toContain('signingConfig signingConfigs.release')
    // Aucun chemin ni mot de passe en clair dans le dépôt.
    expect(gradle).not.toMatch(/storePassword\s+["']/)
    expect(gradle).not.toMatch(/keyPassword\s+["']/)
  })

  it('le workflow envoie sur l’identifiant d’application de capacitor.config.ts', () => {
    expect(lire(WF_ANDROID)).toContain(`PLAY_PACKAGE_NAME: ${config.appId}`)
  })

  it('le statut d’envoi est réglable et vaut draft par défaut', () => {
    // Tant que l'appli n'a jamais été publiée, Google refuse une version « completed » : le premier envoi
    // doit arriver en brouillon, sans quoi le dépôt échoue après la construction du bundle.
    const workflow = lire(WF_ANDROID)
    expect(workflow).toContain('PLAY_STATUS: ${{ inputs.statut }}')
    expect(workflow).toContain('options: [draft, completed]')
    // Bloc de l'entrée « statut » isolé par index, et non par une expression régulière à quantificateurs
    // imbriqués : celle-ci partait en retour sur trace exponentiel (CodeQL, « Inefficient regular expression »).
    const debut = workflow.indexOf('      statut:')
    const fin = workflow.indexOf('      notes:')
    expect(debut, 'entrée « statut » absente du workflow').toBeGreaterThan(-1)
    expect(fin, 'entrée « notes » absente après « statut »').toBeGreaterThan(debut)
    expect(workflow.slice(debut, fin)).toContain('default: draft')
  })
})

describe('Android — premier envoi : bundle déposé à la main, sans l’API', () => {
  // L'API Google Play ne modifie qu'une appli dont un premier bundle a été déposé à la main dans la Play Console
  // (https://developers.google.com/android-publisher/edits) : ce run-là fabrique le bundle et s'arrête là.
  const workflow = lire(WF_ANDROID)
  const etapes = lireEtapes(workflow)
  const etapeNommee = (nom: string) => etapes.find((etape) => etape.cles.name === nom)

  it('premier_envoi est une case à cocher, décochée par défaut', () => {
    // Décochée, le run fait ce qu'il faisait avant : tous les secrets contrôlés, envoi par l'API, aucun artefact.
    const debut = workflow.indexOf('      premier_envoi:')
    const fin = workflow.indexOf('\npermissions:', debut)
    expect(debut, 'entrée « premier_envoi » absente').toBeGreaterThan(-1)
    expect(fin, 'entrée « premier_envoi » hors du bloc des entrées').toBeGreaterThan(debut)
    const bloc = workflow.slice(debut, fin)
    expect(bloc).toContain('type: boolean')
    expect(bloc).toContain('default: false')
  })

  it('n’appelle l’API Play que hors premier envoi', () => {
    const envois = etapes.filter((etape) => scriptDe(etape).includes('scripts/mobile/publier-play.mjs'))
    expect(envois).toHaveLength(1)
    expect(envois[0].cles.if).toBe('${{ !inputs.premier_envoi }}')
  })

  it('n’exige le compte de service que hors premier envoi, les secrets de signature à chaque run', () => {
    const verification = etapeNommee('Vérifier les secrets')
    expect(verification?.texte).toContain(`PREMIER_ENVOI: ${SI_PREMIER_ENVOI}`)
    const lignes = scriptDe(verification)
      .split('\n')
      .map((ligne) => ligne.trim())
    const garde = lignes.indexOf('if [ "$PREMIER_ENVOI" != "true" ]; then')
    expect(garde, 'garde du premier envoi absente').toBeGreaterThan(-1)
    expect(lignes[garde + 1]).toBe(
      '[ -n "$GOOGLE_PLAY_SERVICE_ACCOUNT_JSON" ] || manquants="$manquants GOOGLE_PLAY_SERVICE_ACCOUNT_JSON"',
    )
    expect(lignes[garde + 2]).toBe('fi')
    expect(lignes.filter((ligne) => ligne.includes('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON'))).toHaveLength(1)

    for (const secret of ['ANDROID_KEYSTORE_BASE64', 'ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD']) {
      const ligne = lignes.indexOf(`[ -n "$${secret}" ] || manquants="$manquants ${secret}"`)
      expect(ligne, `${secret} doit être contrôlé à chaque run`).toBeGreaterThan(-1)
      expect(ligne, `${secret} ne doit pas dépendre du premier envoi`).toBeLessThan(garde)
    }
  })

  it('publie le bundle construit, et lui seul, en artefact gardé un jour', () => {
    const artefacts = etapes.filter(estEnvoiArtefact)
    expect(artefacts).toHaveLength(1)
    expect(artefacts[0].cles.if).toBe(SI_PREMIER_ENVOI)
    // Le fichier même que l'API recevrait : ni magasin de clés, ni APK, ni dossier entier.
    expect(etapeNommee('Envoyer sur la Play Console')?.texte).toContain(`PLAY_AAB: ${AAB}`)
    const options = artefacts[0].texte.split('\n').map((ligne) => ligne.trim())
    expect(options).toContain(`path: ${AAB}`)
    expect(options).toContain('retention-days: 1')
    expect(options).toContain('if-no-files-found: error')
  })
})

describe('la garde des artefacts refuse chaque écart à la règle', () => {
  // Variantes fabriquées à partir du vrai workflow, une par écart possible : sans elles, une garde devenue trop
  // large (qui accepterait tout) passerait inaperçue.
  const workflow = sansCommentaires(lire(WF_ANDROID))
  const artefact = lireEtapes(workflow).find(estEnvoiArtefact)?.texte ?? ''
  const remplacerArtefact = (nouveau: string) => workflow.replace(artefact, () => nouveau)
  const variantes: [string, string][] = [
    ['étape sans condition', remplacerArtefact(artefact.replace(/^ {8}if: .*\n/m, ''))],
    ['condition always()', remplacerArtefact(artefact.replace(SI_PREMIER_ENVOI, 'always()'))],
    ['condition inversée', remplacerArtefact(artefact.replace(SI_PREMIER_ENVOI, '${{ !inputs.premier_envoi }}'))],
    ['gardé quatorze jours', remplacerArtefact(artefact.replace('retention-days: 1', 'retention-days: 14'))],
    ['durée par défaut du dépôt', remplacerArtefact(artefact.replace(/^ {10}retention-days: .*\n/m, ''))],
    ['deuxième étape upload-artifact', remplacerArtefact(`${artefact}\n${artefact.replace(/name: .*/, 'name: Autre')}`)],
    [
      'upload-artifact lancé depuis un script',
      workflow.replace(
        './gradlew bundleRelease --no-daemon --stacktrace',
        (commande) => `${commande} && node scripts/upload-artifact.mjs app-release.aab`,
      ),
    ],
  ]

  it('le vrai workflow passe la garde', () => {
    expect(artefact, 'étape upload-artifact du premier envoi introuvable').not.toBe('')
    expect(ecartsArtefacts(workflow, 'premier envoi Android')).toEqual([])
  })

  it.each(variantes)('refuse : %s', (_cas, variante) => {
    expect(variante, 'la variante doit différer du vrai workflow').not.toBe(workflow)
    expect(ecartsArtefacts(variante, 'premier envoi Android')).not.toEqual([])
  })

  it('refuse l’exception hors du workflow Android', () => {
    expect(ecartsArtefacts(workflow, 'aucune')).not.toEqual([])
  })
})

describe('Android — la clé d’envoi est contrôlée avant Gradle', () => {
  // Un magasin illisible, un mot de passe faux ou un alias absent ne se voyaient qu'au bout de la construction,
  // sur un message de Gradle difficile à lire.
  const workflow = lire(WF_ANDROID)
  const etapes = lireEtapes(workflow)
  const depot = etapes.findIndex((etape) => etape.cles.name === "Déposer la clé d'envoi")
  const controle = etapes.findIndex((etape) => etape.cles.name === "Contrôler la clé d'envoi")
  const gradle = etapes.findIndex((etape) => scriptDe(etape).includes('./gradlew bundleRelease'))
  const script = scriptDe(etapes[controle])

  it('keytool ouvre le magasin PKCS12 après son dépôt et avant la construction, à chaque run', () => {
    expect(depot, 'étape de dépôt de la clé absente').toBeGreaterThan(-1)
    expect(controle, 'contrôle keytool absent, ou placé avant le dépôt de la clé').toBeGreaterThan(depot)
    expect(gradle, 'construction placée avant le contrôle keytool').toBeGreaterThan(controle)
    // Aucune condition : le premier envoi est contrôlé comme les suivants.
    expect(etapes[controle].cles.if).toBeUndefined()
    // keytool du JDK 21 du runner, celui de Gradle : le poste de Frédéric n'a pas de JDK.
    expect(script).toContain('keytool="$JAVA_HOME_21_X64/bin/keytool"')
    expect(script).toContain('magasin="$RUNNER_TEMP/upload.keystore"')
    expect(script).toContain('"$keytool" -list -storetype PKCS12 -keystore "$magasin"')
    // Échec lisible : un message annoté, puis l'arrêt du job.
    expect(script).toContain('echo "::error::')
    expect(script).toContain('exit 1')
  })

  it('n’affiche aucun secret : mot de passe lu dans l’environnement, sortie de keytool jamais montrée', () => {
    const appels = script.match(/"\$keytool"/g) ?? []
    expect(appels.length).toBeGreaterThan(0)
    // Chaque appel lit le mot de passe par -storepass:env — jamais en argument, que les autres processus du
    // runner peuvent lire — et voit sa sortie capturée dans une variable.
    expect(script.match(/-storepass:env ANDROID_KEYSTORE_PASSWORD/g) ?? []).toHaveLength(appels.length)
    expect(script.match(/sortie=\$\("\$keytool" [^\n]*2>&1\)/g) ?? []).toHaveLength(appels.length)
    const executable = sansCommentaires(workflow)
    expect(executable).not.toMatch(/-storepass(?!:env)/)
    expect(executable).not.toContain('-keypass')
    expect(executable).not.toMatch(/set -x|xtrace/)
    expect(script).not.toMatch(/(?:echo|printf|cat)[^\n]*\$\{?sortie/)
  })

  it('exige le même mot de passe pour la clé que pour le magasin PKCS12', () => {
    // openssl pkcs12 -export protège la clé par le mot de passe du magasin : un ANDROID_KEY_PASSWORD différent
    // ferait échouer la signature au bout de la construction.
    expect(script).toContain('if [ "$ANDROID_KEY_PASSWORD" != "$ANDROID_KEYSTORE_PASSWORD" ]; then')
  })
})

describe('Android — le guide suit les consoles de Google telles qu’elles sont', () => {
  const guide = lire('MOBILE_GUIDE.md')

  it('donne les trois autorisations Play du compte de service, pas un rôle qui n’existe pas', () => {
    // Il n'y a pas de rôle « Release manager » dans la Play Console : ce sont des autorisations d'application.
    expect(guide).not.toContain('rôle **Release manager**')
    expect(guide).toContain('*View app information (read-only)*')
    expect(guide).toContain('*Release apps to testing tracks*')
    expect(guide).toContain('*Release to production, exclude devices, and use Play App Signing*')
  })

  it('fait taper le mot de passe du magasin sans écho, la question d’openssl pouvant bloquer Git Bash', () => {
    expect(guide).toContain(`read -rs -p 'Mot de passe : ' MDP; echo; printf '%s' "$MDP" | openssl pkcs12 -export`)
    expect(guide).toContain('-passout stdin; unset MDP')
  })

  it('décrit le premier envoi à la main par l’artefact du workflow', () => {
    expect(guide).toContain('premier_envoi')
    expect(guide).toContain('vitfix-pro-aab-premier-envoi')
  })
})

describe('les deux workflows d’envoi respectent les règles CI du dépôt', () => {
  for (const chemin of [WF_IOS, WF_ANDROID]) {
    describe(chemin, () => {
      const workflow = lire(chemin)

      it('ne tourne que sur demande', () => {
        // Un déclenchement sur PR consommerait un numéro de version à chaque poussée.
        expect(workflow).toContain('workflow_dispatch:')
        expect(workflow).not.toMatch(/^\s{2}(pull_request|push|schedule):/m)
      })

      it('part sans aucune permission, et n’accorde que la lecture au job', () => {
        expect(workflow).toContain('permissions: {}')
        expect(workflow).toContain('contents: read')
      })

      it('épingle chaque action par un SHA de commit', () => {
        const versions = [...workflow.matchAll(/uses: [^@\s]+@(\S+)/g)].map((m) => m[1])
        expect(versions.length).toBeGreaterThan(0)
        for (const version of versions) expect(version).toMatch(/^[0-9a-f]{40}$/)
      })

      it('ne met aucune expression ${{ }} dans un script run:', () => {
        // Recopiée telle quelle dans le shell, une expression y devient une injection possible : tout passe
        // par env:.
        const etapes = lireEtapes(workflow)
        expect(etapes.length).toBeGreaterThan(0)
        for (const etape of etapes) expect(scriptDe(etape), etape.cles.name).not.toContain('${{')
      })

      it('ne garde pas le jeton GitHub après le checkout', () => {
        const checkouts = lireEtapes(workflow).filter((etape) => (etape.cles.uses ?? '').startsWith('actions/checkout@'))
        expect(checkouts.length).toBeGreaterThan(0)
        for (const etape of checkouts) expect(etape.texte).toMatch(/^ {10}persist-credentials: false$/m)
      })

      it('ne publie aucun binaire signé en artefact, hors le bundle du premier envoi Android', () => {
        // Les artefacts d'un dépôt public sont téléchargeables par n'importe qui.
        expect(ecartsArtefacts(workflow, chemin === WF_ANDROID ? 'premier envoi Android' : 'aucune')).toEqual([])
      })

      it('efface le matériel de signature même quand le job échoue', () => {
        expect(workflow).toMatch(/if: always\(\)\n\s+run: rm -/)
      })
    })
  }
})
