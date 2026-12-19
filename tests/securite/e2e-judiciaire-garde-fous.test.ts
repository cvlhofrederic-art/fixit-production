// @vitest-environment node
/**
 * Garde-fous des parcours E2E du module administrateur judiciaire (premier lot : Trésorerie, Appels de fonds, Sinistres ;
 * voie A, décision du 16/12/2026 ; second lot : Comptes bancaires, Rapprochement, Ordonnances & missions).
 *
 * Ce dépôt est PUBLIC et le rapport Playwright est publié en artefact. Le job e2e-judiciaire de tests.yml construit donc
 * un build de production À PART, sans aucun secret : NEXT_PUBLIC_SUPABASE_URL vise un faux serveur d'authentification
 * (e2e-judiciaire/faux-serveur-auth.mjs) qui n'écoute que sur 127.0.0.1 et ne reconnaît que deux jetons fictifs. Aucune
 * porte dérobée, aucun changement du code de production. Ce test vérifie :
 * - le job : aucun « secrets. », variables Supabase factices, permissions au niveau du job, persist-credentials: false,
 *   actions épinglées par SHA, Chromium seul ;
 * - le faux serveur : 127.0.0.1 seulement, réponses attendues, requête imprévue notée (le relevé fait échouer la spec),
 *   chemin nettoyé avant d'être noté ;
 * - la session fictive : le cookie ne porte aucun rôle, et le vrai middleware (vrai client Supabase) tient le rôle du
 *   faux serveur, jamais d'un rôle écrit dans le cookie (cas que acces.spec.ts rejoue sur le build de production) ;
 * - les configurations : la config E2E générale n'inclut pas ces specs, celle du module ne lance jamais `npm run dev`
 *   et ne lance `npm run start` qu'après avoir vérifié que le build vise le faux serveur (verifier-build.mjs) ;
 * - le déploiement ne reprend aucun artefact des tests (le build factice n'est jamais déployé) ;
 * - le texte des specs et fixtures : données fictives seulement (e-mails @exemple.test, IBAN d'exemple déjà publiés dans
 *   le dépôt), ni adresse de production, ni variable d'environnement, ni code de l'application importé, ni donnée semée
 *   par script ; copropriété créée et vérifiée dans le sélecteur avant chaque écran en données réelles ; aucune assertion
 *   sur « Restaurer la démonstration » (bouton appelé à disparaître en données réelles) ;
 * - second lot : mandat des Ordonnances créé à l'écran par Fixy depuis l'ordonnance fictive, jamais depuis son
 *   « Exemple » ; alerte des missions expirées vue présente avant qu'on se fie à son absence ; mode « reel » posé sous la
 *   clé que lit l'application (CLE_STOCKAGE_MODE) ; solde d'un compte lu en tête de sa cellule « Solde », jamais dans le
 *   texte de sa ligne, et titre du solde d'ouverture proposé lu par la regex confrontée à l'écran.
 */
import { createServerClient } from '@supabase/ssr'
import { spawnSync } from 'child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import type { Server } from 'http'
import type { AddressInfo } from 'net'
import { NextRequest } from 'next/server'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { enTeteCookieSession, JETON_INCONNU, jetonFictif, NOM_COOKIE_SESSION, valeurCookieSession } from '../../e2e-judiciaire/session-fictive'

const RACINE = process.cwd()
const DOSSIER_E2E = join(RACINE, 'e2e-judiciaire')
const lire = (chemin: string): string =>
  existsSync(join(RACINE, chemin)) ? readFileSync(join(RACINE, chemin), 'utf8').replace(/\r\n/g, '\n') : ''
const fichiersE2e = existsSync(DOSSIER_E2E) ? readdirSync(DOSSIER_E2E).filter((fichier) => /\.(ts|mjs)$/.test(fichier)) : []
const specs = fichiersE2e.filter((fichier) => fichier.endsWith('.spec.ts'))
const texteE2e = (fichier: string) => lire(`e2e-judiciaire/${fichier}`)

