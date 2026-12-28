// Appel d'un agent IA BTP depuis le navigateur : ce qui part, et ce qui revient quand l'agent répond mal ou pas du tout.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ fetchAuthentifie: vi.fn() }))
vi.mock('@/lib/fetch-authentifie', () => ({ fetchAuthentifie: h.fetchAuthentifie }))

import { demanderAgentBtp } from '@/components/dashboard/btp/agents-ia/demander-agent'

const repondre = (corps: unknown, status = 200) => h.fetchAuthentifie.mockResolvedValueOnce(new Response(JSON.stringify(corps), { status }))
const corpsEnvoye = () => JSON.parse(String(h.fetchAuthentifie.mock.calls[0][1].body))

beforeEach(() => { h.fetchAuthentifie.mockReset() })

describe('question envoyée', () => {
  it('20 derniers messages au plus, 3 000 caractères chacun, sans les vides ni un émoji coupé en deux', async () => {
    repondre({ response: 'ok' })
    const longs = Array.from({ length: 24 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, content: `${i}` }))
    await demanderAgentBtp('fixy', 'Question', 'fr', [...longs, { role: 'user', content: '  ' }, { role: 'assistant', content: `${'a'.repeat(2999)}🙂` }])
    const { conversation_history: historique } = corpsEnvoye()
    expect(historique).toHaveLength(20)
    expect(historique[0]).toEqual({ role: 'assistant', content: '5' })
    expect(historique[19].content).toBe('a'.repeat(2999))
  })

  it('sans message précédent, aucun historique ne part', async () => {
    repondre({ response: 'ok' })
    await demanderAgentBtp('lea', 'Question', 'pt')
    expect(h.fetchAuthentifie.mock.calls[0][0]).toBe('/api/btp/agent')
    expect(corpsEnvoye()).toEqual({ agent: 'lea', message: 'Question', locale: 'pt' })
  })
})

describe('réponse', () => {
  it('vide : le dit dans la langue de l’écran', async () => {
    repondre({ response: '' })
    await expect(demanderAgentBtp('max', 'Q', 'fr')).resolves.toEqual({ texte: 'Pas de réponse.', action: null })
    repondre({})
    await expect(demanderAgentBtp('max', 'Q', 'pt')).resolves.toEqual({ texte: 'Sem resposta.', action: null })
  })

  it('action revérifiée : sans nom de chantier, d’un autre type ou d’un autre agent, elle est écartée', async () => {
    const action = (type: string, chantier: Record<string, unknown>) => ({ response: 'Prêt.', action: { type, chantier } })
    repondre(action('create_chantier', { titre: 'Toiture', dateDebut: '2030-02-30', budget: '12 500,50' }))
    await expect(demanderAgentBtp('fixy', 'Q', 'fr')).resolves.toEqual({ texte: 'Prêt.', action: { type: 'create_chantier', chantier: { titre: 'Toiture', budget: 12500.5 } } })
    for (const [agent, corps] of [['fixy', action('create_chantier', { titre: ' ' })], ['fixy', action('delete_chantier', { titre: 'T' })], ['tempo', action('create_chantier', { titre: 'T' })]] as const) {
      repondre(corps)
      await expect(demanderAgentBtp(agent, 'Q', 'fr')).resolves.toMatchObject({ action: null })
    }
  })

  it.each([400, 403, 429, 503])('refus %i : une erreur, avec le code', async (statut) => {
    repondre({ error: 'x' }, statut)
    await expect(demanderAgentBtp('fixy', 'Q', 'fr')).rejects.toThrow(`/api/btp/agent → HTTP ${statut}`)
  })

  it('IA injoignable : le texte de secours de la route est une erreur, pas une réponse', async () => {
    repondre({ response: 'Indisponible', fallback: true, error: 'llm_unreachable' })
    await expect(demanderAgentBtp('fixy', 'Q', 'fr')).rejects.toThrow('llm_unreachable')
  })
})
