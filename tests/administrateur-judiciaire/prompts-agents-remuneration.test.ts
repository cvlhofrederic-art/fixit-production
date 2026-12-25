import { describe, expect, it } from 'vitest'
import type { AgentAJ } from '@/lib/administrateur-judiciaire/ia/contexte-agent'
import { construirePromptSystemeAJ } from '@/lib/administrateur-judiciaire/ia/prompts'

/**
 * Prompts des agents du module : la rémunération du cabinet est « fixée » par le président du tribunal (C. com. art.
 * R. 814-27, version du 25/05/2008 ; D. 1967 art. 61-1-5, version du 01/01/2020). Le mot « taxation » n'est dans aucun de
 * ces textes ; il a quitté les écrans (#1001, #1016), il quitte aussi ce que lisent les agents. Ce n'est pas un avis juridique.
 */
const AGENTS: AgentAJ[] = ['fixy', 'max', 'lea', 'alfredo', 'tempo']
const prompt = (agent: AgentAJ) => construirePromptSystemeAJ(agent, '{}', '2026-06-04')

describe('prompts des agents : rémunération du cabinet', () => {
  it.each(AGENTS)('%s : ni « taxation », ni « taxer », ni « taxé »', (agent) => {
    expect(prompt(agent)).not.toMatch(/taxation|taxer|taxé/i)
  })

  it('Max : fixation de la rémunération du cabinet par le président du tribunal', () => {
    expect(prompt('max')).toContain('reddition de comptes et fixation de la rémunération du cabinet par le président du tribunal.')
  })

  it('Tempo : demande de fixation des honoraires parmi les échéances suivies', () => {
    expect(prompt('tempo')).toContain('reddition des comptes, demande de fixation des honoraires, notifications de l\'ordonnance')
  })
})
