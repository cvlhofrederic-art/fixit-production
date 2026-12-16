// tests/api/administrateur-judiciaire-agent.test.ts
//
// Route des agents IA de la succursale Administrateur judiciaire : accès réservé au cabinet (super admin vérifié,
// titulaire d'un cabinet de la liste AJ_CABINETS_AUTORISES, collaborateur actif ; contrôle de
// lib/administrateur-judiciaire/acces-cabinet-serveur.ts), validation du corps, prompt construit avec les données
// envoyées par l'écran, données personnelles masquées avant le modèle puis rétablies dans la réponse. Claude, Supabase
// et l'auth sont simulés ; aucun appel réseau.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { clientMemoire, nouvelleBase, type BaseMemoire } from './syndic-supabase-memoire'

/** Cabinet de la liste fermée de test, et ses comptes (identifiants fictifs). */
const CAB = '00000000-0000-4000-8000-00000000000a'
const AUTRE_CAB = '00000000-0000-4000-8000-00000000000b'
const MEMBRE = '00000000-0000-4000-8000-0000000000c1'
const secretsParDefaut = async (cle: string): Promise<string> =>
  cle === 'ANTHROPIC_API_KEY' ? 'cle-factice' : cle === 'AJ_CABINETS_AUTORISES' ? CAB : ''

const h = vi.hoisted(() => ({
  base: null as unknown as BaseMemoire,
  utilisateur: { id: 'u-aj', email: 'admin@exemple.fr', app_metadata: { role: 'super_admin' } } as Record<string, unknown> | null,
  getSecret: vi.fn(async (cle: string): Promise<string> => (cle === 'ANTHROPIC_API_KEY' ? 'cle-factice' : '')),
  claude: vi.fn(async (_opts: { messages: Array<{ role: string; content: string }> }, _config?: unknown) => ({
    choices: [{ message: { content: 'Réponse de Fixy' } }],
    model: 'claude-sonnet-5-5',
  })),
  traceAgent: vi.fn((_params: Record<string, unknown>, fn: () => Promise<unknown>) => fn()),
}))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/env', () => ({ getSecret: h.getSecret, getCfEnv: vi.fn(async () => ({})), validateEnv: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => true),
  getClientIP: vi.fn(() => '127.0.0.1'),
  rateLimitResponse: vi.fn(() => Response.json({ error: 'rate' }, { status: 429 })),
}))
vi.mock('@/lib/supabase-server-component', () => ({
  createServerSupabaseClient: vi.fn(async () => ({ auth: { getUser: async () => ({ data: { user: h.utilisateur } }) } })),
}))
vi.mock('@/lib/claude', () => ({
  callClaudeWithRetry: h.claude,
  hasAnthropicKey: vi.fn(async () => !!(await h.getSecret('ANTHROPIC_API_KEY'))),
}))
vi.mock('@/lib/langfuse', () => ({ traceAgent: h.traceAgent }))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: (t: string) => clientMemoire(h.base).from(t) } }))

// isSuperAdmin lit la liste ADMIN_EMAIL au chargement de lib/auth-helpers : posée avant l'import de la route.
vi.stubEnv('ADMIN_EMAIL', 'admin@exemple.fr')
vi.stubEnv('ADMIN_EMAIL_2', '')

const { POST } = await import('@/app/api/administrateur-judiciaire/agent/route')

const requete = (corps: unknown) =>
  new NextRequest('http://localhost/api/administrateur-judiciaire/agent', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corps),
  })

const CONTEXTE = {
  dateDuJour: '2026-06-04',
  coproprieteSelectionnee: 'Le Clos des Vignes',
  coproprietes: [{ code: 'CV', nom: 'Le Clos des Vignes', lots: 48 }],
  coproprietairesDebiteurs: [{ nom: 'M. Durand', solde: -9200, note: 'joignable au 06 12 34 56 78 ou durand@exemple.fr' }],
}

