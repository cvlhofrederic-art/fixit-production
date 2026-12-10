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
// Constat Signal'Eau (plan du 09/12/2026, tâche 6) : la même route purge ensuite les liens du constat qui ne servent
// plus (fonction signalements_qr_constat_liens_purger, migration 20261209), dans son propre try, même si la purge des
// clôtures a échoué ; la réponse porte leur nombre (`liens`), sa forme est sinon inchangée. Migration 20261209 absente :
// liens 0, repli journalisé une fois ; panne de cette purge : 500, code seul au journal (le job du calendrier échoue).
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
const { reinitialiserReplisConstatDdeQr } = await import('@/lib/vitfixsignal/constat-dde/serveur')
const { purgerLiensConstatQr } = await import('@/lib/vitfixsignal/constat-dde/serveur-liens')
const route = await import('@/app/api/cron/vitfixsignal-purge-cloture/route')

const SECRET = 'secret-fictif-du-calendrier-0123456789' // gitleaks:allow — secret factice (fixture de test, pas un secret)
const CHEMIN = '/api/cron/vitfixsignal-purge-cloture'
const appeler = (entetes: Record<string, string> = { authorization: `Bearer ${SECRET}` }) =>
  route.GET(new NextRequest(`https://vitfix.io${CHEMIN}`, { headers: entetes }))
const purges = () => baseQr.etat.appelsRpc.filter((a) => a.nom === 'signalements_qr_cloture_purger')
const PURGE_LIENS = 'signalements_qr_constat_liens_purger'
const purgesLiens = () => baseQr.etat.appelsRpc.filter((a) => a.nom === PURGE_LIENS)

beforeEach(() => {
  reinitialiserSimulQr()
  reinitialiserReplisQr()
  reinitialiserReplisConstatDdeQr()
  baseQr.reinitialiser()
  process.env.CRON_SECRET = SECRET
  baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ data: 0 })
  baseQr.etat.fonctions[PURGE_LIENS] = () => ({ data: 0 })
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
  it('200 { lignes, liens } : la fonction de purge est appelée une fois, puis le jeton du jour est pris', async () => {
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ data: 7 })
    const res = await appeler()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ lignes: 7, liens: 0 })
    expect(purges()).toEqual([{ nom: 'signalements_qr_cloture_purger', args: {} }])
    expect(simulQr.limites).toEqual(['qr_purge_cloture'])
    expect(simulQr.logger.info).toHaveBeenCalledWith('[VITFIX SIGNAL] purge des clôtures', { lignes: 7 })
  })

  it('lancée chaque jour, même si le jeton est déjà pris (une clôture a purgé plus tôt) : le calendrier ne dépend pas de l’activité', async () => {
    simulQr.refuser = ['qr_purge_cloture']
    const res = await appeler()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ lignes: 0, liens: 0 })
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

  it('migration 20261207 absente (fonction inconnue) : 200 { lignes: 0, migration: absente, liens }, aucun jeton pris, repli journalisé une fois', async () => {
    delete baseQr.etat.fonctions.signalements_qr_cloture_purger
    for (let jour = 0; jour < 2; jour++) {
      const res = await appeler()
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ lignes: 0, migration: 'absente', liens: 0 })
    }
    // Le calendrier essaie à chaque appel (la mémoire de dix minutes ne vaut que pour les filets).
    expect(purges()).toHaveLength(2)
    expect(simulQr.limites).toEqual([])
    const replis = simulQr.logger.warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('07/12/2026'))
    expect(replis).toEqual(['[VITFIX SIGNAL] migration du 07/12/2026 absente : repli (purge des clôtures)'])
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })
})

