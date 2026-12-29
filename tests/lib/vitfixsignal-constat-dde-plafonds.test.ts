// tests/lib/vitfixsignal-constat-dde-plafonds.test.ts
//
// Tour 2 du lot 1 (10/12/2026) : lib/vitfixsignal/constat-dde/plafonds.ts.
//   - stockage partagé des débits : en production, sans les deux variables Upstash, lib/rate-limit.ts compte dans la
//     mémoire de chaque isolat et les plafonds du constat ne tiennent plus ; le devis et l'invitation du syndic sont
//     alors refusés (503 indisponible, par leurs routes). Hors production, rien ne change ;
//   - plafond de volume atteint : un avertissement à Sentry, le nom du plafond seul (liste fermée), une fois par heure
//     et par isolat pour chaque nom.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

const Sentry = await import('@sentry/nextjs')
const { logger } = await import('@/lib/logger')
const {
  debitsPartagesAbsentsQr, reinitialiserPlafondsConstatQr, signalerPlafondConstatQr, stockageDebitsAbsentQr,
} = await import('@/lib/vitfixsignal/constat-dde/plafonds')

const ADRESSE = 'https://stockage.exemple.test'
const JETON = 'jeton-fictif'
const alertes = () => vi.mocked(Sentry.captureMessage).mock.calls

beforeEach(() => {
  vi.mocked(Sentry.captureMessage).mockClear()
  vi.mocked(logger.error).mockClear()
  reinitialiserPlafondsConstatQr()
  vi.unstubAllEnvs()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('debitsPartagesAbsentsQr : le stockage partagé des débits manque-t-il ?', () => {
  it.each([
    ['production, aucune variable', { NODE_ENV: 'production' }, true],
    ['production, variables vides', { NODE_ENV: 'production', UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '' }, true],
    ['production, adresse seule', { NODE_ENV: 'production', UPSTASH_REDIS_REST_URL: ADRESSE }, true],
    ['production, jeton seul', { NODE_ENV: 'production', UPSTASH_REDIS_REST_TOKEN: JETON }, true],
    ['production, les deux variables', { NODE_ENV: 'production', UPSTASH_REDIS_REST_URL: ADRESSE, UPSTASH_REDIS_REST_TOKEN: JETON }, false],
    ['développement, aucune variable', { NODE_ENV: 'development' }, false],
    ['test, aucune variable', { NODE_ENV: 'test' }, false],
    ['environnement non dit, aucune variable', {}, false],
  ])('%s → %s', (_cas, env, attendu) => {
    expect(debitsPartagesAbsentsQr(env)).toBe(attendu)
  })

  // Next puis OpenNext remplacent l'expression « process.env.NODE_ENV » à la compilation ; l'objet process.env du Worker
  // ne porte pas cette clé. Lue autrement (objet process.env passé tel quel, clé calculée), la production ne serait
  // jamais reconnue et le contrôle ne refuserait rien.
  it('NODE_ENV est lu par l’expression « process.env.NODE_ENV », jamais sur l’objet process.env passé tel quel', () => {
    const source = readFileSync(join(process.cwd(), 'lib/vitfixsignal/constat-dde/plafonds.ts'), 'utf8')
    const code = source.split('\n').filter((ligne) => !ligne.trimStart().startsWith('//') && !ligne.trimStart().startsWith('*')).join('\n')
    expect(code).toContain('NODE_ENV: process.env.NODE_ENV,')
    expect(code).not.toContain('= process.env)')
    expect(code).not.toContain('process.env[')
  })

  it('lit process.env par défaut', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '')
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '')
    expect(debitsPartagesAbsentsQr()).toBe(true)
    vi.stubEnv('UPSTASH_REDIS_REST_URL', ADRESSE)
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', JETON)
    expect(debitsPartagesAbsentsQr()).toBe(false)
  })
})

describe('stockageDebitsAbsentQr : refus journalisé une fois par isolat', () => {
  it('stockage absent en production : vrai à chaque appel, une seule erreur au journal, sans valeur', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('UPSTASH_REDIS_REST_URL', ADRESSE)
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '')
    expect(stockageDebitsAbsentQr()).toBe(true)
    expect(stockageDebitsAbsentQr()).toBe(true)
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(vi.mocked(logger.error).mock.calls[0]).toEqual([expect.stringContaining('stockage partagé des débits')])
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain(ADRESSE)
  })

  it('hors production, ou stockage configuré : faux, rien au journal', () => {
    expect(stockageDebitsAbsentQr()).toBe(false)
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('UPSTASH_REDIS_REST_URL', ADRESSE)
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', JETON)
    expect(stockageDebitsAbsentQr()).toBe(false)
    expect(logger.error).not.toHaveBeenCalled()
  })
})

describe('signalerPlafondConstatQr : avertissement à Sentry', () => {
  it('le nom du plafond dans le message et dans une étiquette, niveau avertissement, rien d’autre', () => {
    signalerPlafondConstatQr('devis_service')
    expect(alertes()).toEqual([[
      'Vitfix Signal, constat : plafond atteint (devis_service)',
      { level: 'warning', tags: { module: 'vitfixsignal-constat', plafond: 'devis_service' } },
    ]])
  })

  it('une fois par heure et par nom : les autres noms ne sont pas retenus par celui-là', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'))
    signalerPlafondConstatQr('liens_copropriete')
    signalerPlafondConstatQr('liens_copropriete')
    signalerPlafondConstatQr('liens_service')
    expect(alertes().map((a) => (a[1] as { tags: { plafond: string } }).tags.plafond)).toEqual(['liens_copropriete', 'liens_service'])
    vi.setSystemTime(new Date('2026-12-10T10:59:59Z'))
    signalerPlafondConstatQr('liens_copropriete')
    expect(alertes()).toHaveLength(2)
    vi.setSystemTime(new Date('2026-12-10T11:00:00Z'))
    signalerPlafondConstatQr('liens_copropriete')
    expect(alertes()).toHaveLength(3)
  })

  it('Sentry qui lève : rien ne remonte à la route, l’échec est au journal', () => {
    vi.mocked(Sentry.captureMessage).mockImplementationOnce(() => { throw new Error('Sentry indisponible') })
    expect(() => signalerPlafondConstatQr('devis_copropriete')).not.toThrow()
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('plafond'), { plafond: 'devis_copropriete', exception: 'Error' })
  })
})
