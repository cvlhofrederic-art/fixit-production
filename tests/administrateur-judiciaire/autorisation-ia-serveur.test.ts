/**
 * IA par cabinet, en deux niveaux : lecture serveur (lib/administrateur-judiciaire/autorisation-ia-serveur.ts).
 * - les deux secrets sont relus à chaque appel, sans cache : un retrait vaut dès l'appel suivant ;
 * - lecture en erreur : tout fermé, journalisé sans identifiant ;
 * - le refus répond 403 { error: 'ia_non_activee' }, sans autre champ, journalisé sans identifiant.
 * Identifiants fictifs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  getSecret: vi.fn(async (_cle: string): Promise<string> => ''),
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/env', () => ({ getSecret: h.getSecret }))
vi.mock('@/lib/logger', () => ({ logger: h.logger }))

const { niveauxIAOuverts, refusIANonActivee } = await import('@/lib/administrateur-judiciaire/autorisation-ia-serveur')

const CAB = '00000000-0000-4000-8000-00000000000a'

beforeEach(() => {
  h.getSecret.mockReset()
  h.getSecret.mockResolvedValue('')
  h.logger.error.mockClear()
  h.logger.warn.mockClear()
})

describe('IA par cabinet — lecture serveur', () => {
  it('secrets absents : les deux niveaux fermés', async () => {
    expect(await niveauxIAOuverts(CAB)).toEqual({ texte: false, pieces: false })
    expect(h.getSecret.mock.calls.map(([cle]) => cle).sort()).toEqual(['AJ_CABINETS_IA_PIECES', 'AJ_CABINETS_IA_TEXTE'])
  })

  it('chaque niveau suit sa liste', async () => {
    h.getSecret.mockImplementation(async (cle) => (cle === 'AJ_CABINETS_IA_TEXTE' ? CAB : ''))
    expect(await niveauxIAOuverts(CAB)).toEqual({ texte: true, pieces: false })
    h.getSecret.mockImplementation(async (cle) => (cle === 'AJ_CABINETS_IA_PIECES' ? `autre, ${CAB}` : ''))
    expect(await niveauxIAOuverts(CAB)).toEqual({ texte: false, pieces: true })
  })

  it('la liste d’accès au module n’ouvre pas l’IA', async () => {
    h.getSecret.mockImplementation(async (cle) => (cle === 'AJ_CABINETS_AUTORISES' ? CAB : ''))
    expect(await niveauxIAOuverts(CAB)).toEqual({ texte: false, pieces: false })
  })

  it('sans cache : un retrait vaut dès l’appel suivant', async () => {
    h.getSecret.mockResolvedValue(CAB)
    expect(await niveauxIAOuverts(CAB)).toEqual({ texte: true, pieces: true })
    h.getSecret.mockResolvedValue('')
    expect(await niveauxIAOuverts(CAB)).toEqual({ texte: false, pieces: false })
    expect(h.getSecret).toHaveBeenCalledTimes(4)
  })

  it('lecture d’un secret en erreur : tout fermé, journalisé sans identifiant', async () => {
    h.getSecret.mockImplementation(async (cle) => {
      if (cle === 'AJ_CABINETS_IA_PIECES') throw new Error(`lecture impossible pour ${CAB}`)
      return CAB
    })
    expect(await niveauxIAOuverts(CAB)).toEqual({ texte: false, pieces: false })
    expect(h.logger.error).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(h.logger.error.mock.calls)).not.toContain(CAB)
  })

  it.each([
    ['agent', 'texte'],
    ['outils', 'pieces'],
    ['outils', 'tous'],
  ] as const)('refus %s / %s : 403 ia_non_activee, sans autre champ, journalisé sans identifiant', async (contexte, niveau) => {
    const reponse = refusIANonActivee(contexte, niveau)
    expect(reponse.status).toBe(403)
    expect(await reponse.json()).toEqual({ error: 'ia_non_activee' })
    expect(h.logger.warn).toHaveBeenCalledWith('[administrateur-judiciaire/ia] IA non activée', { contexte, niveau })
  })
})
