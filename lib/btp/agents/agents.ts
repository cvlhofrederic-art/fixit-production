/**
 * Agents IA du logiciel BTP (société, rôle pro_societe) : rubrique « Agents IA » du menu, reprise du dashboard syndic
 * v54 (demande de Frédéric du 28/11/2026 : « reproduis exactement pareil que côté syndic »). Mêmes cinq agents, dans
 * le même ordre : Fixy, Max Expert, Léa, Alfredo, Tempo. Chacun a sa section du tableau de bord (?p=agent_fixy…).
 *
 * Fichier sans dépendance serveur : lu par le menu, la page du tableau de bord et la route /api/btp/agent.
 */

export const AGENTS_BTP = ['fixy', 'max', 'lea', 'alfredo', 'tempo'] as const
export type AgentBtp = (typeof AGENTS_BTP)[number]

/** Section du tableau de bord d'un agent (adresse ?p=…). */
export const sectionDeLAgent = (agent: AgentBtp): string => `agent_${agent}`

/** Les cinq sections, dans l'ordre du menu. */
export const SECTIONS_AGENTS_BTP: readonly string[] = AGENTS_BTP.map(sectionDeLAgent)

/** Agent d'une section du tableau de bord ; null pour toute autre section. */
export function agentDeLaSection(section: string): AgentBtp | null {
  return AGENTS_BTP.find((agent) => sectionDeLAgent(agent) === section) ?? null
}

/** Langue des agents : celle du tableau de bord. */
export type LangueAgentBtp = 'fr' | 'pt'
