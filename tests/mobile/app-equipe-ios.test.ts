// @vitest-environment node
// tests/mobile/app-equipe-ios.test.ts — invariants du projet iOS de « Vitfix Equipa » (apps/equipe/ios) et de sa
// chaîne d'envoi (mobile-ios-equipa.yml). Le projet se règle sous Windows, sans Xcode, et l'envoi n'a lieu
// qu'après la fusion : une dérive ne se verrait qu'au moment d'envoyer, ou à la revue d'Apple. Chaque garde
// ci-dessous reprend un piège réel — les deux envois ratés de Vitfix Pro (22-23/11/2026), un chemin de poste
// écrit dans Package.swift, une icône avec transparence refusée après dépôt, une autorisation demandée sans texte.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { describe, expect, it } from 'vitest'
import configEquipe from '@/apps/equipe/capacitor.config'

const racine = process.cwd()
// Fins de ligne normalisées : core.autocrlf=true (CRLF sous Windows, LF sur les runners).
const lire = (chemin: string) => readFileSync(join(racine, chemin), 'utf8').replace(/\r\n/g, '\n')
const sansCommentaires = (texte: string) =>
  texte
    .split('\n')
    .filter(ligne => !/^\s*#/.test(ligne))
    .join('\n')

const IOS = 'apps/equipe/ios/App'
const PROJET = `${IOS}/App.xcodeproj/project.pbxproj`
const SCHEMA = `${IOS}/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme`
const PLIST = `${IOS}/App/Info.plist`
const PACKAGE_SWIFT = `${IOS}/CapApp-SPM/Package.swift`
const WF_ENVOI = '.github/workflows/mobile-ios-equipa.yml'
const WF_VERIF = '.github/workflows/mobile-ios-equipa-verif.yml'

const section = (projet: string, nom: string): string => {
  const debut = projet.indexOf(`/* Begin ${nom} section */`)
  const fin = projet.indexOf(`/* End ${nom} section */`)
  return debut === -1 || fin === -1 ? '' : projet.slice(debut, fin)
}
const blocsConfiguration = (projet: string, nom: string): string[] =>
  section(projet, 'XCBuildConfiguration')
    .split('isa = XCBuildConfiguration;')
    .slice(1)
    .filter(bloc => bloc.includes(`name = ${nom};`))

describe('projet iOS d’Equipa — fabricable sur un runner sans Xcode ouvert', () => {
  const projet = lire(PROJET)

  it('le schéma App est partagé, vise la cible App et archive en Release', () => {
    expect(existsSync(join(racine, SCHEMA))).toBe(true)
    const schema = lire(SCHEMA)
    const identifiant = /BlueprintIdentifier = "([0-9A-F]+)"/.exec(schema)?.[1]
    expect(identifiant, 'aucun BlueprintIdentifier dans le schéma').toBeDefined()
    expect(section(projet, 'PBXNativeTarget')).toContain(`${identifiant} /* App */`)
    expect(schema).toMatch(/<ArchiveAction[^>]*\n?\s*buildConfiguration = "Release"/)
  })

  it('aucune identité de signature figée en Release, aucun identifiant d’équipe dans le dépôt public', () => {
    const releases = blocsConfiguration(projet, 'Release')
    expect(releases.length).toBe(2)
    for (const bloc of releases) expect(bloc).not.toContain('CODE_SIGN_IDENTITY')
    expect(projet).not.toContain('DEVELOPMENT_TEAM')
  })

  it('identifiant de lot = appId de capacitor.config.ts, distinct de Vitfix Pro', () => {
    const identifiants = [...projet.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map(m => m[1])
    expect(identifiants.length).toBeGreaterThan(0)
    for (const id of identifiants) expect(id).toBe(configEquipe.appId)
    expect(configEquipe.appId).toBe('io.vitfix.equipe')
  })

  it('iPhone seul : ni revue ni captures iPad', () => {
    const familles = [...projet.matchAll(/TARGETED_DEVICE_FAMILY = ([^;]+);/g)].map(m => m[1])
    expect(familles.length).toBe(2)
    for (const famille of familles) expect(famille).toBe('1')
  })

  it('textes localisés et manifeste de confidentialité copiés dans le bundle (phase Resources)', () => {
    const ressources = section(projet, 'PBXResourcesBuildPhase')
    expect(ressources).toContain('PrivacyInfo.xcprivacy in Resources')
    expect(ressources).toContain('InfoPlist.strings in Resources')
    const variantes = section(projet, 'PBXVariantGroup')
    expect(variantes).toContain('/* pt-PT */')
    expect(variantes).toContain('/* fr */')
    expect(projet).toMatch(/knownRegions = \([^)]*"pt-PT",[^)]*fr,/)
  })
})

describe('Info.plist d’Equipa — ce que la revue d’Apple lit', () => {
  const plist = lire(PLIST)

  it('conformité au chiffrement déclarée (sinon « Conformité manquante » à chaque build)', () => {
    expect(plist).toMatch(/<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/)
  })

  it('localisation « appli ouverte » seulement, avec son texte (règle 5.1.1)', () => {
    expect(plist).toMatch(/<key>NSLocationWhenInUseUsageDescription<\/key>\s*<string>[^<]{40,}<\/string>/)
    expect(plist).not.toContain('NSLocationAlways')
    expect(plist).not.toContain('UIBackgroundModes')
  })

  it('rien de Vitfix Pro : ni caméra, ni schéma d’URL, ni domaines liés', () => {
    expect(plist).not.toContain('NSCameraUsageDescription')
    expect(plist).not.toContain('CFBundleURLTypes')
    expect(plist).not.toContain('WKAppBoundDomains')
  })

  it('langues déclarées (portugais par défaut, français) : la WebView rend la langue du téléphone', () => {
    expect(plist).toMatch(/<key>CFBundleDevelopmentRegion<\/key>\s*<string>pt-PT<\/string>/)
    expect(plist).toMatch(/<key>CFBundleLocalizations<\/key>\s*<array>\s*<string>pt-PT<\/string>\s*<string>fr<\/string>/)
  })

  it('le texte de localisation, en pt-PT et en fr, dit que la position ne quitte pas le téléphone', () => {
    const pt = lire(`${IOS}/App/pt-PT.lproj/InfoPlist.strings`)
    const fr = lire(`${IOS}/App/fr.lproj/InfoPlist.strings`)
    expect(pt).toContain('"NSLocationWhenInUseUsageDescription" = "')
    expect(pt).toContain('não sai do telemóvel')
    expect(fr).toContain('ne quitte pas le téléphone')
    // C'est vrai : le pointage envoie le chantier, l'heure et le mode, jamais de coordonnées.
    expect(lire('apps/equipe/src/ecrans/Pointage.tsx')).not.toContain('latitude')
  })

  it('manifeste de confidentialité : aucun suivi, données liées à la fonctionnalité', () => {
    const manifeste = lire(`${IOS}/App/PrivacyInfo.xcprivacy`)
    expect(manifeste).toMatch(/<key>NSPrivacyTracking<\/key>\s*<false\/>/)
    expect(manifeste).toContain('NSPrivacyCollectedDataTypeEmailAddress')
    expect(manifeste).not.toContain('NSPrivacyCollectedDataTypePreciseLocation')
  })
})

describe('Package.swift d’Equipa — chemins valables sur tout poste et sur le runner', () => {
  const swift = lire(PACKAGE_SWIFT)
  const plugins = Object.keys(JSON.parse(lire('apps/equipe/package.json')).dependencies).filter(
    nom => nom.startsWith('@capacitor/') && !['@capacitor/core', '@capacitor/android', '@capacitor/ios'].includes(nom),
  )

  it.each(plugins)('%s est compilé, depuis node_modules du dépôt', plugin => {
    expect(swift).toContain(`path: "../../../../../node_modules/${plugin}"`)
  })

  it('aucun chemin d’un poste (worktree, jonction)', () => {
    expect(swift).not.toMatch(/worktrees|train-hugo|btp-modules/)
  })
})

describe('icône d’Equipa', () => {
  it('icône App Store 1024 × 1024 sans transparence (sinon refus après dépôt)', () => {
    const png = readFileSync(join(racine, `${IOS}/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`))
    expect(png.readUInt32BE(16)).toBe(1024)
    expect(png.readUInt32BE(20)).toBe(1024)
    expect([4, 6]).not.toContain(png[25])
  })
})

describe('mobile-ios-equipa.yml — la chaîne éprouvée de Vitfix Pro, sur le projet d’Equipa', () => {
  const workflow = lire(WF_ENVOI)
  const sansNotes = sansCommentaires(workflow)

  it('ne tourne que sur demande, sans permission au workflow, lecture seule au job', () => {
    expect(workflow).toContain('workflow_dispatch:')
    expect(workflow).not.toMatch(/^\s{2}(pull_request|push|schedule):/m)
    expect(workflow).toContain('permissions: {}')
    expect(workflow).toContain('contents: read')
  })

  it('épingle chaque action par un SHA, ne publie aucun binaire, efface la clé même en échec', () => {
    const versions = [...workflow.matchAll(/uses: [^@\s]+@(\S+)/g)].map(m => m[1])
    expect(versions.length).toBeGreaterThan(0)
    for (const version of versions) expect(version).toMatch(/^[0-9a-f]{40}$/)
    expect(workflow).not.toContain('upload-artifact')
    expect(workflow).toMatch(/if: always\(\)\n\s+run: rm -/)
  })

  it('aucune expression ${{ }} hors d’une variable d’environnement (jamais dans un run:)', () => {
    // Règle du dépôt (.claude/rules/github-actions.md) : secrets et entrées passent par env:.
    const lignes = sansNotes.split('\n').filter(ligne => ligne.includes('${{'))
    expect(lignes.length).toBeGreaterThan(0)
    for (const ligne of lignes) expect(ligne).toMatch(/^\s+[A-Z_]+: \$\{\{ [^}]+ \}\}$/)
  })

  it('archive non signée du projet d’Equipa, signature à l’export seulement', () => {
    const debutArchive = sansNotes.indexOf("- name: Archiver l'application")
    const debutExport = sansNotes.indexOf('- name: Exporter et envoyer sur App Store Connect')
    expect(debutArchive).toBeGreaterThan(-1)
    expect(debutExport).toBeGreaterThan(debutArchive)
    const archive = sansNotes.slice(debutArchive, debutExport)
    expect(archive).toContain('-project apps/equipe/ios/App/App.xcodeproj')
    expect(archive).toContain('CODE_SIGNING_ALLOWED=NO')
    expect(archive).not.toContain('-allowProvisioningUpdates')
    const exportation = sansNotes.slice(debutExport)
    expect(exportation).toContain('-allowProvisioningUpdates')
    expect(exportation).not.toContain('testFlightInternalTestingOnly')
  })

  it('construit les écrans avant la synchronisation, avec l’adresse de production de wrangler.toml', () => {
    const ecrans = sansNotes.indexOf('- name: Construire les écrans')
    const synchro = sansNotes.indexOf('- name: Synchroniser Capacitor (iOS)')
    expect(ecrans).toBeGreaterThan(-1)
    expect(synchro).toBeGreaterThan(ecrans)
    expect(sansNotes).toContain('wrangler.toml')
    expect(sansNotes).not.toContain('npx ')
  })
})

