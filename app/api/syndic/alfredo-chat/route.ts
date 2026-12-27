// app/api/syndic/alfredo-chat/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createServerSupabaseClient } from '@/lib/supabase-server-component'
import { supabaseAdmin } from '@/lib/supabase-server'
import { isSyndicRole, resolveCabinetId } from '@/lib/auth-helpers'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { callClaudeWithRetry } from '@/lib/claude'
import { GROQ_MODEL_PRIMARY } from '@/lib/constants'
import { traceAgent } from '@/lib/langfuse'
import { buildAlfredoSystemPromptFR } from '@/lib/syndic/prompts/alfredo/system-prompt-fr'
import { buildAlfredoSystemPromptPT } from '@/lib/syndic/prompts/alfredo/system-prompt-pt'
import { sanitizeContextForLLM, resolveSanitizedToken } from '@/lib/ai/sanitize-context'
import { searchEmails, regenerateDraft, bulkAction, summarizeInbox } from '@/lib/syndic/alfredo-chat-tools'
import { sousRoleSyndic } from '@/lib/syndic/sous-role'
import type { SyndicRole, Locale } from '@/lib/syndic/agent-types'
import type { AlfredoChatContext } from '@/lib/syndic/prompts/alfredo/system-prompt-fr'
import { fournisseurDeLigne } from '@/lib/email-agent/fournisseurs'

const BodySchema = z.object({
  conversation_id: z.string().uuid().optional(),
  message: z.string().min(1).max(4000),
  // Renommé `history` → `conversation_history` pour aligner avec le hook frontend
  // `useAgentStream` (cf. components/syndic-dashboard/agents-ia/hooks/useAgentStream.ts).
  // Un alias `history` reste accepté pour ne pas casser d'éventuels clients existants.
  // Rôles user et assistant seulement, 30 messages de 10 000 caractères au plus, comme comptable-ai et copro-ai : un
  // rôle system venu du client pouvait rejoindre le prompt système (versMessagesClaude, lib/claude.ts), et un
  // historique sans borne gonflait le coût du modèle (test d'intrusion du 18/12/2026, F15).
  conversation_history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(10000),
      }),
    )
    .max(30)
    .optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(10000),
      }),
    )
    .max(30)
    .optional(),
  locale: z.enum(['fr', 'pt']).optional(),
  syndic_context: z.record(z.string(), z.unknown()).optional(),
})

// ── Tool dispatch helpers ─────────────────────────────────────────────────────

function extractToolCall(
  text: string,
): { name: string; args: Record<string, unknown> } | null {
  const re = /##TOOL##\s*(\{[\s\S]*?\})\s*##/
  const match = text.match(re)
  if (!match) return null
  try {
    const parsed = JSON.parse(match[1]) as { name?: string; args?: Record<string, unknown> }
    if (typeof parsed.name === 'string') {
      return { name: parsed.name, args: parsed.args ?? {} }
    }
  } catch {
    return null
  }
  return null
}