describe('GET /api/cron/vitfixsignal-purge-cloture : purge des liens du constat (tâche 6)', () => {
  const PANNE_LIENS = { code: 'XX001', message: 'panne avec resident@exemple.test' }

  it('200 { lignes, liens } : la purge des liens suit celle des clôtures, une fois ; leur nombre au journal', async () => {
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ data: 7 })
    baseQr.etat.fonctions[PURGE_LIENS] = () => ({ data: 3 })
    const res = await appeler()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ lignes: 7, liens: 3 })
    expect(baseQr.etat.appelsRpc.map((a) => a.nom)).toEqual(['signalements_qr_cloture_purger', PURGE_LIENS])
    expect(purgesLiens()).toEqual([{ nom: PURGE_LIENS, args: {} }])
    expect(simulQr.logger.info).toHaveBeenCalledWith('[VITFIX SIGNAL] purge des liens du constat', { liens: 3 })
  })

  it.each([
    ['erreur de la base', () => ({ error: { code: 'XX000', message: 'panne avec declarant@exemple.test' } })],
    ['exception', () => { throw new Error('exception de la base') }],
  ])('purge des clôtures en échec (%s) : la purge des liens est lancée quand même ; 500', async (_cas, cloture) => {
    baseQr.etat.fonctions.signalements_qr_cloture_purger = cloture
    baseQr.etat.fonctions[PURGE_LIENS] = () => ({ data: 2 })
    const res = await appeler()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(purgesLiens()).toHaveLength(1)
  })

  it.each([
    ['erreur de la base', () => ({ error: PANNE_LIENS })],
    ['exception', () => { throw new Error('exception de la base') }],
  ])('purge des liens en échec (%s) : 500 au corps neutre ; la purge des clôtures faite et son jeton pris ; rien de la base au journal', async (_cas, liens) => {
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ data: 7 })
    baseQr.etat.fonctions[PURGE_LIENS] = liens
    const res = await appeler()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(purges()).toHaveLength(1)
    expect(simulQr.limites).toEqual(['qr_purge_cloture'])
    expect(simulQr.logger.error).toHaveBeenCalled()
    expect(texteJournalServeurQr()).not.toContain('resident@exemple.test')
  })

  it('migration 20261209 absente (fonction inconnue) : 200 { lignes, liens: 0 }, repli journalisé une fois, aucune erreur', async () => {
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ data: 7 })
    delete baseQr.etat.fonctions[PURGE_LIENS]
    for (let jour = 0; jour < 2; jour++) {
      const res = await appeler()
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ lignes: 7, liens: 0 })
    }
    expect(purgesLiens()).toHaveLength(2)
    const replis = simulQr.logger.warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('09/12/2026'))
    expect(replis).toEqual(['[VITFIX SIGNAL] migration du 09/12/2026 absente : repli (purge des liens du constat)'])
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })

  // Vague de correction du lot 1 (10/12/2026) : PostgreSQL dit 42883 quand PostgREST connaît encore la fonction.
  it('fonction de purge inconnue de PostgreSQL (42883) : même repli, 200 { lignes, liens: 0 }, aucune erreur', async () => {
    baseQr.etat.fonctions.signalements_qr_cloture_purger = () => ({ data: 7 })
    baseQr.etat.fonctions[PURGE_LIENS] = () => ({ error: { code: '42883', message: 'fonction inconnue' } })
    const res = await appeler()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ lignes: 7, liens: 0 })
    const replis = simulQr.logger.warn.mock.calls.filter((c) => String(c[0]).includes('09/12/2026'))
    expect(replis).toHaveLength(1)
    expect(replis[0][1]).toMatchObject({ code: '42883' })
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })

  it('purgerLiensConstatQr : nombre rendu par la fonction SQL ; panne → exception, code seul au journal', async () => {
    baseQr.etat.fonctions[PURGE_LIENS] = () => ({ data: 4 })
    expect(await purgerLiensConstatQr()).toBe(4)
    baseQr.etat.fonctions[PURGE_LIENS] = () => ({ data: null })
    expect(await purgerLiensConstatQr()).toBe(0)
    baseQr.etat.fonctions[PURGE_LIENS] = () => ({ error: PANNE_LIENS })
    await expect(purgerLiensConstatQr()).rejects.toThrow()
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === 'XX001')).toBe(true)
    expect(texteJournalServeurQr()).not.toContain('resident@exemple.test')
  })
})