/** IBAN d'exemple déjà publiés dans le dépôt (aucun compte réel). */
const IBAN_AUTORISES = new Set([
  // Compte fictif de la démonstration (lib/administrateur-judiciaire/db/seed-demo.ts).
  'FR7630006000011234567890189',
  // Compte des relevés de test (tests/administrateur-judiciaire/fixtures/releves/).
  'FR7612345000100001234567849',
  // tests/administrateur-judiciaire/appels-de-fonds-ecran-reel.test.tsx.
  'FR1420041010050500013M02606',
  'FR7630004000031234567890143',
])

/** Bloc d'un job de workflow : de sa ligne « <nom>: » (deux espaces) jusqu'au job suivant. */
function blocJob(workflow: string, nom: string): string {
  const lignes = workflow.split('\n')
  const debut = lignes.indexOf(`  ${nom}:`)
  if (debut < 0) return ''
  let fin = debut + 1
  while (fin < lignes.length && !/^ {2}[\w-]+:\s*$/.test(lignes[fin]) && !/^\S/.test(lignes[fin])) fin++
  return lignes.slice(debut, fin).join('\n')
}

/** Lignes du workflow hors du bloc « jobs: » (clés de premier niveau : on, permissions, env, defaults…). */
function horsDesJobs(workflow: string): string {
  let dansJobs = false
  return workflow
    .split('\n')
    .filter((ligne) => {
      if (/^[\w-]+:/.test(ligne)) dansJobs = ligne.startsWith('jobs:')
      return !dansJobs
    })
    .join('\n')
}

