// décision du 18/12/2026 : ordres du module judiciaire écartés
import { NextResponse, type NextRequest } from 'next/server'
import { getAuthUser, getUserRole, isSyndicRole, resolveCabinetId } from '@/lib/auth-helpers'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import type { GroqResponse } from '@/lib/groq'
import { callClaudeWithRetry, hasAnthropicKey } from '@/lib/claude'
import { logger } from '@/lib/logger'
import { traceAgent } from '@/lib/langfuse'
import { buildFixySystemPromptFR, type FixyPromptContext } from '@/lib/syndic/prompts/fixy/system-prompt-fr'
import { buildFixySystemPromptPT } from '@/lib/syndic/prompts/fixy/system-prompt-pt'
import { supabaseAdmin } from '@/lib/supabase-server'
import { sanitizeContextForLLM, resolveSanitizedToken } from '@/lib/ai/sanitize-context'
import { ROLE_PAGES, SYNDIC_MODULES } from '@/components/syndic-dashboard/config'
import { getSecret } from '@/lib/env'
import { echapperLike } from '@/lib/crm/serveur'
import { estMissionDuModule } from '@/lib/syndic/ordres-module-judiciaire'

export const maxDuration = 30

// ── Fixy — Assistant Expert Syndic Vitfix Pro ────────────────────────────────
// Modèle : Claude Sonnet 5.5 (lib/claude.ts), secours Groq
// Capacités : contexte complet cabinet + actions directes + mémoire + multi-rôles

// ── Résolution dynamique des pages accessibles par rôle + locale ────────────
// La source de vérité est `ROLE_PAGES` (composants/syndic-dashboard/config.ts).
// On filtre par locale pour ne pas exposer à Fixy des pages FR-only quand il
// répond en PT (et inversement). Les modules sans champ `locale` sont bilingues.
const MODULE_LOCALE = new Map<string, 'fr' | 'pt' | undefined>(
  SYNDIC_MODULES.map(m => [m.key, (m as { locale?: 'fr' | 'pt' }).locale]),
)

function getPagesForRoleAndLocale(role: string, locale: 'fr' | 'pt'): string[] {
  const allowed = ROLE_PAGES[role] || ROLE_PAGES['syndic']
  return allowed.filter(p => {
    const moduleLocale = MODULE_LOCALE.get(p)
    return !moduleLocale || moduleLocale === locale
  })
}

// Labels et contexte par rôle. `pages` est ignoré ici (résolu dynamiquement
// par getPagesForRoleAndLocale au moment de la requête) — conservé pour le
// typage et la rétrocompatibilité du shape FixyPromptContext.
const ROLE_CONFIGS: Record<string, { name: string; emoji: string; expertise: string; pages: string[]; actions: string[] }> = {
  syndic: {
    name: 'Administrateur Cabinet',
    emoji: '🏢',
    expertise: 'Administration complète du cabinet, gestion financière, juridique, équipe, artisans, copropriétaires',
    pages: ['missions', 'alertes', 'coproprios', 'reglementaire', 'rapport', 'immeubles', 'artisans', 'planning', 'documents', 'emails', 'parametres', 'facturation', 'equipe', 'comptabilite_tech'],
    actions: ['create_mission', 'navigate', 'create_alert', 'update_mission', 'send_message', 'create_document', 'create_event'],
  },
  syndic_admin: {
    name: 'Administrateur Cabinet',
    emoji: '👑',
    expertise: 'Administration complète du cabinet, gestion financière, juridique, équipe, artisans, copropriétaires',
    pages: ['missions', 'alertes', 'coproprios', 'reglementaire', 'rapport', 'immeubles', 'artisans', 'planning', 'documents', 'emails', 'parametres', 'facturation', 'equipe'],
    actions: ['create_mission', 'navigate', 'create_alert', 'update_mission', 'send_message', 'create_document', 'create_event'],
  },
  syndic_tech: {
    name: 'Gestionnaire Technique',
    emoji: '🔧',
    expertise: 'Interventions techniques, artisans, missions, suivi travaux, comptabilité technique, analyse devis/factures, facturation, copropriétaires, immeubles, emails, proof of work',
    pages: ['accueil', 'immeubles', 'coproprios', 'artisans', 'missions', 'docs_interventions', 'comptabilite_tech', 'analyse_devis', 'facturation', 'planning', 'alertes', 'emails'],
    actions: ['create_mission', 'navigate', 'update_mission', 'send_message', 'create_alert', 'create_event'],
  },
  syndic_secretaire: {
    name: 'Secrétaire',
    emoji: '📋',
    expertise: 'Correspondances, emails, copropriétaires, convocations AG, documents administratifs, accueil',
    pages: ['coproprios', 'emails', 'documents', 'planning', 'alertes', 'missions'],
    actions: ['navigate', 'create_document', 'send_message', 'create_alert', 'create_event'],
  },
  syndic_gestionnaire: {
    name: 'Gestionnaire Copropriété',
    emoji: '🏘️',
    expertise: 'Gestion copropriétés, immeubles, réglementaire, assemblées générales, contentieux, artisans, facturation, emails copropriétaires',
    pages: ['immeubles', 'coproprios', 'artisans', 'missions', 'planning', 'reglementaire', 'alertes', 'documents', 'facturation', 'emails'],
    actions: ['create_mission', 'navigate', 'create_alert', 'create_document', 'send_message', 'create_event'],
  },
  syndic_comptable: {
    name: 'Comptable',
    emoji: '💶',
    expertise: 'Comptabilité syndic, budgets prévisionnels, appels de charges, factures, rapports financiers, impayés',
    pages: ['facturation', 'rapport', 'documents', 'immeubles'],
    actions: ['navigate', 'create_document'],
  },
}

