// tests/securite/cron-vitfixsignal-purge-cloture.test.ts
//
// Vitfix Signal — purge des données de clôture par le calendrier (décision du 07/12/2026 : le commentaire adressé au
// déclarant et la raison d'un e-mail non envoyé sont effacés 12 mois après la clôture) :
//   - job quotidien de .github/workflows/crons.yml (règles de .claude/rules/github-actions.md : `permissions: {}`,
//     secret par env:, jamais d'expression dans run:, minute hors des heures rondes) ;
//   - GET /api/cron/vitfixsignal-purge-cloture : « Authorization: Bearer <CRON_SECRET> » ; secret absent côté
//     serveur, en-tête absent ou faux → 401 au corps neutre, SANS aucun appel (ni base, ni limiteur) ;
//   - la purge est lancée chaque jour, même si le jeton du jour est déjà pris (c'est le filet qui le lit) ; elle le
//     prend APRÈS avoir réussi ; une panne répond 500 sans le prendre ; migration 20261207 absente : 200, rien à
//     effacer.
// Données fictives.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { NextRequest } from 'next/server'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/vitfixsignal-base')).baseQr.client }))
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/vitfixsignal-routes')).mockLimites())
vi.mock('@/lib/email', async () => (await import('../helpers/vitfixsignal-routes')).mockEmail())
vi.mock('@/lib/logger', async () => (await import('../helpers/vitfixsignal-routes')).mockLogger())

const { baseQr } = await import('../helpers/vitfixsignal-base')
const { reinitialiserSimulQr, simulQr, texteJournalServeurQr } = await import('../helpers/vitfixsignal-routes')
const { reinitialiserReplisQr } = await import('@/lib/vitfixsignal/serveur')
const route = await import('@/app/api/cron/vitfixsignal-purge-cloture/route')

const SECRET = 'secret-fictif-du-calendrier-0123456789' // gitleaks:allow — secret factice (fixture de test, pas un secret)
const CHEMIN = '/api/cron/vitfixsignal-purge-cloture'
const appeler = (entetes: Record<string, string> = { authorization: `Bearer ${SECRET}` }) =>
  route.GET(new NextRequest(`https://vitfix.io${CHEMIN}`, { headers: entetes }))
const purges = () => baseQr.etat.appelsRpc.filter((a) => a.nom === 'signalements_qr_cloture_purger')

beforeEach(() => {
  reinitialiserSimulQr()
  reinitialiserReplisQr()
  baseQr.reinitialiser()
  process.env.CRON_SECRET = SECRET
  baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ data: 0 })
})

describe('job vitfixsignal-purge-cloture de crons.yml', () => {
  const yaml = readFileSync(join(process.cwd(), '.github/workflows/crons.yml'), 'utf-8').replace(/\r\n/g, '\n')
  const debut = yaml.indexOf('\n  vitfixsignal-purge-cloture:\n')
  const suite = yaml.indexOf('\n\n  ', debut + 1)
  const job = debut < 0 ? '' : yaml.slice(debut, suite < 0 ? undefined : suite)

  it('existe, chaque jour à une minute qui n’est ni :00 ni :30, et à la demande', () => {
    expect(job.length).toBeGreaterThan(0)
    const horaire = /^ {4}- cron: '(\d+) (\d+) \* \* \*'\s+# vitfixsignal-purge-cloture$/m.exec(yaml)
    expect(horaire).not.toBeNull()
    const [, minute, heure] = horaire as RegExpExecArray
    expect(['0', '00', '30']).not.toContain(minute)
    // Le job ne tourne que pour SON horaire (le workflow en porte plusieurs), ou à la demande.
    expect(job).toContain(`if: github.event.schedule == '${minute} ${heure} * * *' || (github.event_name == 'workflow_dispatch' && (inputs.job == 'all' || inputs.job == 'vitfixsignal-purge-cloture'))`)
    expect(yaml).toMatch(/^ {10}- vitfixsignal-purge-cloture$/m)
    // Le tableau en tête du fichier le décrit avec le même horaire.
    expect(yaml).toContain(`│ vitfixsignal-purge-cloture│ ${minute} ${heure} * * *`)
  })

  it('`permissions: {}` au niveau du workflow, aucune autre déclaration ; aucune action tierce, aucun checkout dans le job', () => {
    expect(yaml).toMatch(/^permissions: \{\}$/m)
    expect([...yaml.matchAll(/^\s*permissions:/gm)]).toHaveLength(1)
    expect(job).not.toMatch(/uses:/)
    expect(yaml).not.toMatch(/pull_request_target|workflow_run/)
  })

  it('secret lu depuis l’environnement du pas, JAMAIS interpolé dans run: ; route de production, en-tête Bearer, échec visible', () => {
    expect(job).toMatch(/\n {8}env:\n {10}CRON_SECRET: \$\{\{ secrets\.CRON_SECRET \}\}\n {8}run: \|\n/)
    const run = job.slice(job.indexOf('run: |'))
    expect(run).not.toContain('${{')
    expect(run).toContain(`https://vitfix.io${CHEMIN} `)
    expect(run).toContain('-H "Authorization: Bearer ${CRON_SECRET}"')
    expect(run).toContain('--fail-with-body')
    expect(run).toContain('--max-time')
    expect(job).toMatch(/\n {4}timeout-minutes: \d+\n/)
  })
})

