import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { getAuthUser, getUserRole } from '@/lib/auth-helpers'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { appelerIA } from '@/lib/ai/relais'
import type { GroqResponse } from '@/lib/groq'
import { logger } from '@/lib/logger'
import { traceAgent } from '@/lib/langfuse'
import { supabaseAdmin } from '@/lib/supabase-server'
import { sanitizeContextForLLM, resolveSanitizedToken } from '@/lib/ai/sanitize-context'
import { lirePerimetreBtp } from '@/lib/btp/perimetre-compte'
import { estRoleDeTerrain } from '@/lib/permissions'
import { AGENTS_BTP, type LangueAgentBtp } from '@/lib/btp/agents/agents'
import { extraireAction } from '@/lib/btp/agents/reponse'
import { lireContexteAgentBtp } from '@/lib/btp/agents/lecture-contexte'
import { lectureDesContas } from '@/lib/btp/contas-obra-serveur'
import { construirePromptAgentBtp, dateDuJour, repondSurLesObrasPt } from '@/lib/btp/agents/prompts'
import { agendaPourFixy } from '@/lib/btp/agenda-serveur'
import { GROQ_MODEL_PRIMARY } from '@/lib/constants'
import { LEMBRETE_OBRAS_COM_TAXA_PT } from '@/lib/droit-travaux-pt'

export const maxDuration = 30

// ── Agents IA du logiciel BTP (rubrique « Agents IA » du menu) ──────────────
// Fixy, Max Expert, Léa, Alfredo, Tempo : mêmes agents que le syndic v54, pour une société du bâtiment.
// Modèle : celui des routes artisan / BTP (.claude/rules/ai-agents.md) — Groq, puis relais par Workers AI
// (lib/ai/relais.ts) ; ni Claude ni Cerebras, sous-traitants non déclarés pour ces données (le syndic, lui, est sur
// Claude : passer le BTP sur Claude est une décision de Frédéric). Contexte lu en base selon les droits du compte
// (lib/btp/agents/lecture-contexte.ts), données personnelles masquées avant l'envoi. Aucune écriture ici : l'action
// de Fixy (créer un chantier) est renvoyée au navigateur, qui ne l'exécute qu'après « Confirmer ».

const corpsSchema = z.object({
  agent: z.enum(AGENTS_BTP),
  message: z.string().trim().min(1).max(4000),
  locale: z.enum(['fr', 'pt']).optional(),
  conversation_history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(10_000) }))
    .max(60)
    .optional(),
})

/** Rôles qui ouvrent le tableau de bord d'une société BTP (super_admin : démonstration, sur son propre compte). */
const ROLES_AUTORISES = new Set(['pro_societe', 'super_admin'])

const MESSAGES = {
  fr: {
    corps: 'Demande invalide',
    refus: 'Accès refusé',
    terrain: 'Les agents IA ne sont pas ouverts aux comptes de terrain.',
    perimetre: 'Vos droits n’ont pas pu être lus. Réessayez dans un instant.',
    interne: 'Une erreur interne est survenue',
    surcharge: '⚠️ Le service IA est momentanément indisponible. Réessayez dans quelques secondes.',
    vide: 'Je n’ai pas pu générer de réponse. Réessayez.',
    actionSeule: '📋 Chantier préparé. Vérifiez les détails ci-dessous avant de confirmer.',
  },
  pt: {
    corps: 'Pedido inválido',
    refus: 'Acesso recusado',
    terrain: 'Os agentes IA não estão disponíveis para as contas do pessoal de obra.',
    perimetre: 'Não foi possível ler as suas permissões. Tente novamente dentro de instantes.',
    interne: 'Ocorreu um erro interno',
    surcharge: '⚠️ O serviço IA está temporariamente indisponível. Tente novamente dentro de alguns segundos.',
    vide: 'Não consegui gerar uma resposta. Tente novamente.',
    actionSeule: '📋 Obra preparada. Verifique os detalhes abaixo antes de confirmar.',
  },
} as const

