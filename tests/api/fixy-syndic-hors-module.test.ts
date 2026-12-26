// @vitest-environment node
// tests/api/fixy-syndic-hors-module.test.ts — l'assistant de l'espace Syndic ne reçoit plus les ordres de service du
// module judiciaire (décision du 18/12/2026) : ni dans le contexte chargé côté serveur, ni par l'outil de recherche,
// ni par ses actions sur une mission. Aucun prompt ne change.
//
// Le fournisseur d'IA est simulé au niveau de fetch (tests/helpers/faux-fournisseurs-ia.ts) : le test lit le prompt
// réellement envoyé. La base est le faux PostgREST, qui applique les filtres.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { FauxPostgrest } from '../helpers/faux-postgrest'
import { creerFauxPostgrest } from '../helpers/faux-postgrest'
import { installerFetchIA, reponseClaude, versClaude } from '../helpers/faux-fournisseurs-ia'
import {
  CABINET, COLONNES_SYNDIC_MISSIONS, DESCRIPTION_MODULE, ID_AUTRE_CABINET, ID_COPRO, ID_MODULE, ID_NULLE, MARQUE, missionsDuJeu,
} from '../helpers/jeu-ordres-module'

const h = vi.hoisted(() => ({ base: null as FauxPostgrest | null }))
const UTILISATEUR = { id: 'u-gestion', email: 'gestionnaire@example.com', app_metadata: { role: 'syndic' }, user_metadata: { full_name: 'Gestion Essai' } }

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/env', () => ({
  getSecret: vi.fn(async (cle: string) => (cle === 'ANTHROPIC_API_KEY' ? 'cle-factice-anthropic' : '')),
  getCfEnv: vi.fn(async () => ({})),
  validateEnv: vi.fn(),
}))
vi.mock('@/lib/rate-limit', async (orig) => ({
  ...(await orig<object>()),
  checkRateLimit: vi.fn(async () => true),
  getClientIP: vi.fn(() => '127.0.0.1'),
  rateLimitResponse: vi.fn(() => Response.json({ error: 'rate' }, { status: 429 })),
}))
vi.mock('@/lib/auth-helpers', async (orig) => ({
  ...(await orig<object>()),
  getAuthUser: vi.fn(async () => UTILISATEUR),
  getUserRole: vi.fn(() => 'syndic'),
  isSyndicRole: vi.fn(() => true),
  resolveCabinetId: vi.fn(async () => CABINET),
}))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: { from: (table: string) => h.base?.from(table) } }))
vi.mock('@/lib/langfuse', async (orig) => ({ ...(await orig<object>()), traceAgent: vi.fn((_m: unknown, appel: () => unknown) => appel()) }))
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn(async () => ({ ok: true })) }))

const base = () => h.base as FauxPostgrest
const missions = () => base().tables.syndic_missions
const ligne = (id: string) => missions().find((m) => m.id === id)
const ID_INCONNU = 'a0000000-0000-4000-8000-00000000ffff'