describe('job e2e-judiciaire de tests.yml', () => {
  const workflow = lire('.github/workflows/tests.yml')
  const job = blocJob(workflow, 'e2e-judiciaire')

  it('existe, sur ubuntu-24.04 (Playwright 1.59 n’installe pas ses navigateurs sur Ubuntu 26.04)', () => {
    expect(job).not.toBe('')
    expect(job).toContain('runs-on: ubuntu-24.04')
    expect(job).toMatch(/timeout-minutes: \d+/)
  })

  it('aucun secret n’entre dans le job', () => {
    expect(job).not.toMatch(/secrets\./)
    expect(job).not.toMatch(/\$\{\{\s*secrets/)
  })

  it('ni par le niveau du workflow : aucun env: hérité par chaque job, aucun secret hors des jobs', () => {
    expect(workflow).not.toMatch(/^env:/m)
    expect(horsDesJobs(workflow)).not.toMatch(/secrets\./)
  })

  it('installation sans scripts des paquets (SonarCloud githubactions:S6505)', () => {
    expect(job).toMatch(/run: npm ci --ignore-scripts\n/)
    expect(job).not.toMatch(/run: npm ci\n/)
  })

  it('permissions au niveau du job : lecture du code seulement', () => {
    expect(job).toMatch(/\n {4}permissions:\n {6}contents: read\n/)
    expect(job).not.toMatch(/: write/)
  })

  it('checkout sans identifiants gardés, actions épinglées par SHA (comme les autres jobs du fichier)', () => {
    expect(job).toContain('persist-credentials: false')
    const actions = [...job.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1])
    expect(actions.length).toBeGreaterThanOrEqual(3)
    for (const action of actions) expect(action, action).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/)
  })

  it('variables Supabase factices : faux serveur sur 127.0.0.1:54399, clés fictives sans « placeholder » (lib/env.ts)', () => {
    const valeurs = (cle: string) => [...job.matchAll(new RegExp(`${cle}:\\s*(\\S+)`, 'g'))].map((m) => m[1])
    expect(valeurs('NEXT_PUBLIC_SUPABASE_URL')).toEqual(['http://127.0.0.1:54399'])
    for (const cle of ['NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) {
      const lues = valeurs(cle)
      expect(lues, cle).toHaveLength(1)
      expect(lues[0], cle).toMatch(/^[a-z0-9-]*fictive[a-z0-9-]*$/)
      expect(lues[0], cle).not.toContain('placeholder')
      // Moins de 10 caractères : la règle generic-api-key de Gitleaks (scan du dépôt, security.yml) ne lit pas une valeur plus courte.
      expect(lues[0].length, cle).toBeLessThan(10)
    }
    expect(job).not.toMatch(/supabase\.co/i)
  })

  it('Chromium seul, build de production à part, config du module, rapport à part', () => {
    expect(job).toContain('playwright install --with-deps chromium')
    expect(job).not.toMatch(/firefox|webkit/)
    expect(job).toContain('bash scripts/ci-build-avec-reprise.sh')
    expect(job).toContain('playwright test -c playwright.judiciaire.config.ts')
    expect(job).toContain('path: playwright-report-judiciaire/')
    expect(job).not.toContain('continue-on-error')
  })
})

describe('faux serveur d’authentification (e2e-judiciaire/faux-serveur-auth.mjs)', () => {
  const source = texteE2e('faux-serveur-auth.mjs')

  it('n’écoute que sur 127.0.0.1, sur le port du job', () => {
    expect(source).toContain("HOTE_FAUX_SERVEUR = '127.0.0.1'")
    expect(source).toContain('PORT_FAUX_SERVEUR = 54399')
    expect(source).toMatch(/\.listen\(PORT_FAUX_SERVEUR, HOTE_FAUX_SERVEUR/)
    expect(source).not.toMatch(/0\.0\.0\.0|'::'|localhost/)
  })

  it('n’écrit jamais l’adresse reçue dans un journal (CodeQL, Semgrep)', () => {
    expect(source).not.toMatch(/console\.\w+\([^)]*\breq\w*\.(url|headers)/)
  })

  describe('réponses', () => {
    let serveur: Server
    let base = ''
    const get = (chemin: string, jeton?: string) =>
      fetch(`${base}${chemin}`, { headers: jeton ? { Authorization: `Bearer ${jeton}` } : {} })
    const journal = async () => ((await (await get('/__journal')).json()) as { imprevues: string[] }).imprevues

    beforeAll(async () => {
      const { creerFauxServeurAuth } = await import('../../e2e-judiciaire/faux-serveur-auth.mjs')
      serveur = creerFauxServeurAuth()
      await new Promise<void>((resoudre) => serveur.listen(0, '127.0.0.1', resoudre))
      base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`
    })

    afterAll(async () => {
      if (serveur) await new Promise((resoudre) => serveur.close(resoudre))
    })

    it('route de santé : 200 (Playwright attend le serveur par cette adresse)', async () => {
      expect((await get('/sante')).status).toBe(200)
      expect(await journal()).toEqual([])
    })

    it('jeton fictif syndic ou artisan : utilisateur fictif du rôle, e-mail @exemple.test', async () => {
      for (const role of ['syndic', 'artisan']) {
        const reponse = await get('/auth/v1/user', `jeton-fictif-e2e-${role}`)
        expect(reponse.status).toBe(200)
        const utilisateur = (await reponse.json()) as { email: string; app_metadata: { role: string } }
        expect(utilisateur.app_metadata.role).toBe(role)
        expect(utilisateur.email).toMatch(/@exemple\.test$/)
      }
      expect(await journal()).toEqual([])
    })

    it('jeton absent ou inconnu : 401, noté ; toute autre route : 404, notée sans sa requête ; relevé vidé à la lecture', async () => {
      expect((await get('/auth/v1/user')).status).toBe(401)
      expect((await get('/auth/v1/user', 'autre-jeton')).status).toBe(401)
      expect((await get('/rest/v1/profils?select=*')).status).toBe(404)
      expect(await journal()).toEqual(['GET /auth/v1/user (jeton absent ou inconnu)', 'GET /auth/v1/user (jeton absent ou inconnu)', 'GET /rest/v1/profils'])
      expect(await journal()).toEqual([])
    })

    it('chemin noté nettoyé : aucun caractère hors de [A-Za-z0-9/_.-]', async () => {
      await get('/auth/v1/%3Cscript%3E')
      const [note] = await journal()
      expect(note).toMatch(/^GET \/auth\/v1\/[A-Za-z0-9/_.?-]+$/)
      expect(note).not.toMatch(/[<>%]/)
    })
  })
})

describe('session fictive (e2e-judiciaire/session-fictive.ts) : le rôle vient du faux serveur, jamais du cookie', () => {
  let serveur: Server
  let base = ''
  const releve = async () => ((await (await fetch(`${base}/__journal`)).json()) as { imprevues: string[] }).imprevues
  /** Client Supabase côté serveur (patron du middleware) qui ne lit que ce cookie. */
  const clientDuCookie = (valeur: string) =>
    createServerClient(base, 'fictive-a', {
      cookies: { getAll: () => [{ name: NOM_COOKIE_SESSION, value: valeur }], setAll: () => undefined },
    })

  beforeAll(async () => {
    const { creerFauxServeurAuth } = await import('../../e2e-judiciaire/faux-serveur-auth.mjs')
    serveur = creerFauxServeurAuth()
    await new Promise<void>((resoudre) => serveur.listen(0, '127.0.0.1', resoudre))
    base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    if (serveur) await new Promise((resoudre) => serveur.close(resoudre))
  })

  it('cookie d’une session fictive : aucun rôle lisible sans le faux serveur (getSession), celui du faux serveur par getUser', async () => {
    for (const role of ['syndic', 'artisan'] as const) {
      const client = clientDuCookie(valeurCookieSession(jetonFictif(role)))
      const { data: lu } = await client.auth.getSession()
      expect(lu.session?.access_token, role).toBe(`jeton-fictif-e2e-${role}`)
      expect(lu.session?.user.app_metadata, role).toEqual({})
      const { data: verifie } = await client.auth.getUser()
      expect(verifie.user?.app_metadata.role, role).toBe(role)
    }
    expect(await releve()).toEqual([])
  })

  it('rôle écrit dans le cookie (cookie trafiqué) : lu par getSession seulement, jamais par getUser', async () => {
    const client = clientDuCookie(valeurCookieSession(jetonFictif('artisan'), 'syndic'))
    expect((await client.auth.getSession()).data.session?.user.app_metadata).toEqual({ role: 'syndic' })
    expect((await client.auth.getUser()).data.user?.app_metadata.role).toBe('artisan')
    expect(await releve()).toEqual([])
  })

  describe('vrai middleware sur le faux serveur (ce que acces.spec.ts vérifie sur le build de production)', () => {
    beforeAll(() => {
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', base)
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'fictive-a')
    })

    afterAll(() => {
      vi.unstubAllEnvs()
    })

    const visiter = async (cookie: string) => {
      const { middleware } = await import('@/middleware')
      const reponse = await middleware(new NextRequest('http://127.0.0.1:3100/fr/administrateur-judiciaire/', { headers: { cookie } }))
      const location = reponse.headers.get('location')
      return { statut: reponse.status, vers: location ? new URL(location).pathname.replace(/(.)\/$/, '$1') : null }
    }

    it('jeton syndic, cookie sans rôle : page servie (le rôle syndic ne peut venir que du faux serveur)', async () => {
      expect(await visiter(enTeteCookieSession(jetonFictif('syndic')))).toEqual({ statut: 200, vers: null })
      expect(await releve()).toEqual([])
    })

    it('jeton artisan, rôle syndic écrit dans le cookie : renvoyé vers /fr/auth/login', async () => {
      expect(await visiter(enTeteCookieSession(jetonFictif('artisan'), 'syndic'))).toEqual({ statut: 307, vers: '/fr/auth/login' })
      expect(await releve()).toEqual([])
    })

    it('jeton inconnu, rôle syndic écrit dans le cookie : /fr/syndic/login, et le relevé ne note que ce jeton, une fois', async () => {
      expect(await visiter(enTeteCookieSession(JETON_INCONNU, 'syndic'))).toEqual({ statut: 307, vers: '/fr/syndic/login' })
      expect(await releve()).toEqual(['GET /auth/v1/user (jeton absent ou inconnu)'])
    })
  })
})

describe('configurations Playwright', () => {
  const generale = lire('playwright.config.ts')
  const configModule = lire('playwright.judiciaire.config.ts')

  it('la config E2E générale (dossier e2e/, secrets de la CI) n’inclut pas ces specs', () => {
    expect(generale).toContain("testDir: './e2e'")
    expect(generale).not.toContain('e2e-judiciaire')
  })

  it('config du module : son dossier, faux serveur attendu par sa route de santé, build de production, jamais npm run dev', () => {
    expect(configModule).toContain("testDir: './e2e-judiciaire'")
    expect(configModule).toContain("url: 'http://127.0.0.1:54399/sante'")
    expect(configModule).toContain('node e2e-judiciaire/faux-serveur-auth.mjs')
    expect(configModule).toContain('npm run start -- --port')
    expect(configModule).not.toContain('npm run dev')
    expect(configModule.match(/reuseExistingServer: false/g)).toHaveLength(2)
    expect(configModule).not.toMatch(/reuseExistingServer: (true|!)/)
  })

  it('Chromium seul ; traces au premier nouvel essai, captures en cas d’échec, rapport dans son propre dossier ignoré par git', () => {
    expect(configModule).toContain("name: 'chromium'")
    expect(configModule).not.toMatch(/firefox|webkit/i)
    expect(configModule).toContain("trace: 'on-first-retry'")
    expect(configModule).toContain("screenshot: 'only-on-failure'")
    expect(configModule).toContain("outputFolder: 'playwright-report-judiciaire'")
    expect(lire('.gitignore').split('\n')).toContain('/playwright-report-judiciaire/')
  })

  it('un test qui ne passe qu’au nouvel essai fait échouer le job (les nouveaux essais ne servent qu’aux traces)', () => {
    expect(configModule).toContain('retries: process.env.CI ? 2 : 0')
    expect(configModule).toContain('failOnFlakyTests: !!process.env.CI')
  })

  it('script npm ; dossier listé en tests comme e2e dans sonar-project.properties (sans effet sur l’analyse automatique)', () => {
    const paquet = JSON.parse(lire('package.json')) as { scripts: Record<string, string> }
    expect(paquet.scripts['test:e2e:judiciaire']).toBe('playwright test -c playwright.judiciaire.config.ts')
    expect(lire('sonar-project.properties')).toMatch(/^sonar\.tests=.*\be2e-judiciaire\b/m)
  })
})

describe('contrôle du build avant le serveur (e2e-judiciaire/verifier-build.mjs)', () => {
  const SCRIPT = join(RACINE, 'e2e-judiciaire', 'verifier-build.mjs')
  let dossier = ''
  /** Écrit un fichier sous le dossier de travail temporaire (chemins créés au besoin). */
  const ecrire = (chemin: string, contenu: string) => {
    mkdirSync(dirname(join(dossier, chemin)), { recursive: true })
    writeFileSync(join(dossier, chemin), contenu)
  }
  const verifier = async (racine: string): Promise<boolean> => {
    const { buildPointeVersFauxServeur } = await import('../../e2e-judiciaire/verifier-build.mjs')
    return buildPointeVersFauxServeur(join(racine, '.next'))
  }

  beforeAll(() => {
    dossier = mkdtempSync(join(tmpdir(), 'e2e-judiciaire-build-'))
  })

  afterAll(() => {
    if (dossier) rmSync(dossier, { recursive: true, force: true })
  })

  it('aucun build : refusé', async () => {
    expect(await verifier(join(dossier, 'sans-build'))).toBe(false)
  })

  it('build ordinaire (autre adresse), même si .next/cache garde l’adresse d’un build précédent : refusé', async () => {
    ecrire('ordinaire/.next/server/chunks/a.js', 'const u="https://projet.exemple.test";')
    ecrire('ordinaire/.next/static/chunks/b.js', 'const u="https://projet.exemple.test";')
    ecrire('ordinaire/.next/cache/c.js', 'const u="http://127.0.0.1:54399";')
    expect(await verifier(join(dossier, 'ordinaire'))).toBe(false)
  })

  it('adresse du faux serveur inscrite dans .next/server ou .next/static : accepté', async () => {
    ecrire('serveur/.next/server/edge/chunks/m.js', 'const u="http://127.0.0.1:54399"||"https://autre.exemple.test";')
    ecrire('statique/.next/static/chunks/app/p.js', 'const u="http://127.0.0.1:54399";')
    expect(await verifier(join(dossier, 'serveur'))).toBe(true)
    expect(await verifier(join(dossier, 'statique'))).toBe(true)
  })

  it('lancé en commande : code 1 et consigne sans build du faux serveur, 0 sinon', () => {
    const refus = spawnSync(process.execPath, [SCRIPT], { cwd: join(dossier, 'ordinaire'), encoding: 'utf8' })
    expect(refus.status).toBe(1)
    expect(refus.stderr).toContain('NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399')
    expect(spawnSync(process.execPath, [SCRIPT], { cwd: join(dossier, 'serveur'), encoding: 'utf8' }).status).toBe(0)
  })

  it('la config ne lance `npm run start` qu’après ce contrôle', () => {
    expect(lire('playwright.judiciaire.config.ts')).toMatch(/command: `node e2e-judiciaire\/verifier-build\.mjs && npm run start -- --port /)
  })
})

describe('déploiement', () => {
  it('deploy-cloudflare.yml ne reprend aucun artefact des tests : le build factice n’est jamais déployé', () => {
    const deploiement = lire('.github/workflows/deploy-cloudflare.yml')
    expect(deploiement).not.toBe('')
    expect(deploiement).not.toMatch(/download-artifact|workflow_run|playwright-report/)
  })
})

describe('fixtures communes (e2e-judiciaire/fixtures.ts)', () => {
  const source = texteE2e('fixtures.ts')

  it('filet réseau : route « **/* » enregistrée AVANT celle des API ; requêtes tierces et API imprévues relevées vides', () => {
    const toutes = source.indexOf("page.route('**/*'")
    const api = source.indexOf("page.route('**/api/**'")
    expect(toutes).toBeGreaterThanOrEqual(0)
    // Playwright essaie les routes de la dernière enregistrée à la première : celle des API passe donc avant le filet.
    expect(api).toBeGreaterThan(toutes)
    expect(source).toContain('route.abort()')
    expect(source).toMatch(/tierces: \[\], apiImprevues: \[\], erreursPage: \[\], erreursConsole: \[\]/)
  })

  it('relevé du faux serveur lu après chaque test : une requête inattendue fait échouer la spec', () => {
    expect(source).toContain("'http://127.0.0.1:54399/__journal'")
    expect(source).toMatch(/toEqual\(\{ imprevues: \[\] \}\)/)
    expect(source).toMatch(/auto: true/)
  })

  it('date figée sans geler les minuteries, cookies refusés, session par cookie à jeton opaque', () => {
    const session = texteE2e('session-fictive.ts')
    expect(source).toContain('page.clock.setFixedTime(')
    expect(source).not.toContain('clock.install')
    expect(source).toMatch(/performance: false, personalization: false, advertising: false/)
    expect(source).toContain('valeurCookieSession(')
    expect(session).toContain("'sb-127-auth-token'")
    expect(session).toContain('jeton-fictif-e2e-')
    // Aucun jeton de forme JWT (gitleaks, TruffleHog) : le faux serveur ne vérifie qu'un jeton opaque.
    for (const texte of [source, session]) expect(texte).not.toMatch(/eyJ[A-Za-z0-9_-]{5,}/)
  })

  // Second lot : si l'application change la clé du mode (CLE_STOCKAGE_MODE), les parcours « mode: 'reel' » s'ouvriraient
  // en démonstration sans qu'aucun ne le dise avant leur exécution sur le build de production. Ce test le dit dès Vitest.
  it('mode « reel » posé sous la clé que lit l’application (CLE_STOCKAGE_MODE), et sous aucune autre', () => {
    expect(source).toContain(`window.localStorage.setItem('${CLE_STOCKAGE_MODE}', 'reel')`)
    const clesEcrites = fichiersE2e.flatMap((fichier) =>
      [...texteE2e(fichier).matchAll(/localStorage\.setItem\(\s*['"`](vitfix\.aj\.[^'"`]*)['"`]/g)].map((m) => m[1]),
    )
    expect(clesEcrites).toEqual([CLE_STOCKAGE_MODE])
  })
})

describe('texte des specs et fixtures (dépôt public, rapport publié)', () => {
  it('le premier lot est là : accès, coquille, Trésorerie, Appels de fonds, Sinistres', () => {
    for (const spec of ['acces.spec.ts', 'coquille.spec.ts', 'tresorerie.spec.ts', 'appels.spec.ts', 'sinistres.spec.ts'])
      expect(specs).toContain(spec)
  })

  it('le second lot est là : Comptes bancaires, Rapprochement, Ordonnances & missions', () => {
    for (const spec of ['comptes-bancaires.spec.ts', 'rapprochement.spec.ts', 'ordonnances.spec.ts']) expect(specs).toContain(spec)
  })

  // Second lot, « Banque et recouvrement ». Avec une regex, Playwright lit le texte brut, sans normaliser les espaces. Dans
  // le texte de la ligne d'un compte, l'IBAN touche le solde (« …849472,94 € ») et « dont ouverture … » le suit : un solde
  // sans signe n'y serait pas trouvé, ou serait trouvé dans « dont ouverture ». Soldes et titre de la proposition se lisent
  // par les regex que e2e-judiciaire-donnees.test.ts confronte au vrai écran.
  it('Banque et recouvrement : solde d’un compte lu en tête de sa cellule, titre de la proposition lu par la regex confrontée à l’écran', () => {
    const aides = texteE2e('aides-banque.ts')
    expect(aides).toMatch(/export async function verifierSoldeCompte\(/)
    expect(aides).toContain('regexSoldeCompte(montant)')
    expect(aides).toContain('regexTitreSoldeOuverturePropose(')
    expect(aides).not.toContain('Solde d’ouverture proposé')
    for (const fichier of ['aides-banque.ts', 'comptes-bancaires.spec.ts', 'rapprochement.spec.ts'])
      expect(texteE2e(fichier), fichier).not.toMatch(/toContainText\(regexMontant\(/)
    for (const spec of ['comptes-bancaires.spec.ts', 'rapprochement.spec.ts']) expect(texteE2e(spec), spec).toContain('verifierSoldeCompte(page, ')
  })

  describe.each(fichiersE2e)('%s', (fichier) => {
    const source = texteE2e(fichier)

    // Noms réels (prénoms, cabinet, copropriétés) : vérifiés à la relecture, jamais listés ici (dépôt public).
    it('ni adresse de production, ni variable d’environnement', () => {
      expect(source.toLowerCase()).not.toContain('vitfix.io')
      expect(source.toLowerCase()).not.toContain('supabase.co')
      expect(source).not.toMatch(/process\.env/)
      expect(source).not.toContain('SUPABASE_SERVICE_ROLE_KEY')
    })

    it('adresses e-mail fictives seulement (@exemple.test)', () => {
      for (const adresse of source.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])
        expect(adresse.endsWith('@exemple.test'), adresse).toBe(true)
    })

    it('IBAN d’exemple déjà publiés dans le dépôt seulement', () => {
      for (const iban of source.match(/FR\d{2}(?: ?[0-9A-Z]){23}/g) ?? [])
        expect(IBAN_AUTORISES.has(iban.replace(/ /g, '')), iban).toBe(true)
    })

    it('ni code de l’application importé, ni client Supabase, ni donnée semée par script', () => {
      expect(source).not.toMatch(/from\s+['"]@\//)
      expect(source).not.toMatch(/@supabase\/|createClient|signInWithPassword/)
      expect(source).not.toMatch(/indexedDB|ajDb|Dexie/)
      expect(source).not.toMatch(/\btest\.only\b|\bdescribe\.only\b/)
    })

    it('aucune assertion sur « Restaurer la démonstration » (bouton appelé à disparaître en données réelles)', () => {
      expect(source).not.toContain('Restaurer la démonstration')
    })
  })

  const specsAvecCoproCreee = ['tresorerie.spec.ts', 'appels.spec.ts', 'sinistres.spec.ts', 'comptes-bancaires.spec.ts', 'rapprochement.spec.ts']
  describe.each(specsAvecCoproCreee)('%s, données réelles', (fichier) => {
    const source = texteE2e(fichier)

    it('copropriété créée à l’écran, puis vérifiée dans le sélecteur du haut avant l’écran', () => {
      expect(source).toContain("mode: 'reel'")
      const creation = source.indexOf('creerCopropriete(page')
      expect(creation).toBeGreaterThanOrEqual(0)
      expect(source.indexOf('verifierCoproChoisie(page', creation)).toBeGreaterThan(creation)
    })
  })

  // Second lot. L'assistant « Enregistrer une ordonnance » de l'écran est simulé : en données réelles, le mandat naît de
  // l'ordonnance fictive lue par Fixy (onglet Tableau), comme le ferait le gestionnaire.
  describe('ordonnances.spec.ts', () => {
    const source = texteE2e('ordonnances.spec.ts')
    const aides = texteE2e('aides-mandats.ts')
    const debutReel = source.indexOf("test.use({ mode: 'reel' })")

    it('un parcours en démonstration (avant les données réelles), puis les données réelles', () => {
      expect(debutReel).toBeGreaterThan(0)
      expect(source.slice(0, debutReel)).toMatch(/\btest\('/)
    })

    it('données réelles : mandat créé à l’écran depuis l’ordonnance fictive (« Créer le mandat avec cette source »), puis choisi et vérifié dans le sélecteur du haut', () => {
      expect(aides).toMatch(/export async function creerMandatDepuisOrdonnance\(/)
      expect(aides).toContain("'Créer le mandat avec cette source'")
      const creation = source.indexOf('creerMandatDepuisOrdonnance(page', debutReel)
      expect(creation).toBeGreaterThan(debutReel)
      expect(source.indexOf('choisirCopro(page', creation)).toBeGreaterThan(creation)
      expect(source.indexOf('verifierCoproChoisie(page', creation)).toBeGreaterThan(creation)
    })

    it('texte d’ordonnance tiré des données fictives, jamais du bouton « Exemple » de Fixy (noms d’allure réelle)', () => {
      expect(source).toContain("from './donnees-fictives'")
      for (const texte of [source, aides]) expect(texte).not.toMatch(/name: 'Exemple'/)
    })

    it('aucune assertion sur « Demander la prorogation » ni sur l’étiquette de la tuile des missions expirées (textes appelés à changer)', () => {
      for (const texte of [source, aides]) {
        expect(texte).not.toContain('Demander la prorogation')
        expect(texte).not.toContain('prorogation à demander')
      }
    })

    // Un sélecteur dont on n'affirme que l'absence passerait encore si le titre de l'alerte changeait de forme : il est
    // d'abord vu présent (une seule fois) sur le vrai titre, dans chaque parcours où la mission expirée est affichée.
    it('alerte « Mission(s) expirée(s) : » vue présente (toHaveCount(1)) partout où la mission expirée est affichée, avant qu’on se fie à son absence', () => {
      const PRESENTE = 'expect(alerteExpirees(page)).toHaveCount(1)'
      const ABSENTE = 'expect(alerteExpirees(page)).toHaveCount(0)'
      const parcours = source.split(/\n\s*test\('/).slice(1)
      const avecMissionExpiree = parcours.filter((texte) => texte.includes('alerteMissionExpiree(page'))
      // Démonstration (avant le choix de la copropriété proche) et données réelles (ORDONNANCE_EXPIREE).
      expect(avecMissionExpiree).toHaveLength(2)
      for (const texte of avecMissionExpiree) expect(texte).toContain(PRESENTE)
      expect(source).toContain(ABSENTE)
      for (const texte of parcours.filter((t) => t.includes(ABSENTE) && t.includes(PRESENTE)))
        expect(texte.indexOf(PRESENTE)).toBeLessThan(texte.indexOf(ABSENTE))
    })
  })

  it('la liste des copropriétaires saisie ne porte que des noms fictifs', () => {
    const lignes = texteE2e('appels.spec.ts')
      .split('\n')
      .filter((ligne) => /^\s*'?[^;']+;\d+;\d+\/\d+;/.test(ligne))
    expect(lignes.length).toBeGreaterThan(0)
    for (const ligne of lignes) expect(ligne.trim().replace(/^'/, '')).toMatch(/^Copropriétaire fictif \d+;/)
  })
})
