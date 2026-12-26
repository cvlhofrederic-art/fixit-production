// @vitest-environment node
// tests/lib/scheduler-sauvegarde-hors-module.test.ts — la sauvegarde automatique du cabinet (tâche backup_docs) ne
// dépose plus les ordres de service du module judiciaire (décision du 18/12/2026). Le fichier déposé est gardé par un
// faux stockage et relu : la preuve porte sur le JSON, pas sur le résultat annoncé.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { creerFauxPostgrest } from '../helpers/faux-postgrest'
import { CABINET, COLONNES_SYNDIC_MISSIONS, DESCRIPTION_MODULE, ID_COPRO, ID_MODULE, ID_NULLE, MARQUE, missionsDuJeu } from '../helpers/jeu-ordres-module'

const h = vi.hoisted(() => ({ courriels: [] as Array<{ to: string; html: string }> }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn(async (c: { to: string; html: string }) => { h.courriels.push(c); return { ok: true } }) }))

const { executeTaskHandler } = await import('@/lib/scheduler/task-handlers')

function clientDeSauvegarde() {
  const base = creerFauxPostgrest({
    syndic_missions: COLONNES_SYNDIC_MISSIONS,
    syndic_immeubles: new Set(['id', 'cabinet_id', 'nom']),
    syndic_coproprios: new Set(['id', 'cabinet_id', 'nom']),
    syndic_alertes: new Set(['id', 'cabinet_id']),
    syndic_automations: new Set(['id', 'cabinet_id']),
  })
  base.tables.syndic_missions.push(...missionsDuJeu())
  base.tables.syndic_immeubles.push({ id: 'imm-1', cabinet_id: CABINET, nom: 'Résidence Les Tilleuls' })
  const deposes: Array<{ chemin: string; contenu: string }> = []
  const storage = {
    from: () => ({
      upload: async (chemin: string, fichier: Blob) => { deposes.push({ chemin, contenu: await fichier.text() }); return { error: null } },
      createSignedUrl: async () => ({ data: { signedUrl: 'https://stockage.exemple/sauvegarde.json' } }),
    }),
  }
  return { base, deposes, supabase: { from: base.from, storage } }
}

beforeEach(() => { h.courriels.length = 0 })

describe('sauvegarde automatique — sans les ordres du module judiciaire', () => {
  it('le JSON déposé ne contient pas l’ordre du module ; le compte des missions vaut 2, dans le fichier et dans le courriel', async () => {
    const { base, deposes, supabase } = clientDeSauvegarde()
    const resultat = await executeTaskHandler({
      automation: { id: 'auto-1', cabinet_id: CABINET, task_type: 'backup_docs', params: { notify_email: 'gestionnaire@example.com' }, locale: 'fr', name: 'Sauvegarde mensuelle' },
      supabase: supabase as never,
      runId: 'run-1',
    })
    expect(resultat.status).toBe('success')
    expect(deposes).toHaveLength(1)
    const sauvegarde = JSON.parse(deposes[0].contenu) as { counts: { missions: number }; data: { missions: Array<{ id: string }> } }
    expect(sauvegarde.data.missions.map((m) => m.id)).toEqual([ID_NULLE, ID_COPRO])
    expect(sauvegarde.counts.missions).toBe(2)
    expect(deposes[0].contenu).not.toContain(MARQUE)
    expect(deposes[0].contenu).not.toContain(DESCRIPTION_MODULE)
    expect(deposes[0].contenu).not.toContain(ID_MODULE)
    expect(resultat.result_meta?.counts).toMatchObject({ missions: 2 })
    expect(h.courriels).toHaveLength(1)
    expect(h.courriels[0].html).toContain('<li>2 missions</li>')
    expect(base.requetes.filter((r) => r.erreur)).toEqual([])
    expect(base.requetes.find((r) => r.table === 'syndic_missions')?.ou).toEqual([`demandeur_role.is.null,demandeur_role.neq.${MARQUE}`])
  })
})