beforeEach(() => {
  h.base = creerFauxPostgrest({
    syndic_missions: COLONNES_SYNDIC_MISSIONS,
    syndic_immeubles: new Set(['id', 'cabinet_id', 'nom', 'ville', 'nb_lots', 'budget_annuel', 'depenses_annee']),
    syndic_artisans: new Set(['id', 'cabinet_id', 'nom', 'metier', 'statut', 'rc_pro_valide', 'rc_pro_expiration', 'vitfix_certifie', 'email']),
    syndic_signalements: new Set(['id', 'cabinet_id', 'type_intervention', 'statut', 'priorite', 'immeuble_nom', 'created_at']),
    syndic_notifications: new Set(['id', 'cabinet_id', 'type', 'message', 'created_at']),
    syndic_coproprios: new Set(['id', 'cabinet_id', 'nom', 'immeuble']),
  })
  missions().push(...missionsDuJeu())
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('contexte chargé côté serveur — loadFixyContext', () => {
  it('ne contient que les missions de l’espace Syndic, et ne compte pas un ordre du module urgent', async () => {
    const { loadFixyContext } = await import('@/lib/syndic/fixy-context-loader')
    const contexte = await loadFixyContext({ from: base().from } as never, UTILISATEUR as never)
    expect(contexte.missions.map((m) => m.id)).toEqual([ID_COPRO, ID_NULLE])
    // L'ordre du module est le seul « urgent » du cabinet dans le jeu.
    expect(contexte.stats.missionsUrgentes).toBe(0)
    const lecture = base().requetes.find((r) => r.table === 'syndic_missions')
    expect(lecture?.erreur).toBeNull()
    expect(lecture?.ou).toEqual([`demandeur_role.is.null,demandeur_role.neq.${MARQUE}`])
  })
})

describe('POST /api/syndic/fixy-syndic — prompt envoyé au fournisseur d’IA', () => {
  async function demander(corps: Record<string, unknown>) {
    const appels = installerFetchIA(() => reponseClaude('Voici les missions en cours.'))
    const { POST } = await import('@/app/api/syndic/fixy-syndic/route')
    const res = await POST(new NextRequest('https://vitfix.test/api/syndic/fixy-syndic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jeton' },
      body: JSON.stringify(corps),
    }))
    expect(res.status).toBe(200)
    const envoyes = versClaude(appels)
    expect(envoyes).toHaveLength(1)
    return JSON.stringify(envoyes[0].corps)
  }

  it('cite la mission de l’espace Syndic, ni la description ni l’identifiant de l’ordre du module', async () => {
    const envoye = await demander({ message: 'Quelles missions sont en cours à la Résidence Les Tilleuls ?' })
    expect(envoye).toContain('Fuite en toiture')
    expect(envoye).toContain(ID_NULLE)
    expect(envoye).not.toContain('minuterie')
    expect(envoye).not.toContain('OS-2026-901')
    expect(envoye).not.toContain(ID_MODULE)
    expect(envoye).not.toContain(ID_AUTRE_CABINET)
  })

  // Comportement figé, pas un choix de ce chantier : ce que le navigateur envoie remplace le contexte chargé côté
  // serveur. Le filtrage serveur ne couvre donc pas ce que le client envoie lui-même (dit dans le README du module).
  it('un contexte de missions envoyé par le navigateur arrive tel quel dans le prompt', async () => {
    const envoye = await demander({
      message: 'Où en est la mission ?',
      syndic_context: { missions: [{ id: 'mission-du-navigateur', immeuble: 'Résidence Les Tilleuls', artisan: 'Plomberie des Quais', type: 'Essai', description: 'Mission envoyée par le navigateur', statut: 'en_cours', priorite: 'normale' }] },
    })
    expect(envoye).toContain('Mission envoyée par le navigateur')
    expect(envoye).toContain('mission-du-navigateur')
    expect(envoye).not.toContain('Fuite en toiture')
  })
})