interface ImmeubleSummary { nom: string; ville: string; nbLots: number; budgetAnnuel?: number; depensesAnnee?: number; pctBudget: number | string }
interface ArtisanSummary { nom: string; metier?: string; statut: string; rcProValide: boolean; rcProExpiration?: string; note: number; vitfixCertifie?: boolean; email?: string; artisan_user_id?: string }
interface MissionSummary { id?: string; priorite?: string; immeuble: string; artisan: string; type: string; description: string; statut: string; dateIntervention?: string; montantDevis?: number }
interface AlerteSummary { urgence?: string; message: string }
interface EcheanceSummary { immeuble: string; label: string; dateEcheance: string }
interface DocumentSummary { type: string; nom: string; immeuble?: string; date: string }

// ── Tool helpers — search_dossier + find_email_thread ────────────────────────

export interface SearchDossierResult {
  coproprios: Array<{ id: string; nom?: string; immeuble?: string }>
  missions: Array<{ id: string; immeuble: string; type: string; description: string; statut: string }>
  signalements: Array<{ id: string; immeuble_nom?: string; type_intervention?: string; statut?: string }>
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- supabase client polymorphe
export async function execSearchDossier(client: any, cabinetId: string | null, query: string): Promise<SearchDossierResult> {
  const trimmed = query.trim()
  if (!trimmed || !cabinetId) {
    return { coproprios: [], missions: [], signalements: [] }
  }

  // Terme cherché tel quel : % et _ échappés, * retirée (echapperLike), puis motif entre guillemets doubles, \ et "
  // échappés, que PostgREST lit d'un seul tenant : une virgule ou une parenthèse du terme ne change plus le filtre .or().
  const motif = `%${echapperLike(trimmed)}%`
  const term = `"${motif.replace(/[\\"]/g, '\\$&')}"`

  const [coproRes, missionRes, signalRes] = await Promise.all([
    client
      .from('syndic_coproprios')
      .select('id, nom, immeuble')
      .eq('cabinet_id', cabinetId)
      .or(`nom.ilike.${term},immeuble.ilike.${term}`)
      .limit(10),
    client
      .from('syndic_missions')
      .select('id, immeuble, type, description, statut, demandeur_role')
      .eq('cabinet_id', cabinetId)
      .or(`immeuble.ilike.${term},description.ilike.${term},type.ilike.${term}`)
      .limit(50),
    client
      .from('syndic_signalements')
      .select('id, immeuble_nom, type_intervention, statut')
      .eq('cabinet_id', cabinetId)
      .or(`immeuble_nom.ilike.${term},type_intervention.ilike.${term}`)
      .limit(10),
  ])

  // Les ordres du module judiciaire sont écartés après lecture, jamais dans la chaîne or() ci-dessus : elle contient
  // le texte du modèle. La marque n'est pas rendue au modèle.
  const missions = ((missionRes.data ?? []) as Array<SearchDossierResult['missions'][number] & { demandeur_role?: string | null }>)
    .filter((m) => !estMissionDuModule(m))
    .slice(0, 10)
    .map(({ id, immeuble, type, description, statut }) => ({ id, immeuble, type, description, statut }))

  return {
    coproprios: coproRes.data ?? [],
    missions,
    signalements: signalRes.data ?? [],
  }
}

export interface FindEmailThreadResult {
  emails: Array<{ id: string; from_email?: string; subject?: string; received_at?: string; resume_ia?: string; statut?: string }>
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- supabase client polymorphe
export async function execFindEmailThread(client: any, syndicId: string, criteria: { email?: string; subject?: string }): Promise<FindEmailThreadResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- builder Supabase chainable
  let q: any = client
    .from('syndic_emails_analysed')
    .select('id, from_email, subject, received_at, resume_ia, statut')
    .eq('syndic_id', syndicId)
    .order('received_at', { ascending: false })
    .limit(20)