describe('mobile-ios-equipa-verif.yml — vérification de PR sans aucun secret', () => {
  const workflow = lire(WF_VERIF)

  it('tourne sur les PR qui touchent l’appli, sans lire aucun secret ni rien signer', () => {
    expect(workflow).toContain('pull_request:')
    expect(workflow).toContain('"apps/equipe/**"')
    expect(workflow).not.toContain('secrets.')
    expect(workflow).toContain('CODE_SIGNING_ALLOWED=NO')
    expect(workflow).not.toContain('-allowProvisioningUpdates')
  })

  it('contrôle les types de l’appli (le tsc de la racine l’exclut) et les plist', () => {
    expect(workflow).toContain('tsc -p apps/equipe/tsconfig.json')
    expect(workflow).toContain('plutil -lint')
  })

  it('se déclenche aussi quand change un module du site que l’appli importe, ou le serveur du pointage', () => {
    // Chaque iPhone garde ses écrans : une rupture de /api/btp/pointage casserait les versions installées.
    // On relève les imports « @/… » réels de l'appli : chacun doit être couvert par un chemin du filtre.
    // Toutes ses sources, et non une liste écrite à la main : un écran ajouté demain, qui importerait un module
    // du site absent du filtre, ne passerait plus inaperçu.
    const sources = readdirSync(join(racine, 'apps/equipe/src'), { recursive: true, encoding: 'utf8' })
      .filter(nom => nom.endsWith('.ts') || nom.endsWith('.tsx'))
      .map(nom => `apps/equipe/src/${nom.replace(/\\/g, '/')}`)
    expect(sources.length).toBeGreaterThan(5)
    const imports = new Set<string>()
    for (const fichier of sources) {
      for (const m of lire(fichier).matchAll(/from '@\/([^']+)'/g)) imports.add(m[1])
    }
    expect(imports.size).toBeGreaterThan(0)
    for (const vise of imports) {
      const chemin = vise.endsWith('.ts') ? vise : `${vise}.ts`
      expect(workflow, `${chemin} n'est pas dans le filtre paths`).toContain(`"${chemin}"`)
      // Ce module en importe d'autres, que le contrôle des types de l'appli compile avec lui : ajoutés à l'ensemble, ils
      // passent à leur tour dans la boucle.
      for (const m of lire(chemin).matchAll(/from '(@\/|\.\.?\/)([^']+)'/g)) {
        imports.add(m[1] === '@/' ? m[2] : posix.join(posix.dirname(chemin), m[1], m[2]))
      }
    }
    // Le parcours va au-delà des imports directs : lib/btp/pointage-regles.ts tire celui-ci.
    expect([...imports]).toContain('lib/btp/equipe-par-jour')
    expect(workflow).toContain('"app/api/btp/pointage/**"')
  })
})