describe('outil search_dossier — execSearchDossier', () => {
  // Faux client qui rend TOUTES les lignes sans appliquer aucun filtre : la preuve ne dépend ni du cabinet, ni de la
  // chaîne or() où entre le texte du modèle.
  function clientSansFiltre(lignes: Record<string, Array<Record<string, unknown>>>) {
    const recus: Array<{ table: string; colonnes: string; ou: string[]; limite: number | null }> = []
    const from = (table: string) => {
      const recu = { table, colonnes: '', ou: [] as string[], limite: null as number | null }
      recus.push(recu)
      const q = {
        select: (colonnes: string) => { recu.colonnes = colonnes; return q },
        eq: () => q,
        or: (expression: string) => { recu.ou.push(expression); return q },
        limit: (n: number) => { recu.limite = n; return Promise.resolve({ data: (lignes[table] ?? []).map((l) => ({ ...l })), error: null }) },
      }
      return q
    }
    return { from, recus }
  }
  const missionsLues = () => missionsDuJeu().map(({ id, immeuble, type, description, statut, demandeur_role }) => ({ id, immeuble, type, description, statut, demandeur_role }))

  it('écarte l’ordre du module et ne rend pas la marque au modèle', async () => {
    const { execSearchDossier } = await import('@/app/api/syndic/fixy-syndic/route')
    const client = clientSansFiltre({ syndic_missions: missionsLues() })
    const resultat = await execSearchDossier(client, CABINET, 'minuterie')
    expect(resultat.missions.map((m) => m.id)).toEqual([ID_NULLE, ID_COPRO])
    for (const m of resultat.missions) expect(Object.keys(m)).toEqual(['id', 'immeuble', 'type', 'description', 'statut'])
    expect(JSON.stringify(resultat)).not.toContain(MARQUE)
    expect(JSON.stringify(resultat)).not.toContain(DESCRIPTION_MODULE)
  })

  it('le filtre du module n’entre pas dans la chaîne or() qui contient le texte du modèle', async () => {
    const { execSearchDossier } = await import('@/app/api/syndic/fixy-syndic/route')
    const client = clientSansFiltre({ syndic_missions: missionsLues() })
    await execSearchDossier(client, CABINET, 'minuterie')
    const lecture = client.recus.find((r) => r.table === 'syndic_missions')
    expect(lecture?.ou).toEqual(['immeuble.ilike."%minuterie%",description.ilike."%minuterie%",type.ilike."%minuterie%"'])
    expect(lecture?.colonnes.split(',').map((c) => c.trim())).toContain('demandeur_role')
    expect(lecture?.limite).toBe(50)
  })

  it('même résultat quand le texte du modèle tente de rouvrir le filtre', async () => {
    const { execSearchDossier } = await import('@/app/api/syndic/fixy-syndic/route')
    const client = clientSansFiltre({ syndic_missions: missionsLues() })
    const resultat = await execSearchDossier(client, CABINET, ')) , demandeur_role.eq.administrateur_judiciaire')
    expect(resultat.missions.map((m) => m.id)).toEqual([ID_NULLE, ID_COPRO])
    expect(JSON.stringify(resultat)).not.toContain(MARQUE)
  })

  it('rend 10 missions au plus, prises après l’écart des ordres du module', async () => {
    const { execSearchDossier } = await import('@/app/api/syndic/fixy-syndic/route')
    const ordresDuModule = Array.from({ length: 8 }, (_, i) => ({ id: `module-${i}`, immeuble: 'Résidence Les Tilleuls', type: 'Électricité', description: 'Ordre du module', statut: 'en_attente', demandeur_role: MARQUE }))
    const missionsSyndic = Array.from({ length: 14 }, (_, i) => ({ id: `syndic-${i}`, immeuble: 'Résidence Les Tilleuls', type: 'Toiture', description: 'Mission du Syndic', statut: 'en_attente', demandeur_role: i % 2 ? 'coproprio' : null }))
    const client = clientSansFiltre({ syndic_missions: [...ordresDuModule, ...missionsSyndic] })
    const resultat = await execSearchDossier(client, CABINET, 'Tilleuls')
    expect(resultat.missions.map((m) => m.id)).toEqual(missionsSyndic.slice(0, 10).map((m) => m.id))
  })
})

describe('POST /api/syndic/fixy-syndic/execute-action — actions sur une mission', () => {
  async function executer(action: { type: string; args: Record<string, unknown> }) {
    const { POST } = await import('@/app/api/syndic/fixy-syndic/execute-action/route')
    const res = await POST(new NextRequest('https://vitfix.test/api/syndic/fixy-syndic/execute-action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jeton' },
      body: JSON.stringify({ action }),
    }))
    return { status: res.status, json: await res.json() as Record<string, unknown> }
  }

  for (const type of ['update_mission', 'assign_mission']) {
    const args = (mission_id: string) => ({ mission_id, artisan: 'Autre prestataire', statut: 'annulee', date_intervention: '2026-12-24' })

    it(`${type} sur l’ordre du module : 404, ligne intacte`, async () => {
      const avant = { ...ligne(ID_MODULE) }
      const r = await executer({ type, args: args(ID_MODULE) })
      expect(r.status).toBe(404)
      expect(r.json).toEqual({ error: 'mission_not_found' })
      expect(ligne(ID_MODULE)).toEqual(avant)
    })

    it(`${type} sur une mission sans rôle : 200, ligne modifiée`, async () => {
      const r = await executer({ type, args: args(ID_NULLE) })
      expect(r.status).toBe(200)
      expect(ligne(ID_NULLE)).toMatchObject({ artisan: 'Autre prestataire', date_intervention: '2026-12-24' })
      expect(ligne(ID_NULLE)?.statut).toBe(type === 'assign_mission' ? 'en_cours' : 'annulee')
    })

    it(`${type} sur un identifiant inconnu ou la mission d’un autre cabinet : 404, rien n’est modifié`, async () => {
      const avant = JSON.stringify(missions())
      for (const id of [ID_INCONNU, ID_AUTRE_CABINET]) {
        const r = await executer({ type, args: args(id) })
        expect(r.status, id).toBe(404)
      }
      expect(JSON.stringify(missions())).toBe(avant)
    })
  }
})
