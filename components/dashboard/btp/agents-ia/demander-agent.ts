/**
 * Appel d'un agent IA BTP depuis le navigateur (POST /api/btp/agent), sur le modèle de `askAgentDetaille` du syndic
 * v54 : historique borné, texte de secours d'une IA injoignable traité comme une erreur (l'écran affiche alors son
 * message d'erreur, qui n'entre pas dans l'historique).
 */
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import type { AgentBtp, LangueAgentBtp } from '@/lib/btp/agents/agents'
import { normaliserActionFixyBtp, type ActionFixyBtp } from '@/lib/btp/agents/actions-fixy'

export interface MessageHistoriqueBtp {
  role: 'user' | 'assistant'
  content: string
}

/** Historique envoyé : 20 derniers messages, 3000 caractères chacun au plus (comme le syndic). */
const HISTORIQUE_MAX_MESSAGES = 20
const HISTORIQUE_MAX_CARACTERES = 3000

/** Tronque sans couper une paire de substitution UTF-16 (émoji) en deux. */
function tronquer(texte: string, max: number): string {
  if (texte.length <= max) return texte
  const coupe = texte.slice(0, max)
  return /[\uD800-\uDBFF]$/.test(coupe) ? coupe.slice(0, -1) : coupe
}

/** L'agent n'a pas répondu. `statut` : code du refus de la route, absent si c'est l'IA elle-même qui est injoignable. */
export class EchecAgentBtp extends Error {
  constructor(raison: string, readonly statut?: number) {
    super(`/api/btp/agent → ${raison}`)
  }
}

export async function demanderAgentBtp(
  agent: AgentBtp,
  message: string,
  langue: LangueAgentBtp,
  historique: readonly MessageHistoriqueBtp[] = [],
): Promise<{ texte: string; action: ActionFixyBtp | null }> {
  const conversationHistory = historique
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .slice(-HISTORIQUE_MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: tronquer(m.content, HISTORIQUE_MAX_CARACTERES) }))
  const corps = conversationHistory.length
    ? { agent, message, locale: langue, conversation_history: conversationHistory }
    : { agent, message, locale: langue }
  const res = await fetchAuthentifie('/api/btp/agent', { method: 'POST', body: JSON.stringify(corps) })
  if (!res.ok) throw new EchecAgentBtp(`HTTP ${res.status}`, res.status)
  const j = (await res.json()) as Record<string, unknown>
  if (j.fallback === true && typeof j.error === 'string') throw new EchecAgentBtp(j.error)
  const texte = typeof j.response === 'string' ? j.response : ''
  // Revérifiée ici aussi : seule une création de chantier exploitable donne une carte de confirmation.
  const recue = j.action && typeof j.action === 'object' ? (j.action as { type?: unknown; chantier?: unknown }) : null
  const action = agent === 'fixy' && recue?.chantier && typeof recue.chantier === 'object'
    ? normaliserActionFixyBtp({ ...(recue.chantier as Record<string, unknown>), type: recue.type })
    : null
  return { texte: texte || (langue === 'pt' ? 'Sem resposta.' : 'Pas de réponse.'), action }
}