async function executeChatTool(
  toolName: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  args: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  cabinetId: string,
  syndicRole: SyndicRole,
  locale: Locale,
  userId: string,
  conversationId?: string,
): Promise<unknown> {
  switch (toolName) {
    case 'search_emails':
      return searchEmails(client, cabinetId, args)
    case 'regenerate_draft':
      return regenerateDraft(client, cabinetId, { ...args, syndicRole, locale, userId, conversationId })
    case 'bulk_action':
      return bulkAction(client, cabinetId, { ...args, syndicRole, locale, userId, conversationId })
    case 'summarize_inbox':
      return summarizeInbox(client, cabinetId, args)
    default:
      return { error: `unknown_tool: ${toolName}` }
  }
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const ip = getClientIP(req)
  const allowed = await checkRateLimit(`alfredo-chat:${ip}`, 30, 60_000)
  if (!allowed) return rateLimitResponse()

  const supabase = await createServerSupabaseClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!isSyndicRole(user)) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  // Résolution du cabinet — un team_member voit l'inbox du cabinet, pas la sienne.
  // Phase 3a : le tool dispatch reçoit maintenant `cabinetId` + `supabaseAdmin`
  // (la RLS de syndic_emails_analysed est strictement `syndic_id = auth.uid()`
  // donc un team_member ne pourrait pas accéder via le client RLS — bypass
  // via service_role est nécessaire jusqu'à extension RLS Phase 5).
  const cabinetId = await resolveCabinetId(user, supabaseAdmin)
  if (!cabinetId) return NextResponse.json({ error: 'Cabinet non résolu' }, { status: 403 })

  const body = await req.json().catch(() => null)
  const parsed = BodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_body', details: parsed.error.issues },
      { status: 400 },
    )
  }

  const locale = (parsed.data.locale ?? 'fr') as Locale

  // supabaseAdmin (service_role) car les RLS sur syndic_emails_analysed et
  // syndic_oauth_tokens sont strictement `syndic_id = auth.uid()` (≠ team_members).
  const { data: countsData } = await supabaseAdmin
    .from('syndic_emails_analysed')
    .select('draft_status')
    .eq('syndic_id', cabinetId)
    .limit(1000)

  const counts = (countsData ?? []) as Array<{ draft_status: string }>
  const pending = counts.filter((c) => c.draft_status === 'pending_review').length

  const { data: gmailToken } = await supabaseAdmin
    .from('syndic_oauth_tokens')
    .select('syndic_id, provider, access_token')
    .eq('syndic_id', cabinetId)
    .maybeSingle()

  // Sous-rôle tiré d'app_metadata, que seul le serveur écrit (lib/syndic/sous-role.ts) : il décide des actions de masse
  // et des sources financières. user_metadata, que chaque compte réécrit lui-même, n'y entre plus (F4).
  const userRole = sousRoleSyndic(user)

  const promptCtx: AlfredoChatContext = {
    role: userRole,
    inbox_pending_count: pending,
    inbox_total_count: counts.length,
    // Une ligne sans access_token = connexion commencée puis abandonnée (nonce seul).
    gmail_connected: !!gmailToken?.access_token,
    boite_fournisseur: gmailToken?.access_token ? fournisseurDeLigne(gmailToken.provider)?.nom ?? null : null,
  }

  const { sanitized: sanitizedCtx, tokenMap } = sanitizeContextForLLM(promptCtx)
  const systemPrompt =
    locale === 'pt'
      ? buildAlfredoSystemPromptPT(sanitizedCtx as AlfredoChatContext)
      : buildAlfredoSystemPromptFR(sanitizedCtx as AlfredoChatContext)

  const messages = [
    { role: 'system' as const, content: systemPrompt },
    // 20 derniers messages au plus, comme copro-ai (F15).
    ...(parsed.data.conversation_history ?? parsed.data.history ?? []).slice(-20),
    { role: 'user' as const, content: parsed.data.message },
  ]

  try {
    const groqResponse = await traceAgent(
      {
        agent_id: 'alfredo',
        user_id: user.id,
        conversation_id: parsed.data.conversation_id,
        prompt: parsed.data.message,
      },
      () =>
        callClaudeWithRetry({
          model: GROQ_MODEL_PRIMARY, // modèle du secours Groq
          messages,
          temperature: 0.4,
          max_tokens: 1500,
        }),
    )
    const rawContent = groqResponse.choices?.[0]?.message?.content ?? ''

    // Check if the LLM wants to invoke a tool
    const toolCall = extractToolCall(rawContent)
    if (toolCall) {
      let toolResult: unknown
      try {
        toolResult = await executeChatTool(
          toolCall.name,
          toolCall.args,
          supabaseAdmin, // service_role bypass RLS — voir commentaire Phase 3a
          cabinetId,
          userRole,
          locale,
          user.id, // Phase 4 — audit RGPD : qui (team_member) a déclenché
          parsed.data.conversation_id,
        )
      } catch (toolErr) {
        logger.error('alfredo-chat tool execution error', {
          tool: toolCall.name,
          error: toolErr instanceof Error ? toolErr.message : String(toolErr),
          user_id: user.id,
        })
        toolResult = { error: 'tool_execution_failed' }
      }

      // Second Groq turn — reformulate the tool result for the user
      const followUpMessages = [
        ...messages,
        { role: 'assistant' as const, content: rawContent },
        {
          role: 'system' as const,
          content: `Résultat de l'outil ${toolCall.name} :\n\n${JSON.stringify(toolResult, null, 2)}\n\nReformule cette information pour l'utilisateur en ${locale === 'pt' ? 'portugais européen' : 'français'}. Sois concis et professionnel.`,
        },
      ]

      const followUpResponse = await callClaudeWithRetry({
        model: GROQ_MODEL_PRIMARY, // modèle du secours Groq
        messages: followUpMessages,
        temperature: 0.4,
        max_tokens: 1500,
      })

      const followUpContent = followUpResponse.choices?.[0]?.message?.content ?? rawContent
      const resolvedFinal = resolveSanitizedToken(followUpContent, tokenMap) ?? followUpContent
      return NextResponse.json({ content: resolvedFinal, tool_used: toolCall.name, modele: followUpResponse.model ?? null })
    }

    // No tool — return direct response
    const resolvedContent = resolveSanitizedToken(rawContent, tokenMap) ?? rawContent
    return NextResponse.json({ content: resolvedContent, modele: groqResponse.model ?? null })
  } catch (err) {
    logger.error('alfredo-chat groq error', {
      error: err instanceof Error ? err.message : String(err),
      user_id: user.id,
    })
    return NextResponse.json({ error: 'agent_error' }, { status: 502 })
  }
}
