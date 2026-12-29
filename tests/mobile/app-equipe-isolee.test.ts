// @vitest-environment node
// tests/mobile/app-equipe-isolee.test.ts — invariants de « Vitfix Equipa » (apps/equipe), l'application des
// salariés d'une société BTP.
//
// Elle est volontairement bâtie à l'opposé de l'appli Vitfix Pro de la racine : ses écrans sont DANS le binaire,
// alors que Vitfix Pro affiche le site (server.url). Trois choses doivent rester vraies, et aucune ne se verrait
// avant un rejet d'Apple ou un téléphone en main :
//
//  1. le site ne doit JAMAIS importer ce sous-projet : sinon son code entrerait dans le bundle du Worker
//     Cloudflare, qui est à 84 % de sa limite de 64 Mio ;
//  2. son capacitor.config.ts ne doit JAMAIS prendre de server.url : c'est ce qui la ferait retomber sous la
//     règle 4.2 d'Apple (« not sufficiently different from a web browsing experience ») ;
//  3. CapacitorHttp doit rester activé : le dépôt n'expose aucun en-tête CORS, donc sans lui le téléphone
//     bloquerait chaque appel à vitfix.io avant même qu'il parte.
//
// Et l'écran de connexion ne doit offrir ni fournisseur tiers (règle 4.8), ni inscription (règle 5.1.1(v)).

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import configEquipe from '@/apps/equipe/capacitor.config'
import configPro from '@/capacitor.config'

const racine = process.cwd()
const lire = (chemin: string) => readFileSync(join(racine, chemin), 'utf8')

/**
 * Code d'un fichier sans ses commentaires. Indispensable ici : les commentaires de ces fichiers EXPLIQUENT
 * justement ce qui n'y est pas (« aucun Continuer avec Google », « pas d'inscription »), et une recherche de
 * texte brut les prendrait pour du code. Fait ligne à ligne, sans expression régulière à retour arrière.
 */
const lireCode = (chemin: string): string =>
  lire(chemin)
    .split('\n')
    .filter(ligne => {
      const nue = ligne.trim()
      return !nue.startsWith('//') && !nue.startsWith('*') && !nue.startsWith('/*')
    })
    .join('\n')

/** Feuille de style privée de ses commentaires : ceux de styles.css citent des propriétés qu'ils expliquent. */
const cssSansCommentaires = (chemin: string): string => lire(chemin).replace(/\/\*[\s\S]*?\*\//g, '')

/** Blocs d'une feuille, en [sélecteur, corps]. Suffisant ici : les règles visées sont au premier niveau. */
const blocsCss = (css: string): [string, string][] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m): [string, string] => [m[1].trim(), m[2]])

/**
 * Module désigné par un import, en chemin relatif à la racine, ou null s'il sort du dépôt (paquet npm).
 * « @/x » part de la racine ; « ./x » et « ../x » du dossier du fichier qui importe.
 */
const moduleVise = (depuis: string, cible: string): string | null => {
  if (!cible.startsWith('@/') && !cible.startsWith('.')) return null
  const brut = cible.startsWith('@/') ? cible.slice(2) : `${dirname(depuis).replace(/\\/g, '/')}/${cible}`
  const morceaux: string[] = []
  for (const morceau of brut.split('/')) {
    if (morceau === '.' || morceau === '') continue
    if (morceau === '..') morceaux.pop()
    else morceaux.push(morceau)
  }
  const chemin = morceaux.join('/')
  for (const suffixe of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
    if (existsSync(join(racine, chemin + suffixe))) return chemin + suffixe
  }
  return /\.(ts|tsx)$/.test(chemin) && existsSync(join(racine, chemin)) ? chemin : null
}

/** Fichiers TypeScript d'un dossier, en chemins relatifs à la racine. */
function fichiersDuSite(dossier: string): string[] {
  const entrees = readdirSync(join(racine, dossier), { recursive: true, encoding: 'utf8' })
  return entrees
    .filter(nom => nom.endsWith('.ts') || nom.endsWith('.tsx'))
    .map(nom => join(dossier, nom).replace(/\\/g, '/'))
}

