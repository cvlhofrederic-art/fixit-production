// @vitest-environment node
// tests/api/cron-run-automations-secret-echappement.test.ts — POST /api/cron/run-automations (Tempo, toutes les
// 5 minutes par .github/workflows/run-automations.yml), test d'intrusion du 18/12/2026 :
//   - F12 : en-tête x-cron-secret comparé à temps constant à INTERNAL_API_SECRET (lib/cron/secret-brut.ts), dans le
//     format qu'envoie le workflow ; secret faux, vide, absent, d'une autre forme ou absent côté serveur : 401, aucune
//     lecture de la base ;
//   - I9 : l'e-mail envoyé au cabinet après 3 échecs consécutifs échappe le nom, le type et l'expression cron de
//     l'automatisation (saisis par le cabinet) et le message d'erreur avant de les insérer dans le HTML.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { entetesDuWorkflow } from '../helpers/entetes-workflows'

const h = vi.hoisted(() => ({
  tables: [] as string[],
  automations: [] as Array<Record<string, unknown>>,
  sendEmail: vi.fn(async (_message: { to: string; subject: string; html: string }) => ({ success: true })),
  executeTaskHandler: vi.fn(),
}))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/logger', async () => (await import('../helpers/mocks-routes-api')).loggerSilencieux())
vi.mock('@/lib/email', () => ({ sendEmail: h.sendEmail }))
vi.mock('@/lib/scheduler/task-handlers', () => ({ executeTaskHandler: h.executeTaskHandler }))
// Lecture des automatisations dues : h.automations ; création du passage : { id: 'run-1' } ; mises à jour : sans erreur.
vi.mock('@/lib/supabase-server', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      h.tables.push(table)
      let ecriture = false
      const requete: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'lte', 'limit']) requete[m] = () => requete
      for (const m of ['insert', 'update']) requete[m] = () => { ecriture = true; return requete }
      requete.single = async () => ({ data: { id: 'run-1' }, error: null })
      requete.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve(ecriture ? { data: null, error: null } : { data: h.automations, error: null }).then(ok)
      return requete
    },
    auth: { admin: { getUserById: async () => ({ data: { user: { email: 'cabinet@example.com' } } }) } },
  },
}))

const { POST } = await import('@/app/api/cron/run-automations/route')

const SECRET = 'secret-interne-tempo-de-test'
const ADRESSE = 'https://vitfix.io/api/cron/run-automations'
const appeler = (entetes: Record<string, string>) => POST(new NextRequest(ADRESSE, { method: 'POST', headers: entetes }))

beforeEach(() => {
  h.tables = []
  h.automations = []
  h.sendEmail.mockClear()
  h.executeTaskHandler.mockReset()
  vi.stubEnv('INTERNAL_API_SECRET', SECRET)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('POST /api/cron/run-automations — secret x-cron-secret à temps constant', () => {
  it('en-tête envoyé par run-automations.yml, secret remplacé par sa valeur : 200', async () => {
    const entetes = entetesDuWorkflow('run-automations.yml', ADRESSE, { INTERNAL_API_SECRET: SECRET })
    expect(entetes).toEqual({ 'x-cron-secret': SECRET })
    const res = await appeler(entetes)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, processed: 0 })
    expect(h.tables).toEqual(['syndic_automations'])
  })

  const refuses: Array<[string, Record<string, string>]> = [
    ['sans en-tête', {}],
    ['mauvais secret', { 'x-cron-secret': 'autre-secret' }],
    ['même longueur, contenu différent', { 'x-cron-secret': 'x'.repeat(SECRET.length) }],
    ['secret vide', { 'x-cron-secret': '' }],
    ['secret prolongé', { 'x-cron-secret': `${SECRET}x` }],
    ['« Bearer » + secret', { 'x-cron-secret': `Bearer ${SECRET}` }],
    ['secret dans Authorization', { authorization: `Bearer ${SECRET}` }],
  ]
  it.each(refuses)('%s : 401, aucune lecture de la base', async (_cas, entetes) => {
    const res = await appeler(entetes)
    expect(res.status).toBe(401)
    expect(h.tables).toEqual([])
  })

  it.each([
    ['absent', undefined],
    ['vide', ''],
  ])('INTERNAL_API_SECRET %s côté serveur : tout appel est refusé', async (_cas, valeur) => {
    if (valeur === undefined) delete process.env.INTERNAL_API_SECRET
    else vi.stubEnv('INTERNAL_API_SECRET', valeur)
    const sansSecret: Array<Record<string, string>> = [{}, { 'x-cron-secret': '' }, { 'x-cron-secret': 'undefined' }]
    for (const entetes of sansSecret) {
      expect((await appeler(entetes)).status).toBe(401)
    }
    expect(h.tables).toEqual([])
  })
})