describe('/api/administrateur-judiciaire/agent', () => {
  beforeEach(() => {
    h.utilisateur = { id: 'u-aj', email: 'admin@exemple.fr', app_metadata: { role: 'super_admin' } }
    h.base = nouvelleBase()
    h.base.lignes.syndic_team_members = [{ cabinet_id: CAB, user_id: MEMBRE, is_active: true }]
    h.getSecret.mockImplementation(secretsParDefaut)
    h.claude.mockClear()
    h.traceAgent.mockClear()
  })

  it('refuse un visiteur non connecté ou sans rôle syndic', async () => {
    h.utilisateur = null
    expect((await POST(requete({ agent: 'fixy', message: 'Bonjour' }))).status).toBe(401)
    h.utilisateur = { id: 'u-x', email: 'client@exemple.fr', app_metadata: { role: 'client' } }
    expect((await POST(requete({ agent: 'fixy', message: 'Bonjour' }))).status).toBe(401)
    expect(h.claude).not.toHaveBeenCalled()
  })

  it('accès réservé au cabinet : titulaire d’un cabinet de la liste et collaborateur actif répondus', async () => {
    for (const utilisateur of [
      { id: CAB, email: 'titulaire@exemple.fr', app_metadata: { role: 'syndic' } },
      { id: MEMBRE, email: 'collaborateur@exemple.fr', app_metadata: { role: 'syndic_gestionnaire', cabinet_id: CAB } },
    ]) {
      h.utilisateur = utilisateur
      expect((await POST(requete({ agent: 'fixy', message: 'Bonjour' }))).status).toBe(200)
    }
    expect(h.claude).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['titulaire d’un cabinet hors liste', () => { h.utilisateur = { id: AUTRE_CAB, email: 'titulaire@exemple.fr', app_metadata: { role: 'syndic' } } }],
    ['collaborateur retiré de l’équipe', () => {
      h.base.lignes.syndic_team_members = []
      h.utilisateur = { id: MEMBRE, email: 'collaborateur@exemple.fr', app_metadata: { role: 'syndic_gestionnaire', cabinet_id: CAB } }
    }],
    ['collaborateur désactivé', () => {
      h.base.lignes.syndic_team_members[0].is_active = false
      h.utilisateur = { id: MEMBRE, email: 'collaborateur@exemple.fr', app_metadata: { role: 'syndic_gestionnaire', cabinet_id: CAB } }
    }],
    ['super admin hors de la liste ADMIN_EMAIL', () => { h.utilisateur = { id: 'u-aj', email: 'autre@exemple.fr', app_metadata: { role: 'super_admin' } } }],
    ['super admin en « vue en tant que syndic »', () => {
      h.utilisateur = { id: 'u-aj', email: 'admin@exemple.fr', app_metadata: { role: 'syndic', _original_role: 'super_admin' } }
    }],
  ])('403 sans appel à l’IA : %s', async (_cas, poser) => {
    poser()
    const res = await POST(requete({ agent: 'fixy', message: 'Bonjour' }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'acces_refuse' })
    expect(h.claude).not.toHaveBeenCalled()
  })

  it('refuse un corps invalide (agent inconnu, message vide, historique trop long)', async () => {
    expect((await POST(requete({ agent: 'inconnu', message: 'x' }))).status).toBe(400)
    expect((await POST(requete({ agent: 'max', message: '   ' }))).status).toBe(400)
    const historique = Array.from({ length: 21 }, () => ({ role: 'user', content: 'q' }))
    expect((await POST(requete({ agent: 'max', message: 'q', historique }))).status).toBe(400)
  })

  it('construit le prompt avec les données de l’écran, masque les données personnelles et répond', async () => {
    const res = await POST(requete({
      agent: 'lea',
      message: 'Qui sont les débiteurs ?',
      historique: [{ role: 'user', content: 'Bonjour' }, { role: 'assistant', content: 'Bonjour !' }],
      contexte: CONTEXTE,
    }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ text: 'Réponse de Fixy', modele: 'claude-sonnet-5-5' })

    const [opts, config] = h.claude.mock.calls[0]
    const systeme = opts.messages[0]
    expect(systeme.role).toBe('system')
    expect(systeme.content).toContain('Léa — Comptable')
    expect(systeme.content).toContain('Le Clos des Vignes')
    expect(systeme.content).toContain('2026-06-04')
    expect(systeme.content).not.toContain('durand@exemple.fr')
    expect(systeme.content).not.toContain('06 12 34 56 78')
    expect(opts.messages.slice(1).map(m => m.role)).toEqual(['user', 'assistant', 'user'])
    expect(opts.messages[3].content).toBe('Qui sont les débiteurs ?')
    expect(config).toEqual({ effort: 'low', cacheSysteme: true })
  })

  it('Alfredo rédige un courriel en texte simple, les autres agents en Markdown léger', async () => {
    await POST(requete({ agent: 'alfredo', message: 'Rédige une réponse', contexte: CONTEXTE }))
    await POST(requete({ agent: 'fixy', message: 'Point du jour', contexte: CONTEXTE }))
    const [alfredo, fixy] = h.claude.mock.calls.map(([opts]) => opts.messages[0].content)
    expect(alfredo).toContain('Alfredo — Courriers')
    expect(alfredo).toContain('sans Markdown')
    expect(fixy).toContain('Markdown léger')
  })

  it('Max réfléchit davantage (effort medium)', async () => {
    await POST(requete({ agent: 'max', message: 'Quelle majorité pour désigner le syndic ?', contexte: CONTEXTE }))
    expect(h.claude.mock.calls[0][1]).toEqual({ effort: 'medium', cacheSysteme: true })
  })

  it('rétablit dans la réponse une donnée masquée que le modèle a recopiée', async () => {
    h.claude.mockImplementationOnce(async (opts) => {
      const jeton = /<email:[0-9a-f]{8}>/.exec(opts.messages[0].content)?.[0] ?? ''
      return { choices: [{ message: { content: `Écrire à ${jeton}` } }], model: 'claude-sonnet-5-5' }
    })
    const res = await POST(requete({ agent: 'fixy', message: 'Comment joindre M. Durand ?', contexte: CONTEXTE }))
    expect((await res.json()).text).toBe('Écrire à durand@exemple.fr')
  })

  it('trace Langfuse sans contenu : ni la question, ni l’historique, ni le contexte, seulement des métadonnées', async () => {
    const message = 'Le RIB de M. Durand : FR76 3000 6000 0112 3456 7890 189, il doit 9 200 €. Écrire à durand@exemple.fr'
    const historique = [{ role: 'user', content: 'Bonjour, M. Durand a appelé' }, { role: 'assistant', content: 'Bonjour !' }]
    const res = await POST(requete({ agent: 'lea', message, historique, contexte: CONTEXTE }))

    // Ce que voient l'utilisateur et le modèle ne change pas : question masquée pour le modèle, réponse en clair.
    expect(await res.json()).toEqual({ text: 'Réponse de Fixy', modele: 'claude-sonnet-5-5' })
    const question = h.claude.mock.calls[0][0].messages[3].content
    expect(question).toContain('M. Durand')
    expect(question).toMatch(/<iban:[0-9a-f]{8}>/)
    expect(question).not.toContain('durand@exemple.fr')

    expect(h.traceAgent).toHaveBeenCalledTimes(1)
    const [params] = h.traceAgent.mock.calls[0]
    expect(params).toEqual({
      agent_id: 'aj-lea',
      user_id: 'u-aj',
      metadonneesSeules: true,
      metadata: {
        succursale: 'administrateur-judiciaire',
        agent: 'lea',
        longueurQuestion: message.length,
        echangesPrecedents: 2,
        tailleContexte: JSON.stringify(CONTEXTE).length,
        elementsContexte: 2,
      },
    })
    expect(JSON.stringify(params)).not.toMatch(/Durand|FR76|9 200|exemple\.fr|Clos des Vignes|Bonjour/)
  })

  it('503 si aucune clé IA n’est configurée', async () => {
    h.getSecret.mockImplementation(async () => '')
    const res = await POST(requete({ agent: 'tempo', message: 'Échéances ?' }))
    expect(res.status).toBe(503)
    h.getSecret.mockImplementation(async (cle: string) => (cle === 'ANTHROPIC_API_KEY' ? 'cle-factice' : ''))
  })

  it('502 si l’appel IA échoue (le client affiche alors la réponse type)', async () => {
    h.claude.mockRejectedValueOnce(new Error('Claude 500'))
    const res = await POST(requete({ agent: 'fixy', message: 'Bonjour' }))
    expect(res.status).toBe(502)
  })
})