/**
 * API arrivées après iOS 15.0 : Safari 15.4 (Array et String .at, Object.hasOwn, structuredClone, findLast,
 * crypto.randomUUID), 16 (toSorted, toReversed, toSpliced), 16.4 (regex à rebours « (?<= » et « (?<! »), 17.4
 * (Object.groupBy, Map.groupBy). Le tsc de l'appli ne suffit pas : les types du DOM déclarent structuredClone et
 * randomUUID, et une regex à rebours est valable en ES2020.
 */
const API_APRES_IOS_15 =
  /\.at\(|Object\.hasOwn\(|structuredClone\(|\.findLast(?:Index)?\(|randomUUID\(|\.to(?:Sorted|Reversed|Spliced)\(|(?:Object|Map)\.groupBy\(|\(\?<[=!]/

/** Le site ne doit pas tirer le sous-projet mobile : ni par l'alias « @/apps », ni par un chemin relatif. */
const IMPORTE_APPS = /(?:from|import|require)\s*\(?\s*['"](?:@\/apps\/|(?:\.\.\/)+apps\/)/

describe('apps/equipe reste hors du site, donc hors du Worker', () => {
  it('aucun fichier de app, lib, components ou hooks n’importe apps/', () => {
    const fautifs: string[] = []
    for (const dossier of ['app', 'lib', 'components', 'hooks']) {
      for (const fichier of fichiersDuSite(dossier)) {
        if (IMPORTE_APPS.test(lire(fichier))) fautifs.push(fichier)
      }
    }
    expect(fautifs).toEqual([])
  })

  it('middleware.ts n’importe pas apps/', () => {
    expect(IMPORTE_APPS.test(lire('middleware.ts'))).toBe(false)
  })

  it('le bundle de l’appli n’est pas servi par le site : rien sous public/', () => {
    const sousPublic = readdirSync(join(racine, 'public'), { encoding: 'utf8' })
    // public/** est recopié dans les assets du site, téléchargeables par n'importe qui.
    expect(sousPublic).not.toContain('equipe')
  })

  it('tsconfig.json de la racine exclut apps, et ESLint l’ignore', () => {
    expect(JSON.parse(lire('tsconfig.json')).exclude).toContain('apps')
    expect(lire('eslint.config.mjs')).toContain('"apps/**"')
  })

  it('les sorties de build de apps/* sont ignorées par git', () => {
    expect(lire('.gitignore')).toContain('apps/*/dist/')
  })
})

describe('apps/equipe/capacitor.config.ts — une vraie application, pas une fenêtre sur le site', () => {
  it('ne déclare aucun server.url : les écrans sont dans le binaire', () => {
    expect(configEquipe.server?.url).toBeUndefined()
  })

  it('sert son propre bundle (webDir dist)', () => {
    expect(configEquipe.webDir).toBe('dist')
  })

  it('active CapacitorHttp, sans quoi aucun appel à l’API ne passerait', () => {
    expect(configEquipe.plugins?.CapacitorHttp).toEqual({ enabled: true })
  })

  it('porte un identifiant et un nom distincts de l’appli Vitfix Pro', () => {
    expect(configEquipe.appId).toBe('io.vitfix.equipe')
    expect(configEquipe.appId).not.toBe(configPro.appId)
    expect(configEquipe.appName).not.toBe(configPro.appName)
  })

  it('ne restreint pas la navigation aux domaines de l’app : elle ne navigue vers aucun site', () => {
    expect(configEquipe.ios?.limitsNavigationsToAppBoundDomains).toBeUndefined()
  })

  it('laisse l’appli Vitfix Pro inchangée : elle affiche toujours le site', () => {
    expect(configPro.server?.url).toBe('https://vitfix.io')
    expect(configPro.server?.appStartPath).toBe('/pro/mobile/')
  })
})

describe('apps/equipe — l’écran de connexion ne déclenche aucun grief d’Apple', () => {
  const connexion = lireCode('apps/equipe/src/ecrans/Connexion.tsx')

  it('n’offre aucun fournisseur de connexion tiers (règle 4.8)', () => {
    expect(connexion).not.toContain('signInWithOAuth')
    expect(connexion).not.toContain('provider')
    expect(connexion.toLowerCase()).not.toContain('google')
  })

  it('n’offre aucune inscription (règle 5.1.1(v) : sinon suppression du compte obligatoire dans l’appli)', () => {
    expect(connexion).not.toContain('/auth/register')
    expect(connexion).not.toContain('/pro/register')
    expect(connexion).not.toContain('signUp')
  })

  const liens = lireCode('apps/equipe/src/liens.ts')

  it('mène à la politique de confidentialité depuis l’appli (règle 5.1.1(i)), dans la langue du téléphone', () => {
    expect(connexion).toContain('lienConfidentialite(langue)')
    expect(liens).toContain("'/pt/privacidade/'")
    expect(liens).toContain("'/fr/confidentialite/'")
  })

  it('la confidentialité reste atteignable une fois connecté (pied de l’écran de pointage)', () => {
    // « within the app in an easily accessible manner » : l'examinateur, connecté, doit encore la trouver.
    expect(lireCode('apps/equipe/src/ecrans/Pointage.tsx')).toContain('lienConfidentialite(langue)')
  })

  it('« mot de passe oublié » mène à une page qui existe (reset-password, 200 le 26/11/2026)', () => {
    // L'ancienne adresse /auth/forgot-password répond 404 en production : un lien cassé sur l'écran de connexion
    // est un motif de rejet (règle 2.1).
    expect(liens).toContain('/auth/reset-password/')
    expect(liens).not.toContain('forgot-password')
    expect(connexion).toContain('lienMotDePasseOublie(langue)')
  })

  it('se connecte par mot de passe, sur Supabase directement', () => {
    expect(connexion).toContain('signInWithPassword')
  })
})

describe('apps/equipe — le GPS sert le pointage sans jamais le bloquer (règle 5.1.2(i))', () => {
  const position = lireCode('apps/equipe/src/position.ts')
  const pointage = lireCode('apps/equipe/src/ecrans/Pointage.tsx')

  it('suit la position pour situer les chantiers', () => {
    expect(position).toContain('watchPosition')
    expect(position).toContain('haversineDistance')
  })

  it('pointe en mode manuel : le serveur n’a besoin d’aucune coordonnée', () => {
    expect(pointage).toContain("mode: 'manuel'")
    expect(pointage).not.toContain("mode: 'geo_auto'")
  })

  it('dit quoi faire quand la position est refusée, au lieu d’empêcher le pointage', () => {
    expect(pointage).toContain('positionRefusee')
    expect(lire('apps/equipe/src/textes.ts')).toContain('positionRefusee')
  })

  it('le bouton de pointage ne dépend pas de l’état de la position', () => {
    // Le bouton n'est désactivé que pendant un envoi ou la déconnexion : aucune condition sur `position`.
    expect(pointage).toMatch(/const occupe = envoi \|\| deconnexion\r?\n/)
    expect(pointage).toContain('disabled={occupe}')
    expect(pointage).not.toContain("disabled={position.etat !== 'connue'}")
  })
})

describe('apps/equipe — défauts relevés avant la première soumission (26/11/2026)', () => {
  const pointage = lireCode('apps/equipe/src/ecrans/Pointage.tsx')

  // Sans réseau : app-equipe-reseau.test.tsx.
  it('« Sair » déconnecte ce téléphone seulement (scope local)', () => {
    expect(pointage).toContain("signOut({ scope: 'local' })")
    expect(pointage).not.toContain('signOut()')
  })

  it('aucun message du serveur affiché brut : tout passe par echecApi', () => {
    expect(pointage).toContain('echecApi(')
    expect(pointage).not.toContain('cause.message')
  })

  it('relit les données au retour au premier plan et au retour du réseau', () => {
    expect(pointage).toContain("'visibilitychange'")
    expect(pointage).toContain("'online'")
  })

  it('barre d’état qui suit l’apparence du téléphone (DARK rendait l’heure illisible sur fond clair)', () => {
    expect((configEquipe.plugins?.StatusBar as { style?: string } | undefined)?.style).toBe('DEFAULT')
  })

  it('aucun module natif déclaré sans usage (moins de surface pour la revue)', () => {
    const dependances = Object.keys(JSON.parse(lire('apps/equipe/package.json')).dependencies)
    expect(dependances).not.toContain('@capacitor/haptics')
    expect(dependances).not.toContain('@capacitor/local-notifications')
    expect(configEquipe.plugins?.LocalNotifications).toBeUndefined()
  })

  it('le build échoue sans l’adresse ou la clé publique de Supabase (sinon écran blanc au lancement)', async () => {
    // La configuration est réellement appelée : une garde neutralisée (« if (false && …) ») ne passerait pas.
    const { default: configurer } = await import('@/apps/equipe/vite.config')
    const appeler = (command: 'build' | 'serve') =>
      (configurer as (env: { command: 'build' | 'serve'; mode: string }) => unknown)({ command, mode: 'production' })
    try {
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '')
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'cle')
      expect(() => appeler('build')).toThrow(/obligatoires/)
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://exemple.supabase.co')
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '')
      expect(() => appeler('build')).toThrow(/obligatoires/)
      // Le serveur de développement, lui, démarre sans (l'écran le dira au lancement).
      expect(() => appeler('serve')).not.toThrow()
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'cle')
      const config = appeler('build') as { define: Record<string, string> }
      expect(config.define.__SUPABASE_URL__).toBe(JSON.stringify('https://exemple.supabase.co'))
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('rien de ce qui entre dans le binaire n’emploie une API absente d’iOS 15.0', () => {
    // IPHONEOS_DEPLOYMENT_TARGET vaut 15.0 et Array.prototype.at n'arrive qu'avec Safari 15.4. Le périmètre est
    // le GRAPHE : les écrans de l'appli ET les modules du site qu'ils importent par VALEUR (un `import type`
    // disparaît au build, lui). Vérifié le 06/12/2026 en posant un `.at(` dans
    // components/dashboard/btp/pointage/positionSurPlace.ts, que textes.ts tire et que le binaire embarque :
    // tant que le cas ne regardait que apps/equipe/src il restait vert, et il échoue dès qu’il suit le graphe.
    const vus = new Set<string>()
    const aVoir = fichiersDuSite('apps/equipe/src')
    expect(aVoir.length).toBeGreaterThan(5)
    const fautifs: string[] = []
    while (aVoir.length > 0) {
      const fichier = aVoir.pop() as string
      if (vus.has(fichier)) continue
      vus.add(fichier)
      const code = lireCode(fichier)
      if (API_APRES_IOS_15.test(code)) fautifs.push(fichier)
      // Découpé sur le mot-clé : chaque morceau s'arrête à l'import suivant, donc un import écrit sur
      // plusieurs lignes (textes.ts le fait) est lu comme les autres. « import type » est sauté : il ne
      // laisse rien dans le binaire. « import('x') » est pris, lui : un module chargé à la demande y entre.
      for (const morceau of code.split(/\bimport\b/).slice(1)) {
        if (/^\s+type\b/.test(morceau)) continue
        const trouve = /^\s*\(\s*'([^']+)'/.exec(morceau) ?? /^[\s\S]*?from\s*'([^']+)'/.exec(morceau)
        const vise = trouve ? moduleVise(fichier, trouve[1]) : null
        if (vise !== null) aVoir.push(vise)
      }
    }
    expect(fautifs).toEqual([])
    // Le graphe sort bien du sous-projet, sinon ce cas ne prouverait rien de plus que le précédent.
    expect([...vus]).toContain('components/dashboard/btp/pointage/textes.ts')
    expect([...vus]).toContain('components/dashboard/btp/pointage/positionSurPlace.ts')
    expect([...vus]).toContain('lib/geo.ts')
    // Fiche Obra (version 1.1) : le module partagé avec le site, tiré par valeur.
    expect([...vus]).toContain('lib/btp/documents-obra.ts')
  })

  it('le motif des API récentes reconnaît chacune d’elles, et pas leurs voisines anciennes', () => {
    for (const recent of ['l.at(-1)', 'Object.hasOwn(o, k)', 'structuredClone(o)', 'l.findLast(f)', 'l.findLastIndex(f)', 'crypto.randomUUID()', 'l.toSorted()', 'l.toReversed()', 'l.toSpliced(0, 1)', 'Object.groupBy(l, f)', 'Map.groupBy(l, f)', '/(?<=a)b/', '/(?<!a)b/']) {
      expect(API_APRES_IOS_15.test(recent), recent).toBe(true)
    }
    for (const ancien of ['o.hasOwnProperty(k)', 'l.find(f)', 's.replaceAll(a, b)', 'l.sort()', '/(?<nom>a)/', 'l.attach(x)']) {
      expect(API_APRES_IOS_15.test(ancien), ancien).toBe(false)
    }
  })

  it('les boutons et les liens héritent de la police du design', () => {
    // La police EST le sujet de ce design, et les feuilles des navigateurs posent `font` sur les contrôles de
    // formulaire : sans `font-family: inherit` visant `button`, tout ce qui est bouton retombe sur la police du
    // système (mesuré le 06/12/2026 : Arial). Le site y échappe par le preflight de Tailwind, pas ce sous-projet.
    const blocs = blocsCss(cssSansCommentaires('apps/equipe/src/styles.css'))
    const herite = blocs.filter(
      ([selecteur, corps]) =>
        /(^|,)\s*button\s*(,|$)/.test(selecteur) && /font-family:\s*inherit/.test(corps),
    )
    expect(herite.length).toBeGreaterThan(0)
  })

  it('un mot plus large que la carte passe à la ligne, sans valeur arrivée après iOS 15.0', () => {
    // Sans titre saisi, un document porte le nom de son fichier : « FichaTecnicaCimentoColaWeberFlex » sortait de sa
    // carte sur un iPhone de 393 points de large ou moins (mesuré le 22/12/2026). La propriété s'hérite ; `anywhere`
    // n'existe que depuis Safari 15.4.
    const styles = cssSansCommentaires('apps/equipe/src/styles.css')
    const page = blocsCss(styles).filter(([selecteur]) => /(^|,)\s*body\s*(,|$)/.test(selecteur))
    expect(page.some(([, corps]) => /overflow-wrap:\s*break-word/.test(corps))).toBe(true)
    expect(styles).not.toMatch(/overflow-wrap:\s*anywhere/)
  })

  it('les licences des polices partent dans le binaire', () => {
    // L'OFL 1.1 veut que la licence accompagne la police partout où elle est redistribuée. Vite ne recopie que
    // public/ dans dist/ : laissées à côté des .woff2 dans src/, elles resteraient sur GitHub seulement.
    for (const nom of ['archivo-OFL.txt', 'plus-jakarta-sans-OFL.txt']) {
      expect(existsSync(join(racine, `apps/equipe/public/LICENCES/${nom}`)), nom).toBe(true)
    }
  })

  it('texte sombre sur le jaune, même en mode sombre', () => {
    const styles = lire('apps/equipe/src/styles.css')
    // Valeur de la maquette depuis le 06/12/2026 (#0D0D0D) ; ce qui compte reste qu'elle soit SOMBRE et
    // qu'elle ne suive pas --encre, qui s'éclaircit en mode sombre.
    expect(styles).toContain('--encre-sur-jaune: #0d0d0d')
    expect(styles).not.toMatch(/\.bouton-principal \{[^}]*color: var\(--encre\);/)
    expect(styles).not.toMatch(/\.onglet-actif \{[^}]*color: var\(--encre\);/)
  })
})

describe('apps/equipe — fiche Obra (version 1.1, 18/12/2026)', () => {
  const obra = lireCode('apps/equipe/src/ecrans/Obra.tsx')

  it('aucun message du serveur affiché brut, et « Entrar de novo » ne ferme que ce téléphone', () => {
    expect(obra).toContain('echecApi(')
    expect(obra).not.toContain('cause.message')
    // La déconnexion vient de Pointage.tsx (scope local) : la fiche ne déconnecte jamais d’elle-même.
    expect(obra).not.toContain('signOut(')
  })

  it('relit la fiche au retour au premier plan et au retour du réseau', () => {
    expect(obra).toContain("'visibilitychange'")
    expect(obra).toContain("'online'")
  })

  it('la feuille Safari n’ouvre que les documents du stockage ; la carte part vers Plans par un lien', () => {
    expect(obra.match(/Browser\.open\(/g)).toHaveLength(1)
    expect(obra).toContain('new URL(__SUPABASE_URL__).origin')
    expect(obra).toMatch(/<a\b[^>]*target="_blank"/)
  })
})