  if (criteria.email) q = q.ilike('from_email', `%${criteria.email}%`)
  if (criteria.subject) q = q.ilike('subject', `%${criteria.subject}%`)

  const { data } = await q
  return { emails: data ?? [] }
}

// ── Fallback sans API Groq ────────────────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Syndic context from frontend with dynamic shape
function generateFallback(message: string, ctx: Record<string, any>, userRole: string, locale?: string): string {
  const msg = message.toLowerCase()
  const stats = ctx.stats || {}
  const roleConfig = ROLE_CONFIGS[userRole] || ROLE_CONFIGS['syndic']
  const fmtLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'

  if (msg.includes('alerta') || msg.includes('alerte') || msg.includes('urgent')) {
    const alerts = (ctx.alertes as AlerteSummary[] || []).filter((a) => a.urgence === 'haute')
    if (alerts.length === 0) return locale === 'pt' ? '✅ **Nenhum alerta urgente** neste momento.' : '✅ **Aucune alerte urgente** en ce moment.'
    return `🔴 **${alerts.length} alerta(s) urgente(s):**\n\n${alerts.map((a) => `- ${a.message}`).join('\n')}`
  }

  if (msg.includes('budget') || msg.includes('orçamento') || msg.includes('dépense') || msg.includes('despesa') || msg.includes('finance') || msg.includes('finança')) {
    const pct = stats.totalBudget > 0 ? Math.round(stats.totalDepenses / stats.totalBudget * 100) : 0
    if (locale === 'pt') {
      return `💶 **Orçamento global**: ${stats.totalDepenses?.toLocaleString(fmtLocale)}€ / ${stats.totalBudget?.toLocaleString(fmtLocale)}€ (**${pct}% utilizado**)\n\n${pct > 80 ? '⚠️ Atenção: orçamento quase esgotado.' : '✅ Orçamento dentro dos limites.'}`
    }
    return `💶 **Budget global** : ${stats.totalDepenses?.toLocaleString(fmtLocale)}€ / ${stats.totalBudget?.toLocaleString(fmtLocale)}€ (**${pct}% consommé**)\n\n${pct > 80 ? '⚠️ Attention : budget proche de l\'épuisement.' : '✅ Budget dans les limites.'}`
  }

  if (msg.includes('mission') || msg.includes('missão') || msg.includes('missões')) {
    if (locale === 'pt') {
      return `📋 **Missões**: ${ctx.missions?.length || 0} no total — ${stats.missionsUrgentes || 0} urgentes.\n\n${(ctx.missions as MissionSummary[] || []).slice(0, 3).map((m) => `- **${m.priorite?.toUpperCase()}** — ${m.immeuble} → ${m.artisan}: ${m.description}`).join('\n')}`
    }
    return `📋 **Missions** : ${ctx.missions?.length || 0} au total — ${stats.missionsUrgentes || 0} urgentes.\n\n${(ctx.missions as MissionSummary[] || []).slice(0, 3).map((m) => `- **${m.priorite?.toUpperCase()}** — ${m.immeuble} → ${m.artisan} : ${m.description}`).join('\n')}`
  }

  if (msg.includes('artisan') || msg.includes('profissional') || msg.includes('rc pro')) {
    const expired = (ctx.artisans as ArtisanSummary[] || []).filter((a) => !a.rcProValide)
    if (locale === 'pt') {
      return expired.length > 0
        ? `⚠️ **${expired.length} profissional(ais) com RC Pro expirado:**\n\n${expired.map((a) => `- **${a.nom}** (${a.metier})`).join('\n')}\n\n📌 Ação necessária: suspender até renovação.`
        : `✅ Todos os profissionais têm **RC Pro válido**.`
    }
    return expired.length > 0
      ? `⚠️ **${expired.length} artisan(s) avec RC Pro expirée :**\n\n${expired.map((a) => `- **${a.nom}** (${a.metier})`).join('\n')}\n\n📌 Action requise : suspendre jusqu'au renouvellement.`
      : `✅ Tous les artisans ont une **RC Pro valide**.`
  }

  if (locale === 'pt') {
    return `🤖 **Fixy ${roleConfig.emoji} — ${roleConfig.name}**\n\nSou o seu assistente IA Vitfix Pro. Configure a chave GROQ_API_KEY para ativar a IA completa.\n\nPosso ajudá-lo com:\n- As suas missões e profissionais\n- Os seus orçamentos e alertas\n- Redação de correspondência\n- Regulamentação de condomínio`
  }
  return `🤖 **Fixy ${roleConfig.emoji} — ${roleConfig.name}**\n\nJe suis votre assistant IA Vitfix Pro. Configurez la clé GROQ_API_KEY pour activer l'IA complète.\n\nJe peux vous aider sur :\n- Vos missions et artisans\n- Vos budgets et alertes\n- La rédaction de courriers\n- La réglementation copropriété`
}

// ── Route principale ──────────────────────────────────────────────────────────
export async function POST(request: NextRequest) {
  // Corps lu avant toute autre étape : la langue de la requête doit être connue
  // avant le secret, la limite de débit et l'authentification, qui peuvent
  // lever, pour que les erreurs 400 et 500 soient dans cette langue. La lecture
  // n'a pas d'effet de bord : ces contrôles gardent leur ordre et leurs réponses
  // (429, 401). Un corps illisible garde le défaut de la route ('fr') ; son
  // erreur est relevée plus bas, à la place de l'ancienne lecture.
  const lecture = await request.json().then(
    (corps) => ({ ok: true as const, corps }),
    (erreur: unknown) => ({ ok: false as const, erreur }),
  )
  const resolvedLocale: 'fr' | 'pt' = lecture.ok && lecture.corps?.locale === 'pt' ? 'pt' : 'fr'
  try {
    const GROQ_API_KEY = await getSecret('GROQ_API_KEY')

    const ip = getClientIP(request)
    if (!(await checkRateLimit(ip, 40, 60_000))) {
      return rateLimitResponse()
    }

    const user = await getAuthUser(request)
    if (!user || !isSyndicRole(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const userRole = getUserRole(user) || 'syndic'

    if (!lecture.ok) throw lecture.erreur
    const body = lecture.corps
    const { message, syndic_context: clientContext = {}, conversation_history = [] } = body

    if (!message?.trim()) {
      return NextResponse.json(
        { error: resolvedLocale === 'pt' ? 'mensagem obrigatória' : 'message requis' },
        { status: 400 },
      )
    }

    // Hydrater le contexte depuis la DB (le client envoie souvent un objet vide ou partiel)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- contexte dynamique mixte
    let syndic_context: Record<string, any> = clientContext
    try {
      const { loadFixyContext } = await import('@/lib/syndic/fixy-context-loader')
      const hydrated = await loadFixyContext(supabaseAdmin, user)
      // Le client peut surcharger l'hydratation si conflit (ex : vue en cours)
      syndic_context = { ...hydrated, ...clientContext }
    } catch (err) {
      console.warn('[fixy] context hydration failed, using client context only:', err)
    }

    // Ajouter le rôle dans le contexte
    syndic_context.user_role = userRole
    syndic_context.user_name = user.user_metadata?.full_name || user.email

    // Limiter l'historique (max 60 messages pour garder plus de contexte)
    const limitedHistory = Array.isArray(conversation_history) ? conversation_history.slice(-60) : []

    if (!GROQ_API_KEY && !(await hasAnthropicKey())) {
      return NextResponse.json({
        response: generateFallback(message, syndic_context, userRole, resolvedLocale),
        fallback: true,
      })
    }

    // Pré-calculer les données de date (partagées entre FR et PT)
    const now = new Date()
    const fmtLocale = resolvedLocale === 'pt' ? 'pt-PT' : 'fr-FR'
    const today = now.toLocaleDateString(fmtLocale, {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    })
    const todayISO = now.toISOString().split('T')[0]
    const joursNoms = resolvedLocale === 'pt'
      ? ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
      : ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
    const dateMapping: string[] = []
    if (resolvedLocale === 'pt') {
      dateMapping.push(`  - "hoje" = ${todayISO} (${joursNoms[now.getDay()]})`)
      const amanha = new Date(now); amanha.setDate(amanha.getDate() + 1)
      dateMapping.push(`  - "amanhã" = ${amanha.toISOString().split('T')[0]} (${joursNoms[amanha.getDay()]})`)
    } else {
      dateMapping.push(`  - "aujourd'hui" = ${todayISO} (${joursNoms[now.getDay()]})`)
      const demain = new Date(now); demain.setDate(demain.getDate() + 1)
      dateMapping.push(`  - "demain" = ${demain.toISOString().split('T')[0]} (${joursNoms[demain.getDay()]})`)
    }
    for (let i = 1; i <= 7; i++) {
      const d = new Date(now); d.setDate(d.getDate() + i)
      dateMapping.push(`  - "${joursNoms[d.getDay()]}" = ${d.toISOString().split('T')[0]}`)
    }
    const nextWeekMonday = new Date(now)
    const dayOfWeek = nextWeekMonday.getDay()
    const daysUntilNextMonday = dayOfWeek === 0 ? 1 : dayOfWeek === 1 ? 7 : 8 - dayOfWeek
    nextWeekMonday.setDate(nextWeekMonday.getDate() + daysUntilNextMonday)
    if (resolvedLocale === 'pt') {
      dateMapping.push(`  - "próxima semana" = segunda-feira ${nextWeekMonday.toISOString().split('T')[0]}`)
    } else {
      dateMapping.push(`  - "semaine prochaine" = lundi ${nextWeekMonday.toISOString().split('T')[0]}`)
    }

    // Résoudre les pages dynamiquement (ROLE_PAGES × locale × rôle) plutôt que
    // la liste figée de ROLE_CONFIGS — Fixy connaît ainsi les ~85 modules réels
    // du dashboard, filtrés par locale.
    const baseRoleConfig = ROLE_CONFIGS[userRole] || ROLE_CONFIGS['syndic']
    const dynamicPages = getPagesForRoleAndLocale(userRole, resolvedLocale)
    const roleConfig = { ...baseRoleConfig, pages: dynamicPages }

    // Assembler le FixyPromptContext pour les nouvelles fonctions
    const promptCtx: FixyPromptContext = {
      role: userRole as FixyPromptContext['role'],
      cabinet: syndic_context.cabinet,
      immeubles: syndic_context.immeubles,
      artisans: syndic_context.artisans,
      missions: syndic_context.missions,
      alertes: syndic_context.alertes,
      echeances: syndic_context.echeances,
      documents: syndic_context.documents,
      stats: syndic_context.stats,
      coproprios_count: syndic_context.coproprios_count,
      user_name: syndic_context.user_name,
      date: today,
      dateISO: todayISO,
      dateMappingStr: dateMapping.join('\n'),
      roleConfig,
    }

    // Rôle ramené à user ou assistant (test d'intrusion du 18/12/2026, F15) : un message « system » de l'historique,
    // placé avant le premier tour, rejoindrait sinon le prompt système (versMessagesClaude, lib/claude).
    const historiqueBrut = limitedHistory
      .filter((m: { role?: string; content?: string }) => m.role && m.content)
      .map((m: { role: string; content: string }) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).substring(0, 3000) }))

    // Masquer les PII avant envoi au LLM (emails, téléphones, IBAN, adresses) : contexte ET historique,
    // avec la même table de jetons — la réponse précédente, démasquée pour l'utilisateur, revient dans l'historique.
    const { sanitized, tokenMap } = sanitizeContextForLLM({ ctx: promptCtx, historique: historiqueBrut })
    const sanitizedCtx = sanitized.ctx
    const historyMessages = sanitized.historique

    const systemPrompt = resolvedLocale === 'pt'
      ? buildFixySystemPromptPT(sanitizedCtx)
      : buildFixySystemPromptFR(sanitizedCtx)

    const messages = [
      { role: 'system', content: systemPrompt },
      ...historyMessages,
      { role: 'user', content: message },
    ]

    let groqData: GroqResponse
    try {
      groqData = await traceAgent(
        {
          agent_id: 'fixy',
          user_id: user.id,
          conversation_id: body.conversation_id,
          prompt: message,
        },
        () => callClaudeWithRetry({
          messages,
          temperature: 0.25,
          max_tokens: 4000,
        }, { apiKey: GROQ_API_KEY, maxRetries: 2, disableCerebrasFallback: true }),
      )
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err)
      logger.error('Groq Fixy error:', { error: errMsg })
      // Différencier "clé manquante" (déjà géré ligne 247) du vrai échec LLM :
      // ici la clé est présente mais l'appel a échoué (429, timeout, etc.).
      const errorMessage = resolvedLocale === 'pt'
        ? `⚠️ O serviço IA está temporariamente sobrecarregado. Tente novamente dentro de alguns segundos.\n\n_Detalhe técnico: ${errMsg.slice(0, 120)}_`
        : `⚠️ Le service IA est temporairement surchargé. Réessayez dans quelques secondes.\n\n_Détail technique : ${errMsg.slice(0, 120)}_`
      return NextResponse.json({
        response: errorMessage,
        fallback: true,
        error: 'llm_unreachable',
      })
    }
    let response: string = groqData.choices?.[0]?.message?.content || (resolvedLocale === 'pt' ? 'Não consegui gerar uma resposta. Tente novamente.' : 'Je n\'ai pas pu générer une réponse. Réessayez.')

