// app/api/administrateur-judiciaire/agent/route.ts
//
// Agents IA de la succursale Administrateur judiciaire (Fixy, Max, Léa, Tempo, Alfredo) sur Claude Sonnet 5.5.
// L'application est servie depuis la base locale du navigateur : le client envoie la question, l'historique
// de la conversation et un résumé de ses données (cf. construireContexteAgent). Décision du 18/12/2026 : les noms des
// personnes et des prestataires sont remplacés par des pseudonymes DANS LE NAVIGATEUR, avant l'envoi
// (lib/administrateur-judiciaire/ia/envoi-ia.ts) ; le serveur ne les voit plus, ne pseudonymise rien et ne rétablit
// aucun nom. Il contrôle le format (ia/format-pseudonymes.ts : marqueur de protocole, champs de nom du contexte), puis
// masque les autres données personnelles (téléphones, IBAN, adresses, e-mails) et les rétablit dans la réponse.
// IA par cabinet (décision du 18/12/2026) : après l'accès réservé au cabinet, les agents ne répondent qu'à un cabinet
// de la liste AJ_CABINETS_IA_TEXTE (lib/administrateur-judiciaire/autorisation-ia-serveur.ts), compte super
// administrateur compris. Sinon 403 ia_non_activee AVANT la lecture du corps : rien n'est lu, masqué, tracé ni envoyé.
import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { controlerAccesRouteAJ } from '@/lib/administrateur-judiciaire/acces-cabinet-serveur'
import { niveauxIAOuverts, refusIANonActivee } from '@/lib/administrateur-judiciaire/autorisation-ia-serveur'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { getSecret } from '@/lib/env'
import { callClaudeWithRetry, hasAnthropicKey } from '@/lib/claude'
import { traceAgent } from '@/lib/langfuse'
import { sanitizeContextForLLM, resolveSanitizedToken } from '@/lib/ai/sanitize-context'
import { construirePromptSystemeAJ } from '@/lib/administrateur-judiciaire/ia/prompts'
import { nomsDuContexteAuFormat, porteLeMarqueur } from '@/lib/administrateur-judiciaire/ia/format-pseudonymes'

/** Taille maximale du contexte sérialisé (caractères) : au-delà, la requête est refusée. */
const TAILLE_MAX_CONTEXTE = 60_000

/**
 * Longueurs maximales reçues. Les écrans coupent la question à 4 000 caractères et chaque échange à 6 000 AVANT de
 * poser les pseudonymes, et un pseudonyme peut être plus long que le nom qu'il remplace (« Roc » → « Copropriétaire
 * 12 ») : la marge évite de refuser une demande pour cette seule raison.
 */
const LONGUEUR_MAX_QUESTION = 5000
const LONGUEUR_MAX_ECHANGE = 7500

const BodySchema = z.object({
  /** Posé par le navigateur après les pseudonymes (ia/envoi-ia.ts). */
  pseudonymes: z.literal(1),
  agent: z.enum(['fixy', 'max', 'lea', 'tempo', 'alfredo']),
  message: z.string().trim().min(1).max(LONGUEUR_MAX_QUESTION),
  historique: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(LONGUEUR_MAX_ECHANGE) }))
    .max(20)
    .default([]),
  contexte: z.record(z.string(), z.unknown()).default({}),
})

/**
 * Métadonnées de la trace Langfuse : des nombres, aucun texte (question, historique, contexte, réponse) ; ces textes
 * portent des noms de débiteurs et des montants dus que le masquage ne couvre pas. L'évaluation nocturne
 * (langfuse-eval.yml) ne lit que le nom des traces et leur statut.
 */
function metadonneesTrace({ agent, message, historique, contexte }: z.infer<typeof BodySchema>, tailleContexte: number) {
  return {
    succursale: 'administrateur-judiciaire',
    agent,
    longueurQuestion: message.length,
    echangesPrecedents: historique.length,
    tailleContexte,
    elementsContexte: Object.values(contexte).reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : 0), 0),
  }
}