describe('POST /api/cron/run-automations — e-mail du 3e échec consécutif échappé', () => {
  const automationEnEchec = (champs: Record<string, unknown>) => ({
    id: 'auto-1', cabinet_id: 'cab-1', status: 'active', timezone: 'Europe/Paris', failure_count: 2, run_count: 4,
    name: 'Relance', task_type: 'relance_impayes', cron_expr: '0 8 * * 1', ...champs,
  })
  const htmlEnvoye = () => {
    expect(h.sendEmail).toHaveBeenCalledTimes(1)
    return h.sendEmail.mock.calls[0][0].html
  }

  it('nom, type, expression cron et message d’erreur : affichés comme du texte, jamais interprétés', async () => {
    h.automations = [automationEnEchec({
      name: '<img src=x onerror=alert(1)> Relance & « copros »',
      task_type: '<script>alert(2)</script>',
      cron_expr: '0 8 * * 1"><b>',
    })]
    h.executeTaskHandler.mockResolvedValue({
      status: 'failed', emails_sent: 0, docs_generated: 0, error_message: '<a href="https://piege.example">cliquez</a>',
    })
    const res = await appeler({ 'x-cron-secret': SECRET })
    expect(res.status).toBe(200)
    const html = htmlEnvoye()
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; Relance &amp; « copros »')
    expect(html).toContain('&lt;script&gt;alert(2)&lt;/script&gt;')
    expect(html).toContain('<code>0 8 * * 1&quot;&gt;&lt;b&gt;</code>')
    expect(html).toContain('&lt;a href=&quot;https://piege.example&quot;&gt;cliquez&lt;/a&gt;')
    for (const balise of ['<img', '<script', '<b>', '<a href="https://piege']) expect(html).not.toContain(balise)
    // Le lien du gabarit, lui, reste un lien
    expect(html).toContain('<a href="https://vitfix.io/syndic/dashboard?page=automation_agent">Ouvrir Tempo</a>')
  })

  it('exception du traitement : son message est échappé lui aussi', async () => {
    h.automations = [automationEnEchec({})]
    h.executeTaskHandler.mockRejectedValue(new Error('<b>panne</b> & reprise'))
    expect((await appeler({ 'x-cron-secret': SECRET })).status).toBe(200)
    expect(htmlEnvoye()).toContain('&lt;b&gt;panne&lt;/b&gt; &amp; reprise')
  })

  it('sans message d’erreur : « inconnue », champs ordinaires inchangés', async () => {
    h.automations = [automationEnEchec({})]
    h.executeTaskHandler.mockResolvedValue({ status: 'failed', emails_sent: 0, docs_generated: 0 })
    expect((await appeler({ 'x-cron-secret': SECRET })).status).toBe(200)
    const html = htmlEnvoye()
    expect(html).toContain('<strong>Nom</strong> : Relance</li>')
    expect(html).toContain('<strong>Type</strong> : relance_impayes</li>')
    expect(html).toContain('<code>0 8 * * 1</code>')
    expect(html).toContain('<strong>Dernière erreur</strong> : inconnue</li>')
  })
})