    // ── Tool-calling loop — search_dossier + find_email_thread ───────────────
    // Si le LLM émet un ##TOOL##...## dans sa réponse, exécuter la query DB
    // puis réinjecter les résultats pour un second appel Groq.
    const toolMatch = response.match(/##TOOL##([\s\S]*?)##/)
    if (toolMatch) {
      try {
        const toolCall = JSON.parse(toolMatch[1]) as { name: string; args: Record<string, string> }
        const cabinetId = await resolveCabinetId(user, supabaseAdmin)
        let toolResult: string

        if (toolCall.name === 'search_dossier') {
          // Résoudre les tokens éventuels dans les args avant la query DB
          const resolvedQuery = resolveSanitizedToken(toolCall.args?.query ?? '', tokenMap) ?? toolCall.args?.query ?? ''
          const result = await execSearchDossier(supabaseAdmin, cabinetId, resolvedQuery)
          toolResult = JSON.stringify(result, null, 2)
        } else if (toolCall.name === 'find_email_thread') {
          // Résoudre les tokens dans email/subject avant la query DB
          const rawEmail = toolCall.args?.email
          const rawSubject = toolCall.args?.subject
          const resolvedEmail = rawEmail ? (resolveSanitizedToken(rawEmail, tokenMap) ?? rawEmail) : undefined
          const resolvedSubject = rawSubject ? (resolveSanitizedToken(rawSubject, tokenMap) ?? rawSubject) : undefined
          const result = await execFindEmailThread(supabaseAdmin, user.id, {
            email: resolvedEmail,
            subject: resolvedSubject,
          })
          toolResult = JSON.stringify(result, null, 2)
        } else {
          toolResult = JSON.stringify({ error: 'tool inconnu' })
        }

        // Second appel Groq avec les résultats du tool injectés
        const messagesWithToolResult = [
          ...messages,
          { role: 'assistant' as const, content: response },
          {
            role: 'user' as const,
            content: resolvedLocale === 'pt'
              ? `Resultados da ferramenta ${toolCall.name} :\n\`\`\`json\n${toolResult}\n\`\`\`\n\nUsa estes dados para responder à pergunta inicial, em português europeu.`
              : `Résultats du tool ${toolCall.name} :\n\`\`\`json\n${toolResult}\n\`\`\`\n\nUtilise ces données pour répondre à la question initiale.`,
          },
        ]
        try {
          const groqData2 = await callClaudeWithRetry({
            messages: messagesWithToolResult,
            temperature: 0.25,
            max_tokens: 4000,
          }, { apiKey: GROQ_API_KEY, maxRetries: 2, disableCerebrasFallback: true })
          const response2 = groqData2.choices?.[0]?.message?.content
          if (response2) {
            response = response2.replace(/##TOOL##[\s\S]*?##/g, '').trim()
          } else {
            response = response.replace(/##TOOL##[\s\S]*?##/g, '').trim()
          }
        } catch (err2) {
          logger.error('Groq Fixy tool-loop error:', err2)
          response = response.replace(/##TOOL##[\s\S]*?##/g, '').trim()
        }
      } catch {
        // Ignore les tool calls malformés, supprimer la balise de la réponse
        response = response.replace(/##TOOL##[\s\S]*?##/g, '').trim()
      }
    }

    // Extraire l'action si présente
    let action: Record<string, unknown> | null = null
    const actionMatch = response.match(/##ACTION##([\s\S]*?)##/)
    if (actionMatch) {
      try {
        action = JSON.parse(actionMatch[1])
        response = response.replace(/##ACTION##[\s\S]*?##/g, '').trim()
        // Si le LLM n'a renvoyé que l'action sans texte, fournir un message par défaut
        if (!response && action) {
          const actionLabels: Record<string, string> = resolvedLocale === 'pt' ? {
            create_mission: '📋 Missão preparada. Verifique os detalhes abaixo.',
            assign_mission: '📋 Missão atribuída preparada. Verifique os detalhes abaixo.',
            navigate: '🧭 A navegar...',
            create_alert: '🔔 Alerta preparado.',
            update_mission: '📝 Atualização de missão preparada.',
            send_message: '✉️ Mensagem preparada.',
            create_document: '📄 Documento preparado.',
            create_event: '📆 Marcação preparada. Verifique os detalhes abaixo.',
          } : {
            create_mission: '📋 Mission préparée. Vérifiez les détails ci-dessous.',
            assign_mission: '📋 Mission assignée préparée. Vérifiez les détails ci-dessous.',
            navigate: '🧭 Navigation en cours...',
            create_alert: '🔔 Alerte préparée.',
            update_mission: '📝 Mise à jour de mission préparée.',
            send_message: '✉️ Message préparé.',
            create_document: '📄 Document préparé.',
            create_event: '📆 Rendez-vous préparé. Vérifiez les détails ci-dessous.',
          }
          response = actionLabels[action.type as string] || (resolvedLocale === 'pt' ? '✅ Ação preparada. Verifique os detalhes abaixo.' : '✅ Action préparée. Vérifiez les détails ci-dessous.')
        }
      } catch {
        // Ignore les actions malformées
      }
    }

    // Résoudre les tokens PII dans la réponse finale (au cas où Groq les répercuterait)
    response = resolveSanitizedToken(response, tokenMap) ?? response

    // modele : modèle qui a réellement répondu (Claude, ou celui de Groq en secours).
    return NextResponse.json({ response, action, role: userRole, modele: groqData.model ?? null })

  } catch (err: unknown) {
    logger.error('[fixy-syndic] Error:', err)
    return NextResponse.json(
      { error: resolvedLocale === 'pt' ? 'Ocorreu um erro interno' : 'Une erreur interne est survenue' },
      { status: 500 },
    )
  }
}