describe('GET /api/cron/vitfixsignal-purge-cloture : secret', () => {
  it('la route existe et n’exporte que GET', () => {
    expect(existsSync(join(process.cwd(), 'app/api/cron/vitfixsignal-purge-cloture/route.ts'))).toBe(true)
    expect(Object.keys(route).filter((k) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(k))).toEqual([])
    expect(route.dynamic).toBe('force-dynamic')
  })

  it.each([
    ['en-tête absent', {}],
    ['secret faux, même longueur', { authorization: `Bearer ${SECRET.replace(/.$/, 'x')}` }],
    ['secret faux, autre longueur', { authorization: 'Bearer court' }],
    ['secret sans « Bearer »', { authorization: SECRET }],
    ['en-tête vide', { authorization: '' }],
    ['secret dans un autre en-tête', { 'x-cron-secret': SECRET }],
  ])('%s → 401, corps neutre, aucun appel (ni purge, ni base, ni limiteur)', async (_cas, entetes) => {
    const res = await appeler(entetes)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'non_autorise' })
    expect(baseQr.etat.appelsRpc).toEqual([])
    expect(baseQr.etat.lectures).toEqual([])
    expect(simulQr.limites).toEqual([])
    expect(simulQr.limitesLues).toEqual([])
  })

  it.each([
    ['« Bearer undefined »', { authorization: 'Bearer undefined' }],
    ['« Bearer » seul', { authorization: 'Bearer ' }],
    ['en-tête absent', {}],
  ])('CRON_SECRET absent côté serveur, %s → 401, sans aucun appel (jamais vide = vide)', async (_cas, entetes) => {
    delete process.env.CRON_SECRET
    const res = await appeler(entetes)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'non_autorise' })
    expect(baseQr.etat.appelsRpc).toEqual([])
    expect(simulQr.limites).toEqual([])
    expect(simulQr.limitesLues).toEqual([])
  })
})

describe('GET /api/cron/vitfixsignal-purge-cloture : purge', () => {
  it('200 { lignes } : la fonction de purge est appelée une fois, puis le jeton du jour est pris', async () => {
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ data: 7 })
    const res = await appeler()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ lignes: 7 })
    expect(purges()).toEqual([{ nom: 'signalements_qr_cloture_purger', args: {} }])
    expect(simulQr.limites).toEqual(['qr_purge_cloture'])
    expect(simulQr.logger.info).toHaveBeenCalledWith('[VITFIX SIGNAL] purge des clôtures', { lignes: 7 })
  })

  it('lancée chaque jour, même si le jeton est déjà pris (une clôture a purgé plus tôt) : le calendrier ne dépend pas de l’activité', async () => {
    simulQr.refuser = ['qr_purge_cloture']
    const res = await appeler()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ lignes: 0 })
    expect(purges()).toHaveLength(1)
    // Le calendrier ne LIT pas le jeton avant de purger.
    expect(simulQr.limitesLues).toEqual([])
  })

  it('panne de la base : 500 au corps neutre, le jeton du jour n’est PAS pris, code seul au journal', async () => {
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ error: { code: 'XX000', message: 'panne avec declarant@exemple.test' } })
    const res = await appeler()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(simulQr.limites).toEqual([])
    expect(texteJournalServeurQr()).toContain('XX000')
    expect(texteJournalServeurQr()).not.toContain('declarant@exemple.test')
  })

  it('exception de la base : 500, rien ne remonte, aucun jeton pris', async () => {
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => { throw new Error('exception de la base') }
    const res = await appeler()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(simulQr.limites).toEqual([])
  })

  it('migration 20261207 absente (fonction inconnue) : 200 { lignes: 0, migration: absente }, aucun jeton pris, repli journalisé une fois', async () => {
    delete baseQr.etat.fonctions.signalements_qr_cloture_purger
    for (let jour = 0; jour < 2; jour++) {
      const res = await appeler()
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ lignes: 0, migration: 'absente' })
    }
    // Le calendrier essaie à chaque appel (la mémoire de dix minutes ne vaut que pour les filets).
    expect(purges()).toHaveLength(2)
    expect(simulQr.limites).toEqual([])
    const replis = simulQr.logger.warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('07/12/2026'))
    expect(replis).toEqual(['[VITFIX SIGNAL] migration du 07/12/2026 absente : repli (purge des clôtures)'])
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })
})
