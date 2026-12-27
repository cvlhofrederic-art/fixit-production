// @vitest-environment node
// tests/worker/barre-finale-api.test.ts — barre finale ajoutée par le Worker aux routes /api appelées sans elle
// (worker/barre-finale-api.ts) : même règle qu'OpenNext, vérifiée avec ses propres fonctions (aucune redirection 308
// après la réécriture, jamais de boucle) ; appelants réels (crons GitHub, tâches planifiées, appli Equipa, routes de
// app/api) ; méthode, en-têtes et corps transmis ; branchement dans worker/index.ts.

import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
import { isFilePath, normalizePathEncoding } from '@opennextjs/aws/utils/normalize-path.js'
import { ANCIEN_PREFIXE_API_QR } from '@/lib/vitfixsignal/ancien-nom'
import { avecBarreFinaleApi, cheminApiAvecBarre } from '@/worker/barre-finale-api'
import type { ContexteExecution } from '@/worker/cache-pages-publiques'
import { TACHES_PLANIFIEES } from '@/worker/taches-planifiees'

const RACINE = join(__dirname, '..', '..')
const ctx: ContexteExecution = { waitUntil: () => undefined }
const JETON_UN_CLIC = `${'a1'.repeat(16)}.${'b2'.repeat(32)}`

/**
 * Redirection de barre finale d'OpenNext (handleTrailingSlashRedirect de @opennextjs/aws, site en trailingSlash) :
 * décidée sur le chemin qu'il route (normalizePathEncoding) avec sa définition d'un nom de fichier (isFilePath).
 * Rend le chemin de destination du 308, ou `null` sans redirection.
 */
function redirectionOpenNext(chemin: string): string | null {
  const route = normalizePathEncoding(chemin)
  if (!route.endsWith('/')) return isFilePath(route) ? null : `${route}/`
  if (route !== '/' && isFilePath(route.slice(0, -1))) return route.slice(0, -1)
  return null
}

/** Chemin que le Worker transmet à OpenNext. */
const transmis = (chemin: string) => cheminApiAvecBarre(chemin) ?? chemin

describe('cheminApiAvecBarre', () => {
  it.each([
    '/api/health',
    '/api/cron/referral',
    '/api/btp/pointage',
    '/api/btp/obras/0b7c4f1e-9d2a-4c55-8f3e-2a1b6c9d0e7f',
    `${ANCIEN_PREFIXE_API_QR}/tableau`,
    '/api/x/.env',
    '/api/x/a.b-c',
  ])('ajoute la barre finale à %s', (chemin) => {
    expect(cheminApiAvecBarre(chemin)).toBe(`${chemin}/`)
  })

  it.each([
    '/api/health/',
    `/api/vitfixsignal/desinscription/un-clic/${JETON_UN_CLIC}`,
    '/api/x/rapport.pdf',
    '/api/x/v1.2',
    '/api/x/caf%C3%A9',
    '/api/x/s%65cret',
    '/api',
    '/apix/health',
    '/API/health',
    '/fr/pro/dashboard',
    '/',
    '/_next/static/chunks/main.js',
  ])('laisse %s tel quel', (chemin) => {
    expect(cheminApiAvecBarre(chemin)).toBeNull()
  })
})

describe('même règle qu’OpenNext : aucune redirection de barre finale, jamais de boucle', () => {
  // Dernier segment sans « % », avec ou sans barre finale.
  const SANS_ENCODAGE = [
    '/api/health', '/api/health/', '/api/btp/pointage', '/api/x/.env', '/api/x/a.b-c', '/api/x/a.', '/api/x/a..b', '/api/x/~',
    '/api/x/rapport.pdf', '/api/x/v1.2', `/api/vitfixsignal/desinscription/un-clic/${JETON_UN_CLIC}`,
  ]
  // Dernier segment encodé, laissé à OpenNext ; nom de fichier suivi d'une barre, qu'OpenNext retire (308) comme
  // next start. Aucun appelant n'écrit ces formes.
  const AUTRES = ['/api/x/a%2Eb', '/api/x/s%65cret', '/api/x/caf%C3%A9', '/api/x/%ZZ', '/api/x/a%2Fb', '/api/x/rapport.pdf/']

  it.each(SANS_ENCODAGE)('%s : OpenNext ne redirige pas le chemin transmis', (chemin) => {
    expect(redirectionOpenNext(transmis(chemin))).toBeNull()
  })

  it.each([...SANS_ENCODAGE, ...AUTRES])('%s : au plus une redirection, puis le chemin est servi', (chemin) => {
    const servi = redirectionOpenNext(transmis(chemin)) ?? transmis(chemin)
    expect(redirectionOpenNext(transmis(servi))).toBeNull()
  })

  it('un dernier segment encodé qui n’est pas un nom de fichier : une seule redirection, vers la forme décodée', () => {
    expect(transmis('/api/x/s%65cret')).toBe('/api/x/s%65cret')
    expect(redirectionOpenNext('/api/x/s%65cret')).toBe('/api/x/secret/')
    expect(redirectionOpenNext(transmis('/api/x/secret/'))).toBeNull()
  })
})