export async function POST(req: NextRequest) {
  const ip = getClientIP(req)
  if (!(await checkRateLimit(`aj-agent:${ip}`, 30, 60_000))) return rateLimitResponse()

  // Accès réservé au cabinet : 401 sans session ou hors syndic, 403 pour un compte refusé.
  const acces = await controlerAccesRouteAJ('agent')
  if (!acces.ok) return acces.reponse
  const { user } = acces

  // IA par cabinet : niveau « texte » fermé → refus avant toute lecture du corps.
  if (!(await niveauxIAOuverts(acces.cabinetId)).texte) return refusIANonActivee('agent', 'texte')

  const corps: unknown = await req.json().catch(() => null)
  // Page restée ouverte depuis une version qui laissait les pseudonymes au serveur : ses noms seraient en clair.
  if (!porteLeMarqueur(corps)) return NextResponse.json({ error: 'pseudonymes_absents' }, { status: 400 })
  const parsed = BodySchema.safeParse(corps)
  if (!parsed.success) return NextResponse.json({ error: 'requete_invalide' }, { status: 400 })
  const { agent, message, historique, contexte } = parsed.data
  if (!nomsDuContexteAuFormat(contexte)) {
    // La valeur fautive n'est pas recopiée : c'est un nom.
    logger.warn('[administrateur-judiciaire/agent] champ de nom du contexte en clair : requête refusée', { agent })
    return NextResponse.json({ error: 'noms_en_clair' }, { status: 400 })
  }

  const contexteJson = JSON.stringify(contexte)
  if (contexteJson.length > TAILLE_MAX_CONTEXTE) {
    return NextResponse.json({ error: 'contexte_trop_volumineux' }, { status: 413 })
  }
  if (!(await hasAnthropicKey()) && !(await getSecret('GROQ_API_KEY'))) {
    return NextResponse.json({ error: 'ia_indisponible' }, { status: 503 })
  }

  // Contexte, historique et question masqués ensemble (même table de jetons) : les réponses précédentes,
  // démasquées pour l’utilisateur, reviennent dans l’historique.
  // Les pseudonymes reçus (« Copropriétaire 1 »…) passent tels quels ; les jetons d'e-mail posés par le navigateur
  // aussi (le serveur ne les connaît pas : le navigateur les rétablit).
  const { sanitized: envoi, tokenMap } = sanitizeContextForLLM({ contexte, historique, message })
  const dateDuJour = typeof contexte.dateDuJour === 'string' ? contexte.dateDuJour : new Date().toISOString().slice(0, 10)
  const systeme = construirePromptSystemeAJ(agent, JSON.stringify(envoi.contexte, null, 1), dateDuJour)

  try {
    const reponse = await traceAgent(
      {
        agent_id: `aj-${agent}`,
        user_id: user.id,
        metadonneesSeules: true,
        metadata: metadonneesTrace(parsed.data, contexteJson.length),
      },
      () =>
        callClaudeWithRetry(
          {
            messages: [
              { role: 'system', content: systeme },
              ...envoi.historique,
              { role: 'user', content: envoi.message },
            ],
            max_tokens: 1800,
          },
          // Max (questions de droit) réfléchit davantage ; les autres restent rapides. Le prompt (données de
          // l'écran) est identique d'une question à l'autre d'une conversation : mis en cache.
          { effort: agent === 'max' ? 'medium' : 'low', cacheSysteme: true },
        ),
    )
    const brut = reponse.choices?.[0]?.message?.content?.trim() ?? ''
    if (!brut) return NextResponse.json({ error: 'reponse_vide' }, { status: 502 })
    const texte = resolveSanitizedToken(brut, tokenMap) ?? brut
    return NextResponse.json({ text: texte, modele: reponse.model ?? null })
  } catch (err) {
    logger.error('[administrateur-judiciaire/agent] échec de l’appel IA', {
      agent,
      erreur: err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200),
    })
    return NextResponse.json({ error: 'ia_indisponible' }, { status: 502 })
  }
}