export async function POST(request: NextRequest) {
  // Corps lu d'abord : la langue des messages d'erreur en dépend.
  const lecture = await request.json().then(
    (corps: unknown) => ({ ok: true as const, corps }),
    () => ({ ok: false as const, corps: null }),
  )
  const brut = lecture.corps as { locale?: unknown } | null
  const langue: LangueAgentBtp = brut?.locale === 'pt' ? 'pt' : 'fr'
  const m = MESSAGES[langue]

  try {
    if (!(await checkRateLimit(`btp_agent_${getClientIP(request)}`, 30, 60_000))) return rateLimitResponse()

    const user = await getAuthUser(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!ROLES_AUTORISES.has(getUserRole(user))) return NextResponse.json({ error: m.refus }, { status: 403 })

    const analyse = lecture.ok ? corpsSchema.safeParse(lecture.corps) : null
    if (!analyse?.success) return NextResponse.json({ error: m.corps }, { status: 400 })
    const { agent, message } = analyse.data
    const historique = (analyse.data.conversation_history ?? [])
      .filter((h) => h.content.trim())
      .slice(-20)
      .map((h) => ({ role: h.role, content: h.content.slice(0, 3000) }))

    const perimetre = await lirePerimetreBtp(user, supabaseAdmin)
    if (perimetre.illisible) return NextResponse.json({ error: m.perimetre }, { status: 503 })
    // Ouvrier, chef de chantier, conducteur de travaux : ni le menu ni la bulle Fixy ne leur sont ouverts.
    if (estRoleDeTerrain(perimetre.roleEquipe)) return NextResponse.json({ error: m.terrain }, { status: 403 })

    const aujourdhui = dateDuJour(langue)
    const nom = user.user_metadata?.full_name ?? user.user_metadata?.name
    const contexte = await lireContexteAgentBtp({
      admin: supabaseAdmin,
      perimetre,
      agent,
      utilisateur: typeof nom === 'string' && nom.trim() ? nom.trim().slice(0, 80) : undefined,
      aujourdhui,
      // Contas d'obra dans les dépenses, comme les écrans (lib/btp/contas-obra.ts).
      contas: lectureDesContas(user, perimetre),
    })

    // Fixy : l'agenda de la société (réunions, rendez-vous sur place ou téléphoniques, réservations, débuts et fins de
    // chantier), si le compte voit l'agenda ; une lecture en échec laisse Fixy répondre sans (29/11/2026).
    if (agent === 'fixy') {
      try {
        const agenda = await agendaPourFixy(user, aujourdhui, langue === 'pt', perimetre)
        if (agenda) contexte.agenda = agenda
      } catch (err) {
        logger.warn('[btp-agent] agenda de la société illisible', { error: err instanceof Error ? err.message : String(err) })
      }
    }

    // Données personnelles masquées (e-mails, téléphones, IBAN, adresses) dans le contexte ET l'historique, avec la
    // même table : une réponse précédente, remise en clair pour l'utilisateur, revient dans l'historique.
    const { sanitized, tokenMap } = sanitizeContextForLLM({ contexte, historique, message })
    // Fixy, Max et Léa en portugais, comme l'assistant comptable (app/api/comptable-ai) : pas de petit modèle de repli, et 55 s
    // en tout, Groq compris, pour une réponse longue de Workers AI. Rappel des règles des travaux juste avant la question à Max
    // et à Léa, pas à Fixy : avec lui, un essai sur trois inventait le budget et les dates d'un chantier à créer (26/12/2026).
    const obrasPt = repondSurLesObrasPt(agent, langue)
    const question = obrasPt && agent !== 'fixy' ? `${LEMBRETE_OBRAS_COM_TAXA_PT}\n\n${sanitized.message}` : sanitized.message
    const messages = [
      { role: 'system' as const, content: construirePromptAgentBtp(agent, langue, sanitized.contexte, aujourdhui) },
      ...sanitized.historique,
      { role: 'user' as const, content: question },
    ]

    let reponseIA: GroqResponse
    try {
      reponseIA = await traceAgent(
        // Trace sans texte : les questions et les données portent des noms de clients et d'employés.
        { agent_id: `btp_${agent}`, user_id: user.id, metadonneesSeules: true, metadata: { agent, langue, historique: historique.length } },
        () => appelerIA(
          { messages, temperature: 0.3, max_tokens: 2500 },
          { contexte: `btp-agent-${agent}`, ...(obrasPt ? { fallbackModel: GROQ_MODEL_PRIMARY, budgetMs: 55_000 } : {}) },
        ),
      )
    } catch (err) {
      logger.error('[btp-agent] IA injoignable', { agent, error: err instanceof Error ? err.message : String(err) })
      // Même forme que les agents syndic : le navigateur affiche son message d'erreur, rien n'entre dans l'historique.
      return NextResponse.json({ response: m.surcharge, fallback: true, error: 'llm_unreachable' })
    }

    const brute = reponseIA.choices?.[0]?.message?.content ?? ''
    const { texte, action } = extraireAction(brute, agent === 'fixy' && contexte.peutCreerChantier, tokenMap)
    let reponse = resolveSanitizedToken(texte, tokenMap) ?? texte
    if (!reponse) reponse = action ? m.actionSeule : m.vide

    // Ni fournisseur ni modèle dans la réponse (aucun détail interne au client).
    return NextResponse.json({ response: reponse, action })
  } catch (err) {
    logger.error('[btp-agent] erreur', { error: err instanceof Error ? err.message : String(err) })
    return NextResponse.json({ error: m.interne }, { status: 500 })
  }
}