describe('appelants réels de l’API : servis sans redirection', () => {
  const sansRedirection = (chemins: string[]) => chemins.filter((chemin) => redirectionOpenNext(transmis(chemin)) !== null)

  it('crons de GitHub Actions (curl sans -L)', () => {
    const crons = readFileSync(join(RACINE, '.github', 'workflows', 'crons.yml'), 'utf8')
    const chemins = [...crons.matchAll(/https:\/\/vitfix\.io(\/api\/[^\s"'\\]+)/g)].map((m) => m[1])
    expect(chemins).toEqual(expect.arrayContaining(['/api/health', '/api/cron/referral', '/api/email-agent/poll']))
    expect(sansRedirection(chemins)).toEqual([])
  })

  it('tâches planifiées du Worker', () => {
    const chemins = Object.values(TACHES_PLANIFIEES)
    expect(chemins.length).toBeGreaterThan(0)
    expect(sansRedirection(chemins)).toEqual([])
  })

  it('appli Equipa déjà installée (appels sans barre finale)', () => {
    const dossier = join(RACINE, 'apps', 'equipe', 'src')
    const chemins = readdirSync(dossier, { recursive: true, encoding: 'utf8' })
      .filter((fichier) => /\.tsx?$/.test(fichier))
      .flatMap((fichier) => [...readFileSync(join(dossier, fichier), 'utf8').matchAll(/appelApi(?:<[^>]*>)?\(\s*'(\/api\/[^'?]+)/g)])
      .map((m) => m[1])
    expect(chemins).toContain('/api/btp/pointage')
    expect(sansRedirection(chemins)).toEqual([])
  })

  it('chaque route de app/api, écrite sans barre finale', () => {
    const dossier = join(RACINE, 'app', 'api')
    const chemins = readdirSync(dossier, { recursive: true, encoding: 'utf8' })
      .map((fichier) => fichier.split(/[\\/]/))
      .filter((segments) => /^route\.[jt]sx?$/.test(segments[segments.length - 1]))
      .map((segments) => '/api/' + segments.slice(0, -1)
        .filter((segment) => !/^\(.*\)$/.test(segment))
        .map((segment) => (segment.startsWith('[') ? 'x1' : segment))
        .join('/'))
    expect(chemins.length).toBeGreaterThan(50)
    expect(sansRedirection(chemins)).toEqual([])
  })
})

describe('avecBarreFinaleApi', () => {
  it('transmet un GET avec la barre finale, la requête (?…) et les en-têtes', async () => {
    const reponse = new Response('ok')
    const fetch = vi.fn(async (_request: Request) => reponse)
    const r = new Request('https://vitfix.io/api/health?verbose=1', { headers: { authorization: 'Bearer abc' } })
    expect(await avecBarreFinaleApi({ fetch }).fetch(r, {}, ctx)).toBe(reponse)
    const recue = fetch.mock.calls[0][0]
    expect(recue.url).toBe('https://vitfix.io/api/health/?verbose=1')
    expect(recue.method).toBe('GET')
    expect(recue.headers.get('authorization')).toBe('Bearer abc')
  })

  it('transmet un POST (appli Equipa) avec sa méthode, ses en-têtes et son corps', async () => {
    const fetch = vi.fn(async (_request: Request) => new Response(null, { status: 204 }))
    const corps = JSON.stringify({ obraId: 'o1', tipo: 'entrada' })
    const r = new Request('https://vitfix.io/api/btp/pointage', {
      method: 'POST',
      headers: { authorization: 'Bearer abc', origin: 'capacitor://localhost', 'content-type': 'application/json' },
      body: corps,
    })
    expect((await avecBarreFinaleApi({ fetch }).fetch(r, {}, ctx)).status).toBe(204)
    const recue = fetch.mock.calls[0][0]
    expect(recue.url).toBe('https://vitfix.io/api/btp/pointage/')
    expect(recue.method).toBe('POST')
    expect(recue.headers.get('authorization')).toBe('Bearer abc')
    expect(recue.headers.get('origin')).toBe('capacitor://localhost')
    expect(await recue.text()).toBe(corps)
  })

  it.each(['/api/health/', '/fr/pro/dashboard/', `/api/vitfixsignal/desinscription/un-clic/${JETON_UN_CLIC}`])(
    '%s : la requête reçue est transmise telle quelle',
    async (chemin) => {
      const fetch = vi.fn(async (_request: Request) => new Response('ok'))
      const r = new Request(`https://vitfix.io${chemin}`, { method: 'POST', body: '{}' })
      const env = { VITFIX_BUILD_ID: 'b1d2c3' }
      await avecBarreFinaleApi({ fetch }).fetch(r, env, ctx)
      expect(fetch).toHaveBeenCalledWith(r, env, ctx)
      expect(fetch.mock.calls[0][0]).toBe(r)
    },
  )
})

describe('worker/index.ts', () => {
  // Le point d'entrée importe .open-next/worker.js, produit par le build : il ne se charge pas ici. Le build OpenNext
  // l'assemble ; ce test garde le branchement.
  it('place la barre finale juste avant OpenNext, sous le cache, pour les requêtes comme pour les tâches planifiées', () => {
    const source = readFileSync(join(RACINE, 'worker', 'index.ts'), 'utf8')
    expect(source).toMatch(/^const openNextAvecBarreApi = avecBarreFinaleApi\(openNext as /m)
    expect(source).toMatch(/^const gestionnaire = creerGestionnaireAvecCache\(openNextAvecBarreApi, /m)
    expect(source).toMatch(/^\s*scheduled: creerTachesPlanifiees\(gestionnaire\),\s*$/m)
  })
})
