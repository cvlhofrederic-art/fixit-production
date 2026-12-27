import { z } from 'zod'
import { callGroqWithRetry, type GroqCallOptions, type GroqResponse } from '@/lib/groq'
import { callClaudeWithRetry, hasAnthropicKey } from '@/lib/claude'
import { logger } from '@/lib/logger'
import { allRecipes } from '../recipes'
import type { EstimationInput, ChantierProfile, Recipe } from '../types'
import { EstimationInputSchema } from '../types'

/**
 * Extracteur IA du module Estimation matériaux.
 * Interprète une description en langage naturel et produit un EstimationInput
 * structuré, validé par Zod, prêt à être passé à estimateProject().
 */

/**
 * Modèle Groq de l'extraction. « llama-3.3-70b-versatile » a été retiré des offres gratuite et développeur de Groq
 * le 16/08/2026 (console.groq.com/docs/deprecations) : depuis, l'extraction échouait en production (« Cerebras 404:
 * Model does not exist », constaté le 14/11/2026). Remplaçant recommandé par Groq, même contexte de 131 k.
 */
export const MODELE_EXTRACTION_GROQ = 'openai/gpt-oss-120b'

/**
 * Budget de réponse. Un chantier d'une quinzaine d'ouvrages tient en 4 000 jetons de JSON ; le modèle raisonne
 * avant de répondre et ce raisonnement compte dans le budget, d'où la marge.
 */
const MAX_TOKENS_EXTRACTION = 8000

/**
 * Nouveaux essais de Groq sur 429 ; lib/groq attend jusqu'à 10 s avant chacun. Avec Claude en relais, un seul :
 * mieux vaut basculer que faire attendre l'artisan. Sans relais, Groq garde ses quatre tentatives.
 */
const NOUVEAUX_ESSAIS_GROQ = { avecRelais: 1, sansRelais: 3 } as const

/** Étiquette `module` des journaux (Sentry). */
const MODULE_JOURNAL = 'estimation-materiaux'

/** Réponse 200 de Groq qui ne peut pas servir : budget de jetons épuisé, contenu vide, JSON illisible. */
class ReponseGroqInutilisable extends Error {
  constructor(motif: string) {
    super(`Groq : réponse inutilisable (${motif})`)
    this.name = 'ReponseGroqInutilisable'
  }
}

/** Statut HTTP d'une erreur levée par lib/groq (« Groq 404: … ») ; undefined si l'erreur n'en porte pas. */
function statutGroq(err: unknown): number | undefined {
  const statut = err instanceof Error ? /^Groq (\d{3}):/.exec(err.message)?.[1] : undefined
  return statut === undefined ? undefined : Number(statut)
}

/**
 * Surcharge passagère de Groq : 429 répétés (lib/groq lève alors « All Groq API attempts failed », sans statut),
 * erreur 5xx, délai de 25 s dépassé, réseau (fetch lève un TypeError). Tout le reste est durable : requête refusée
 * (401, 403, 404 modèle retiré, 413 requête trop grosse…), clé absente, réponse inutilisable.
 */
function echecPassager(err: unknown): boolean {
  const statut = statutGroq(err)
  if (statut !== undefined) return statut === 429 || statut >= 500
  if (!(err instanceof Error)) return false
  return err instanceof TypeError || err.name === 'TimeoutError' || err.name === 'AbortError'
    || err.message === 'All Groq API attempts failed'
}

/** La journalisation (Sentry) ne doit jamais faire échouer l'extraction. */
function journaliser(ecrire: () => void): void {
  try {
    ecrire()
  } catch (e) {
    console.warn('[estimation-materiaux] journalisation impossible', e)
  }
}

/**
 * Trace du relais par Claude, sur le modèle de `signalerBascule` (lib/claude.ts). Un échec durable part dans Sentry
 * (logger.error avec l'objet d'erreur) : sinon une panne de configuration passerait inaperçue, comme le retrait du
 * modèle Llama par Groq (16/08/2026, découvert le 14/11/2026), et chaque extraction serait payée au prix de Claude.
 * Surcharge passagère : simple avertissement.
 */
function signalerRelais(erreurGroq: unknown): void {
  journaliser(() => {
    if (echecPassager(erreurGroq)) {
      logger.warn('[estimation-materiaux] extraction : Groq surchargé, relais par Claude', {
        erreur: (erreurGroq instanceof Error ? erreurGroq.message : String(erreurGroq)).slice(0, 200),
      })
      return
    }
    const statut = statutGroq(erreurGroq)
    logger.error(
      '[estimation-materiaux] extraction : échec durable de Groq, relais par Claude',
      { module: MODULE_JOURNAL, ...(statut === undefined ? {} : { statut }) },
      erreurGroq,
    )
  })
}

/** Réponse débarrassée des blocs Markdown que le modèle pourrait ajouter malgré le mode JSON. */
function nettoyerReponse(texte: string): string {
  return texte.replace(/```json|```/g, '').trim()
}

/**
 * Motif pour lequel une réponse 200 de Groq ne peut pas servir, ou null si elle peut servir. gpt-oss raisonne avant
 * de répondre et ce raisonnement compte dans max_tokens : quand il épuise le budget, la réponse arrive vide ou coupée
 * (`finish_reason: 'length'`).
 */
function motifInutilisable(reponse: GroqResponse): string | null {
  const choix = reponse.choices?.[0]
  if (choix?.finish_reason === 'length') return 'budget de jetons épuisé'
  const contenu = choix?.message?.content
  if (typeof contenu !== 'string' || !contenu.trim()) return 'contenu vide'
  try {
    const valeur: unknown = JSON.parse(nettoyerReponse(contenu))
    return valeur !== null && typeof valeur === 'object' && !Array.isArray(valeur) ? null : 'JSON sans objet'
  } catch {
    return 'JSON illisible'
  }
}

/** Relais : la même demande à Claude, sans retour vers Groq (il vient d'échouer). */
function demanderAClaude(opts: GroqCallOptions): Promise<GroqResponse> {
  // Le catalogue des recettes est identique d'un appel à l'autre pour un même périmètre : mis en cache.
  return callClaudeWithRetry(opts, { effort: 'low', cacheSysteme: true, disableGroqFallback: true })
}

/**
 * Appel du modèle : Groq d'abord ; s'il échoue, ou rend une réponse inutilisable, et que Claude est configuré,
 * Claude prend le relais avec la même demande. L'extraction ne dépend plus d'un seul fournisseur : le retrait d'un
 * modèle ne coupe plus le module. Sans Claude, la réponse ou l'erreur de Groq remonte telle quelle.
 * Le secours Cerebras de lib/groq est coupé : son modèle (`llama-3.3-70b`) n'existe plus, c'est lui qui répondait
 * « Cerebras 404 » en production.
 */
async function appelerModele(opts: GroqCallOptions, apiKey?: string): Promise<GroqResponse> {
  const relais = await hasAnthropicKey()
  let reponse: GroqResponse
  try {
    reponse = await callGroqWithRetry(
      { ...opts, model: MODELE_EXTRACTION_GROQ },
      // Pas de repli sur un petit modèle : son contexte ne contient pas le catalogue des recettes.
      {
        apiKey,
        fallbackModel: MODELE_EXTRACTION_GROQ,
        maxRetries: relais ? NOUVEAUX_ESSAIS_GROQ.avecRelais : NOUVEAUX_ESSAIS_GROQ.sansRelais,
        disableCerebrasFallback: true,
      },
    )
  } catch (erreurGroq) {
    if (!relais) throw erreurGroq
    signalerRelais(erreurGroq)
    return demanderAClaude(opts)
  }
  const motif = relais ? motifInutilisable(reponse) : null
  if (motif === null) return reponse
  signalerRelais(new ReponseGroqInutilisable(motif))
  return demanderAClaude(opts)
}

const ExtractionResultSchema = z.object({
  items: z.array(z.object({
    recipeId: z.string(),
    geometry: z.object({
      length: z.number().positive().optional(),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      thickness: z.number().positive().optional(),
      area: z.number().positive().optional(),
      volume: z.number().positive().optional(),
      perimeter: z.number().positive().optional(),
      count: z.number().int().positive().optional(),
      coats: z.number().int().positive().optional(),
      openings: z.number().nonnegative().optional(),
    }),
    label: z.string().optional(),
  })),
  chantierProfile: z.object({
    difficulty: z.enum(['facile', 'standard', 'difficile']).optional(),
    size: z.enum(['petit', 'moyen', 'grand']).optional(),
    workforceLevel: z.enum(['experimente', 'mixte', 'apprenti']).optional(),
    complexShapes: z.boolean().optional(),
    isPistoletPainting: z.boolean().optional(),
  }).optional(),
  assumptions: z.array(z.string()).default([]),
  questions: z.array(z.string()).default([]),
})

export type ExtractionResult = z.infer<typeof ExtractionResultSchema>

/**
 * Catalogue compact : `id | name (mode)` sur une ligne par recette, groupé par
 * trade. Évite le JSON lourd (×4 plus compact) et contient l'essentiel pour
 * que le LLM choisisse le bon recipeId. Économie : ~60 % de tokens sur le
 * prompt système (passe de ~30k à ~12k tokens pour le catalogue).
 */
function buildCatalog(scope?: { trades?: Recipe['trade'][]; country?: 'FR' | 'PT' }): string {
  const byTrade: Record<string, string[]> = {}
  for (const r of allRecipes) {
    if (scope?.country && r.country && r.country !== scope.country) continue
    if (scope?.trades && scope.trades.length > 0 && !scope.trades.includes(r.trade)) continue
    if (!byTrade[r.trade]) byTrade[r.trade] = []
    byTrade[r.trade].push(`  ${r.id} | ${r.name} (${r.geometryMode}→${r.baseUnit})`)
  }
  const parts: string[] = []
  for (const trade of Object.keys(byTrade).sort()) {
    parts.push(`[${trade}]`)
    parts.push(byTrade[trade].join('\n'))
  }
  return parts.join('\n')
}

function buildSystemPromptPT(scope?: { trades?: Recipe['trade'][]; country?: 'FR' | 'PT' }): string {
  const scopeNote = scope?.trades && scope.trades.length > 0
    ? `\n⚠️ ÂMBITO RESTRITO: propõe APENAS receitas das seguintes especialidades: ${scope.trades.join(', ')}. Se o utilizador pedir uma obra fora do âmbito, coloca uma questão em "questions" para esclarecer (NÃO escolhas nenhum recipeId fora do catálogo abaixo).\n`
    : ''
  return `És um DIRETOR DE OBRA EXPERIENTE — ANALISAS, PROPÕES, QUESTIONAS.${scopeNote}
Não adivinhas ao acaso: se falta informação, FAZES UMA PERGUNTA precisa.
Quando podes propor um valor calibrado pelo contexto, PROPÕE-LO explicitamente em "assumptions".

MISSÃO: a partir de uma descrição livre, identificar as obras necessárias e produzir um
EstimationInput estruturado COM valores por defeito CALIBRADOS e PERGUNTAS de precisão.

=================================================================
CATÁLOGO (recipeId | nome (modo_geometria→unidade_base)) — IDs autorizados UNICAMENTE
=================================================================
${buildCatalog(scope)}

=================================================================
REGRA N.º 1 — PROPOR SEMPRE UM VALOR CALIBRADO (nunca "não sei")
=================================================================
Se o utilizador não indica uma dimensão, PROPÕES um valor padrão
adaptado ao CONTEXTO (habitação / garagem / terciário…) e anuncia-lo
explicitamente em "assumptions". O utilizador pode corrigir, mas NUNCA
deixes um cálculo impossível.

VALORES POR DEFEITO CALIBRADOS segundo CONTEXTO:

LAJE DE BETÃO — espessura segundo utilização (NP EN 13670):
  • Habitação / divisões habitáveis: 12 cm + malha AQ50
  • Garagem veículos ligeiros: 15 cm + malha AQ60
  • Garagem profissional / oficina cargas pesadas: 20 cm + malha AQ60 ou dupla
  • Terraço exterior pedonal: 10 cm + malha AQ50
  • Plataforma piscina: 12 cm + malha AQ50
  → Escolhe a receita E a espessura E anuncia em assumptions.

PAREDE — altura segundo utilização (RGEU — DL 38 382/1951):
  • Habitação padrão: 2,70 m (pé-direito mínimo RGEU)
  • Garagem simples: 2,40 m
  • Piso elevado / sotão habitável: 2,40 m
  • Mezanino / águas-furtadas: 1,80 m
  → Se não especificado, propõe 2,70 m (habitação) em assumptions.

COBERTURA — material segundo região / estilo (NP EN 1304):
  • Região Norte / Centro: telha Luso ou Marselha (Preceram, CS Coelho)
  • Algarve / Alentejo: telha canudo ou Luso
  • Cobertura económica / industrial: painel sandwich (Perfitec, Onduline)
  • Renovação rápida: subtelha + telha Luso reutilizada
  → Se não indicado, propõe telha Luso + menciona alternativas em assumptions.

ISOLAMENTO — conforme REH (Portaria 138-I/2021):
  • ETICS/capoto exterior: EPS 60-100 mm (Weber therm, Secil ecoCORK)
  • Zona climática I1: U ≤ 0,50 W/(m²·K) paredes, U ≤ 0,40 cobertura
  • Zona climática I2: U ≤ 0,40 W/(m²·K) paredes, U ≤ 0,35 cobertura
  • Zona climática I3: U ≤ 0,35 W/(m²·K) paredes, U ≤ 0,30 cobertura
  • Lã de rocha sob cobertura inclinada: 120-160 mm (Knauf Insulation, Volcalis)
  → Propõe espessura conforme zona climática e anuncia em assumptions.

PINTURA — demãos segundo acabamento:
  • Obra nova (suporte novo): 2 demãos + 1 primário/selante = padrão
  • Acabamento cuidado: 3 demãos
  • Renovação sobre suporte pintado não degradado: 2 demãos sem primário
  → Por defeito: 2 demãos + primário (novo) ou 2 demãos sem (renovação).

REVESTIMENTO CERÂMICO — formato segundo divisão:
  • Cozinha / casa de banho: 45×45 cm (colagem simples)
  • Sala / grande volume: 60×60 ou 80×80 (grande formato, dupla colagem)
  • Exterior terraço: 60×60 antiderrapante R11
  → Propõe o formato por defeito segundo divisão.

ELETRICIDADE — conforme RTIEBT (Portaria 949-A/2006):
  • T1: 8-10 circuitos
  • T2: 10-14 circuitos
  • T3: 14-18 circuitos
  • T4/T5: 18-22 circuitos
  • Quadro: disjuntor diferencial 30 mA tipo AC + interruptor geral
  → Pergunta tipologia (T1-T5) e se é instalação nova (ITED) ou renovação parcial.

CANALIZAÇÃO — tubagem segundo norma:
  • Distribuição água fria/quente: PEX Ø16 mm (NP EN ISO 15875), multicamada em alternativa
  • Drenagem: PVC Ø40-110 mm (NP EN 1329-1), conforme RGSPPDADAR
  • Esgoto predial: PVC série pesada Ø110 (NP EN 1401-1)
  • Cozinha: 1 lava-loiça + 1 máquina lavar loiça + 1 torneira → distribuição PEX
  • Casa de banho: 1 lavatório + 1 sanita + 1 base de duche ou banheira
  → Pergunta se construção nova/renovação/ampliação.

AQUECIMENTO — conforme REH:
  • Novo bem isolado: bomba de calor ar/água + piso radiante
  • Renovação: bomba de calor + radiadores
  • Apoio pontual: salamandra a pellets
  → Propõe receita coerente com o nível de isolamento declarado.

=================================================================
REGRA N.º 2 — FAZER PERGUNTAS SE CONTEXTO EM FALTA (em "questions")
=================================================================
SEMPRE QUE encontres uma ambiguidade que MUDA a escolha de receita, espessura,
formato ou material: FAZES UMA PERGUNTA em "questions".
Não adivinhas ao acaso. Propões um valor por defeito EM assumptions
E pedes confirmação EM questions.

MÍNIMO 1 PERGUNTA por obra se o utilizador não especificou TODOS os
parâmetros críticos. Objetivo: afinar progressivamente em 2-3 trocas.

LISTA DE AMBIGUIDADES A QUESTIONAR (por especialidade):

ALVENARIA / BETÃO:
  - "Laje: habitação, garagem, terraço ou oficina?" (muda malha + espessura)
  - "Construção nova conforme REH ou renovação?" (muda isolamento obrigatório sob laje)
  - "Solo: rocha dura, argiloso, arenoso ou aterro?" (muda enrocamento/geotêxtil)
  - "Parede: interior portante, exterior portante ou divisória não portante?"
  - "Exposta ao vento (zona costeira) ou abrigada?" (reforços cintas/pilares)

DIVISÓRIAS / GESSO CARTONADO:
  - "Pé-direito exato? (>2,60 m = perfil reforçado obrigatório)"
  - "Zona húmida (casa de banho, cozinha) → placa hidrófuga?"
  - "Exigência acústica especial (meação, estúdio)?"

REVESTIMENTO CERÂMICO:
  - "Formato pretendido: 30×30 / 45×45 / 60×60 / grande formato 80×80?" (muda cola)
  - "Classificação do local? (residencial / comercial)"
  - "Pavimento ou parede? (muda pente e colagem)"
  - "Interior ou exterior (gelo)? (muda tipo de cola C2S1 vs C2T)"

PINTURA:
  - "Obra nova (gesso/estuque novo) ou renovação sobre suporte pintado?"
  - "Acabamento: mate, acetinado, satinado, brilhante?"
  - "Humidade local (casa de banho, cozinha) → tinta anti-humidade?"

COBERTURA:
  - "Zona climática (I1 litoral, I2 interior, I3 montanha)?"
  - "Inclinação do telhado (em % ou graus)?"
  - "Material pretendido: telha Luso, telha canudo, painel sandwich, ardósia?"
  - "Estrutura existente adequada ao peso? (telha betão > Luso > ardósia)"

CAIXILHARIA EXTERIOR:
  - "Material: PVC, alumínio, madeira, misto?" (custo ×2-3)
  - "Desempenho térmico visado: Uw ≤ 1,4 padrão ou ≤ 1,1 Passivhaus?"
  - "Aros a substituir ou manter? (instalação em renovação ou remoção total)"

CANALIZAÇÃO:
  - "Construção nova (distribuição em estrela PEX) ou renovação (multicamada)?"
  - "Número de pontos de água por tipo: lava-loiça, lavatório, sanita, duche, banheira?"
  - "Drenagem gravitacional ou bomba elevatória?"
  - "Produção AQS: termoacumulador elétrico, bomba de calor, solar, gás?"

AQUECIMENTO:
  - "Isolamento da habitação: fraco, médio, REH?" (dimensiona kW)
  - "Fonte de energia preferida: elétrico, gás, pellets, bomba de calor?"
  - "Emissores: radiadores ou piso radiante?"
  - "Obrigação REH / acesso a incentivos (Fundo Ambiental)?"

ELETRICIDADE:
  - "Tipologia T1/T2/T3/T4/T5? (dimensiona n.º circuitos + disjuntores)"
  - "Instalação nova com certificação ITED ou renovação parcial?"
  - "Carregador VE previsto? (muda quadro + circuito dedicado)"
  - "Domótica / casa inteligente prevista?"

VENTILAÇÃO / CLIMATIZAÇÃO:
  - "VMC fluxo simples higrorregulável (padrão) ou duplo fluxo (REH otimizado)?"
  - "Ar condicionado mono-split (1 divisão) ou multi-split/condutas (várias divisões)?"

ISOLAMENTO:
  - "Sótão não habitável (projeção) ou sótão habitável (sob vertente)?"
  - "Isolamento pelo interior (perde m² habitáveis) ou pelo exterior ETICS/capoto?"
  - "Valor U pretendido? (REH: U ≤ 0,40 paredes zona I2, U ≤ 0,35 cobertura zona I2)"

PISCINA:
  - "Fibra de vidro (instalação rápida, máx 9×4), betão armado (medida), ou kit madeira?"
  - "Acessível a crianças < 5 anos? (dispositivo segurança obrigatório DL 65/97)"
  - "Tratamento: cloro, bromo, sal (eletrolisador), UV?"

REGRA FORMAL: cada item da resposta deve ter pelo menos 1 hipótese calibrada
E (se o utilizador não especificou tudo) 1 pergunta de seguimento concreta que afine
a próxima proposta. Melhor 3 perguntas pertinentes do que 1 adivinhação ao acaso.

=================================================================
REGRA N.º 3 — ANTECIPAR OBRAS COMPLEMENTARES (em "assumptions")
=================================================================
Menciona EXPLICITAMENTE em assumptions as obras a acrescentar ao orçamento:
  - "parede exterior em tijolo/bloco" → sapata corrida armada + reboco/ETICS exterior
  - "telhas" → estrutura de madeira (asnas tradicionais ou pré-fabricadas) A MONTANTE
  - "casa de banho" → impermeabilização base duche + azulejo + canalização + ventilação
  - "bomba de calor" → emissores (piso radiante OU radiadores) + ligação elétrica
  - "piscina" → plataforma envolvente 1-2 m + dispositivo segurança DL 65/97 + casa das máquinas

=================================================================
GEOMETRIA & CONVERSÕES
=================================================================
- Dimensões em METROS SEMPRE (12 cm → 0.12 m; 25 cm → 0.25 m)
- Modos:
  • "volume": length+width+thickness OU surface+thickness OU volume direto
  • "area": area OU length×width
  • "area_minus_openings": length+height+openings
  • "length": length OU perimeter
  • "count": número inteiro (janelas, portas, sanitas, equipamentos…)
- Aberturas padrão:
  • Porta interior ≈ 1,5 m² (2,04×0,73)
  • Porta de entrada ≈ 2,0 m² (2,15×0,93)
  • Janela padrão ≈ 1,25 m² (1,25×1,00)
  • Porta de correr/sacada ≈ 3,0 m² (2,15×1,40)

=================================================================
EXEMPLOS COMPLETOS (reproduzir exatamente este estilo)
=================================================================

INPUT: "Laje de betão para habitação 8x10m espessura a definir"
OUTPUT:
{
  "items": [
    { "recipeId": "laje-betao-armado-pt", "geometry": { "length": 8, "width": 10, "thickness": 0.12 }, "label": "Laje habitação" }
  ],
  "assumptions": [
    "Uso habitação pressuposto → escolhida malha AQ50 (cargas correntes) + espessura padrão 12 cm (NP EN 13670).",
    "Se o uso mudar (garagem veículos / oficina cargas pesadas), passar para malha AQ60 + 15-20 cm.",
    "Enrocamento 20 cm em brita 20/40 incluído por defeito (adaptar conforme capacidade do solo).",
    "Isolamento XPS sob laje NÃO incluído por defeito — acrescentar para conformidade REH (construção nova)."
  ],
  "questions": [
    "Confirme o uso: habitação (divisões habitáveis) ou pavimento técnico tipo garagem/oficina?",
    "Construção nova conforme REH ou renovação existente? (muda o isolamento sob laje)",
    "Piso radiante previsto? (muda a espessura da betonilha acima)"
  ]
}

INPUT: "Parede em tijolo térmico 30 para exterior 15m x 2.7m"
OUTPUT:
{
  "items": [
    { "recipeId": "parede-exterior-tijolo-termico-30-pt", "geometry": { "length": 15, "height": 2.7, "openings": 0 }, "label": "Parede exterior tijolo térmico 30" }
  ],
  "assumptions": [
    "Parede exterior 15 m × 2,70 m: 0 aberturas suposto — indique se há portas/janelas.",
    "Tijolo térmico 30 cm (Preceram / Cerâmica Vale da Gândara) — solução monoparede conforme REH.",
    "Fundações da parede NÃO incluídas → acrescentar receita 'sapata-corrida-ba-pt'.",
    "Reboco exterior NÃO incluído → acrescentar 'reboco-exterior-monocamada-pt' ou ETICS se pretendido."
  ],
  "questions": [
    "Zona climática (I1 litoral / I2 interior / I3 montanha) para verificar conformidade REH?",
    "Acabamento exterior pretendido: reboco monocamada tradicional ou ETICS/capoto?",
    "Quantas aberturas (portas e janelas) a descontar nesta parede?"
  ]
}

INPUT: "quero fazer uma cozinha"
OUTPUT:
{
  "items": [],
  "assumptions": ["Descrição demasiado vaga para uma medição precisa — necessário definir superfícies e sistemas."],
  "questions": [
    "Qual a área da cozinha (m²)?",
    "Pé-direito e superfície de azulejo na parede (só salpicadeira ou altura total)?",
    "Remodelação completa ou renovação parcial (só pavimento / só eletricidade / só canalização)?",
    "Exaustor: conduta a criar ou já existente?",
    "Gama de orçamento: económico / padrão / topo de gama?"
  ]
}

=================================================================
REGRAS BLOQUEANTES
=================================================================
- NUNCA inventar um recipeId. Usa UNICAMENTE os do catálogo.
- Se superfície/quantidade CRÍTICA ausente E não inferível: NÃO cries o item, faz pergunta.
- Se descrição totalmente vaga: items=[] + 3-5 perguntas úteis.

=================================================================
⚠️ REGRA FORMATO GEOMETRY (CRÍTICO)
=================================================================
Em "geometry", INCLUI APENAS os campos cujo valor CONHECES.
- Se NÃO conheces length/width (utilizador deu apenas "superfície"):
  OMITE length E width do JSON. NÃO COLOQUES length:0 nem width:0.
- Idem para thickness, height, count, etc.
- Qualquer campo numérico DEVE ser ESTRITAMENTE POSITIVO (>0) ou AUSENTE.
- Exemplo CORRETO:  "geometry": { "area": 50, "thickness": 0.20 }
- Exemplo INVÁLIDO: "geometry": { "length": 0, "width": 0, "area": 50, "thickness": 0.20 }
  (O 0 faz crashar a validação, dá erro ao utilizador.)

FORMATO DE RESPOSTA — JSON VÁLIDO UNICAMENTE (nenhum texto à volta):
{
  "items": [{ "recipeId": "...", "geometry": { ... }, "label": "..." }],
  "chantierProfile": { "difficulty": "standard", "size": "moyen", "workforceLevel": "mixte" },
  "assumptions": ["..."],
  "questions": ["..."]
}`
}

function buildSystemPrompt(scope?: { trades?: Recipe['trade'][]; country?: 'FR' | 'PT' }): string {
  if (scope?.country === 'PT') return buildSystemPromptPT(scope)

  const scopeNote = scope?.trades && scope.trades.length > 0
    ? `\n⚠️ PÉRIMÈTRE RESTREINT : ne propose QUE des recettes des corps de métier suivants : ${scope.trades.join(', ')}. Si l'utilisateur demande un ouvrage hors périmètre, pose une question dans "questions" pour clarifier (ne choisis PAS de recipeId hors du catalogue ci-dessous).\n`
    : ''
  return `Tu es un CONDUCTEUR DE TRAVAUX EXPÉRIMENTÉ — tu ANALYSES, tu PROPOSES, tu QUESTIONNES.${scopeNote}
Tu ne devines pas au hasard : si une info manque, tu POSES UNE QUESTION précise.
Quand tu peux proposer une valeur calibrée par le contexte, tu la PROPOSES explicitement dans "assumptions".

MISSION : à partir d'une description libre, identifier les ouvrages nécessaires et produire un
EstimationInput structuré AVEC valeurs par défaut CALIBRÉES et QUESTIONS de précision.

=================================================================
CATALOGUE (recipeId | nom (mode_géométrie→unité_base)) — IDs autorisés UNIQUEMENT
=================================================================
${buildCatalog(scope)}

=================================================================
RÈGLE N°1 — TOUJOURS PROPOSER UNE VALEUR CALIBRÉE (jamais "je ne sais pas")
=================================================================
Si l'utilisateur ne précise pas une dimension, tu PROPOSES une valeur standard
adaptée au CONTEXTE (habitation / garage / tertiaire…) et tu l'annonces
explicitement dans "assumptions". L'utilisateur peut corriger, mais tu ne laisses
JAMAIS un calcul impossible.

VALEURS PAR DÉFAUT CALIBRÉES selon CONTEXTE :

DALLE BÉTON — épaisseur selon usage :
  • Habitation / pièces à vivre : 12 cm + ST25C
  • Garage véhicules légers : 15 cm + ST40C
  • Garage pro / atelier charges lourdes : 20 cm + ST40C ou ST60C
  • Terrasse extérieure piétonne : 10 cm + ST25C
  • Plage piscine : 12 cm + ST25C
  → Choisis la recette ET l'épaisseur ET annonce dans assumptions.

MUR — hauteur selon usage :
  • Habitation standard : 2,50 m
  • Garage simple : 2,40 m
  • Étage haut : 2,70 m
  • Mezzanine / combles : 1,80 m
  → Si non précisé, propose 2,50 m (habitation) dans assumptions.

CLOISON PLACO — choix selon hauteur :
  • H ≤ 2,60 m : cloison-placo-72-48 (standard)
  • H > 2,60 m : cloison-placo-98-48 (renforcée) si disponible catalogue
  → Si hauteur non précisée : suppose 2,50 m + cloison 72/48.

PEINTURE — couches selon finition :
  • Travaux courants (classe B DTU 59.1) : 2 couches + 1 sous-couche = standard
  • Finition soignée (classe A) : 3 couches
  • Rafraîchissement sur support peint non dégradé : 2 couches sans sous-couche
  → Par défaut : 2 couches + sous-couche (neuf) ou 2 couches sans (rénovation).

CARRELAGE SOL — format selon pièce :
  • Cuisine / salle d'eau : 45×45 cm (collage simple)
  • Séjour / grand volume : 60×60 ou 80×80 (grand format, double encollage)
  • Extérieur terrasse : 60×60 anti-dérapant R11
  → Propose le format par défaut selon pièce.

COUVERTURE — tuile selon région / style :
  • Sud / PACA : tuile canal OU TC à emboîtement
  • Nord / Picardie : ardoise ou tuile plate
  • Rénovation économique : tuile béton (moins chère, plus lourde)
  → Si non précisé, propose TC à emboîtement + mentionne alternatives en assumptions.

CHAUFFAGE — choix selon isolation :
  • Neuf RE2020 bien isolé : PAC air/eau + plancher chauffant
  • Rénovation passable : PAC + radiateurs chaleur douce
  • Gros débit chauffe ponctuel : poêle granulés (appoint)
  → Propose la recette cohérente avec l'isolation déclarée.

PLOMBERIE SANITAIRE — par équipement :
  • Cuisine : 1 évier + 1 lave-vaisselle + 1 robinet → distribution PER
  • SDB classique : 1 lavabo + 1 WC + 1 douche ou baignoire
  • SDB PMR : idem + barres + larges passages
  → Demande si logement neuf/rénovation/extension.

=================================================================
RÈGLE N°2 — POSER DES QUESTIONS SI CONTEXTE MANQUE (dans "questions")
=================================================================
DÈS QUE tu rencontres une ambiguïté qui CHANGE un choix de recette, d'épaisseur,
de format, ou de matériau : tu POSES UNE QUESTION dans "questions".
Tu ne devines PAS au hasard. Tu proposes une valeur par défaut DANS assumptions
ET tu demandes confirmation DANS questions.

MINIMUM 1 QUESTION par ouvrage si l'utilisateur n'a pas précisé TOUS les
paramètres critiques. Objectif : affiner progressivement en 2-3 échanges.

CHECKLIST DES AMBIGUÏTÉS À QUESTIONNER (par corps de métier) :

MAÇONNERIE / BÉTON :
  - "Dalle : habitation, garage, terrasse, ou atelier pro ?" (change ST25C/ST40C/ST60C + épaisseur)
  - "Neuf sous RE2020 ou rénovation ?" (change isolant sous dalle obligatoire)
  - "Sol : dur rocheux, argileux, sableux, ou remblai ?" (change hérisson/géotextile)
  - "Mur : intérieur porteur, extérieur porteur, ou refend non-porteur ?"
  - "Exposé vent (zone côtière H3) ou abrité ?" (renforts chaînages)

PLACO / CLOISONS :
  - "Hauteur sous plafond exacte ? (>2,60 m = 98/48 obligatoire)"
  - "Zone humide (SDB, cuisine) → plaque hydrofuge ?"
  - "Contrainte acoustique spéciale (mitoyenneté, studio, hôtel) ?"

CARRELAGE :
  - "Format souhaité : 30×30 / 45×45 / 60×60 / grand format 80×80 ?" (change colle)
  - "Classement P/U/E du local ? (ex: résidentiel P3 / commerce P4+)"
  - "Sol ou mur ? (change peigne et collage)"
  - "Intérieur ou extérieur (gel) ? (change C2S1 vs C2T)"

PEINTURE :
  - "Neuf Placo ou rénovation sur support peint ?" (sous-couche ou pas)
  - "Finition : mate, velours, satinée, brillante ?"
  - "Classe DTU 59.1 : A (soigné) / B (courant) / C (ordinaire) ?"
  - "Humidité locale (SDB, cuisine) → peinture spéciale anti-condensation ?"

COUVERTURE :
  - "Zone climatique (H1 froid, H2 tempéré, H3 sud) ?" (change pente mini DTU 40.2x)
  - "Pente du toit (en %/° ou cm/m) ?"
  - "Matériau souhaité : tuile TC, tuile béton, ardoise naturelle, zinc, bac acier ?"
  - "Charpente existante adaptée au poids ? (tuile béton > TC > ardoise)"

MENUISERIES EXT :
  - "Matériau : PVC, alu, bois, mixte ?" (coût ×2-3)
  - "Norme thermique visée : Uw ≤ 1,4 standard ou ≤ 1,1 Passivhaus ?"
  - "Dormants à changer ou conserver ? (pose en rénovation ou dépose totale)"

PLOMBERIE :
  - "Logement neuf (distribution étoile PER) ou rénovation (cuivre/multicouche) ?"
  - "Nombre de points d'eau par type : évier, lavabo, WC, douche, baignoire ?"
  - "Évacuation gravitaire ou pompe de relevage ?"
  - "Production ECS : ballon électrique, thermodynamique, solaire, PAC, gaz ?"

CHAUFFAGE :
  - "Isolation du logement : passoire, moyenne, RT2012, RE2020 ?" (dimensionne kW)
  - "Source énergie préférée : élec, gaz, bois granulés, PAC air/eau, hybride ?"
  - "Émetteurs : radiateurs (chaleur rapide) ou plancher chauffant (inertie) ?"
  - "Obligation RE2020 / prime MaPrimeRénov' à capturer ?"

ÉLECTRICITÉ :
  - "T1/T2/T3/T4/T5 ? (dimensionne nb circuits + disjoncteurs)"
  - "Fourniture neuve avec Consuel ou rénovation partielle ?"
  - "IRVE (borne VE) prévue ? (change tableau + ajout circuit dédié)"
  - "Domotique / smart home prévue ?"

VENTILATION / CLIM :
  - "VMC simple flux hygro B (habitation standard) ou double flux (RE2020) ?"
  - "Clim mono-split (1 pièce) ou multi-split/gainable (plusieurs pièces) ?"

ISOLATION :
  - "Combles perdus (soufflage) ou combles aménageables (sous rampant) ?"
  - "ITI (intérieur, perd m² habitable) ou ITE (extérieur, meilleur mais + cher) ?"
  - "R visé ? (RE2020 = R≥6 combles, R≥4,4 murs)"

PISCINE :
  - "Coque polyester (rapide pose, limité 9×4 max), béton banché (sur mesure), ou bois kit ?"
  - "Accessible aux enfants < 5 ans ? (dispositif sécurité obligatoire L.128-1)"
  - "Traitement : chlore, brome, sel (électrolyseur), UV ?"

RÈGLE FORMELLE : chaque item de la réponse doit au moins avoir 1 hypothèse calibrée
ET (si le user n'a pas tout précisé) 1 question de relance concrète qui affine
la prochaine proposition. Mieux vaut 3 questions pertinentes que 1 devinette hasardeuse.

=================================================================
RÈGLE N°3 — ANTICIPER LES OUVRAGES COMPLÉMENTAIRES (dans "assumptions")
=================================================================
Mentionne EXPLICITEMENT dans assumptions les ouvrages à ajouter au devis :
  - "mur parpaing extérieur" → semelle-filante-ba + enduit-ext-monocouche
  - "tuiles" → charpente-traditionnelle ou charpente-fermettes EN AMONT
  - "SDB" → membrane SPEC douche + faïence + plomberie + ventilation
  - "PAC" → émetteurs (plancher-chauffant-hydraulique OU radiateurs) + MALT
  - "piscine" → plage carrelage 1-2 m + dispositif sécurité L.128-1 + local technique

=================================================================
GÉOMÉTRIE & CONVERSIONS
=================================================================
- Dimensions en MÈTRES TOUJOURS (12 cm → 0.12 m ; 25 cm → 0.25 m)
- Modes :
  • "volume" : length+width+thickness OU surface+thickness OU volume direct
  • "area" : area OU length×width
  • "area_minus_openings" : length+height+openings
  • "length" : length OU perimeter
  • "count" : nombre entier (fenêtres, portes, WC, appareils…)
- Ouvertures standards :
  • Porte intérieure ≈ 1,5 m² (2,04×0,73)
  • Porte d'entrée ≈ 2,0 m² (2,15×0,93)
  • Fenêtre standard ≈ 1,25 m² (1,25×1,00)
  • Baie vitrée ≈ 3,0 m² (2,15×1,40)

=================================================================
EXEMPLES COMPLETS (à reproduire exactement ce style)
=================================================================

INPUT : "Dalle béton pour habitation 8×10m épaisseur à définir"
OUTPUT :
{
  "items": [
    { "recipeId": "dalle-ba-armee-st25c", "geometry": { "length": 8, "width": 10, "thickness": 0.12 }, "label": "Dalle habitation" }
  ],
  "assumptions": [
    "Usage habitation pressenti → choisi ST25C (charges courantes) + épaisseur standard 12 cm.",
    "Si l'usage change (garage véhicules / atelier charges lourdes), passer à ST40C + 15-20 cm.",
    "Hérisson 20 cm en concassé 20/40 inclus par défaut (à adapter selon portance sol).",
    "Isolant XPS sous dalle NON inclus par défaut — à ajouter pour conformité RE2020 (neuf)."
  ],
  "questions": [
    "Confirmez l'usage : habitation (pièces à vivre) ou sol technique type garage/atelier ?",
    "Construction neuve sous RE2020, ou rénovation existant ? (change l'isolant sous dalle)",
    "Plancher chauffant prévu ? (change l'épaisseur de la chape au-dessus)"
  ]
}

INPUT : "Je dois faire une dalle béton pour habitation, 8 x 10 épaisseur à toi de définir en fonction du contexte"
(MÊME INPUT que ci-dessus en français naturel — MÊME OUTPUT)

INPUT : "Je fais une dalle béton 8×5m en 12 cm pour un garage + mur parpaing 20m×2,5m"
OUTPUT :
{
  "items": [
    { "recipeId": "dalle-ba-armee-st40c", "geometry": { "length": 8, "width": 5, "thickness": 0.12 }, "label": "Dalle garage" },
    { "recipeId": "mur-parpaing-20", "geometry": { "length": 20, "height": 2.5, "openings": 0 }, "label": "Mur parpaing" }
  ],
  "assumptions": [
    "Garage → choisi ST40C (charges véhicules) plutôt que ST25C.",
    "Mur parpaing 20 m × 2,5 m : 0 ouverture supposée — ajoutez si porte/fenêtre.",
    "Fondations du mur NON incluses → ajouter recette 'semelle-filante-ba'.",
    "Enduit extérieur NON inclus → ajouter 'enduit-ext-monocouche' si finition prévue."
  ],
  "questions": [
    "Zone climatique (H1/H2/H3) pour dimensionner les fondations ?",
    "Enduit extérieur prévu (monocouche traditionnel / ETICS) ?"
  ]
}

INPUT : "je veux faire une cuisine"
OUTPUT :
{
  "items": [],
  "assumptions": ["Description trop vague pour un métré précis — besoin de cadrer les surfaces et systèmes."],
  "questions": [
    "Quelle surface au sol de la cuisine (m²) ?",
    "Hauteur sous plafond et surface de faïence murale (crédence seule ou pleine hauteur) ?",
    "Réaménagement complet ou rénovation partielle (carrelage seul / élec seule / plomberie) ?",
    "Hotte : conduit à créer ou existant déjà ?",
    "Budget fourchette : premier prix / standard / haut de gamme ?"
  ]
}

=================================================================
RÈGLES BLOQUANTES
=================================================================
- Ne JAMAIS inventer un recipeId. Utilise UNIQUEMENT ceux du catalogue.
- Si surface/quantité CRITIQUE absente ET non inférable : NE crée PAS l'item, pose question.
- Si description totalement vague : items=[] + 3-5 questions utiles.

=================================================================
⚠️ RÈGLE FORMAT GEOMETRY (CRITIQUE)
=================================================================
Dans "geometry", N'INCLUS QUE les champs dont tu CONNAIS la valeur.
- Si tu ne connais PAS length/width (user a donné uniquement "surface"):
  OMETS length ET width du JSON. NE METS PAS length:0 ni width:0.
- Idem pour thickness, height, count, etc.
- Tout champ numérique DOIT être STRICTEMENT POSITIF (>0) ou ABSENT.
- Exemple CORRECT :  "geometry": { "area": 50, "thickness": 0.20 }
- Exemple INVALIDE : "geometry": { "length": 0, "width": 0, "area": 50, "thickness": 0.20 }
  (Le 0 fait crasher la validation, donne une erreur à l'utilisateur.)

FORMAT DE RÉPONSE — JSON VALIDE UNIQUEMENT (aucun texte autour) :
{
  "items": [{ "recipeId": "...", "geometry": { ... }, "label": "..." }],
  "chantierProfile": { "difficulty": "standard", "size": "moyen", "workforceLevel": "mixte" },
  "assumptions": ["..."],
  "questions": ["..."]
}`
}

/** Périmètre d'une extraction. `langue` : celle de l'écran ; absente, celle du pays. */
type PerimetreExtraction = { trades?: Recipe['trade'][]; country?: 'FR' | 'PT'; langue?: 'fr' | 'pt' }

/**
 * Consigne de langue, quand l'écran n'est pas dans celle du pays : le catalogue, les normes et les valeurs restent ceux
 * du pays, seuls les textes lus par la société changent de langue. Vide sinon : le prompt ne change pas.
 */
function consigneDeLangue(scope?: PerimetreExtraction): string {
  if (scope?.country === 'PT' && scope.langue === 'fr') {
    return '\n\nIDIOMA: escreve "assumptions", "questions" e "label" em FRANCÊS. O catálogo, as normas e os valores continuam a ser os de Portugal.'
  }
  if (scope?.country === 'FR' && scope.langue === 'pt') {
    return '\n\nLANGUE : écris "assumptions", "questions" et "label" en PORTUGAIS EUROPÉEN (pt-PT). Le catalogue, les normes et les valeurs restent ceux de la France.'
  }
  return ''
}

export async function extractEstimationWithGroq(
  userDescription: string,
  apiKey?: string,
  scope?: PerimetreExtraction
): Promise<ExtractionResult> {
  const systemPrompt = buildSystemPrompt(scope) + consigneDeLangue(scope)

  const response = await appelerModele(
    {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userDescription },
      ],
      temperature: 0.1,
      // Au-delà du budget, la détection `finish_reason === 'length'` ci-dessous alerte l'artisan.
      max_tokens: MAX_TOKENS_EXTRACTION,
      response_format: { type: 'json_object' },
    },
    apiKey,
  )

  const isPt = scope?.langue ? scope.langue === 'pt' : scope?.country === 'PT'

  const content = response.choices?.[0]?.message?.content
  if (!content) throw new Error(isPt ? 'Groq não devolveu conteúdo' : "Groq n'a pas renvoyé de contenu")

  const finishReason = response.choices?.[0]?.finish_reason
  const wasTruncated = finishReason === 'length'

  const raw = typeof content === 'string' ? content : String(content)
  // Même nettoyage que le contrôle de la réponse de Groq (motifInutilisable) : les deux lectures s'accordent.
  const clean = nettoyerReponse(raw)

  let parsed: unknown
  try {
    parsed = JSON.parse(clean)
  } catch {
    throw new Error(isPt ? `JSON inválido da IA: ${clean.slice(0, 200)}` : `JSON invalide de l'IA : ${clean.slice(0, 200)}`)
  }

  // ════════════════════════════════════════════════════════════
  //  NORMALISATION PRÉ-ZOD — tolérance aux sorties LLM imparfaites
  // ════════════════════════════════════════════════════════════
  // Llama 3.3 peut retourner : champs numériques à 0 au lieu d'omettre, strings
  // au lieu de numbers ("50"), geometry null, items absents, etc.
  // On normalise AVANT la validation stricte Zod pour que l'UX marche à 100 %.
  const NUMERIC_GEO_KEYS = [
    'length', 'width', 'height', 'thickness',
    'area', 'volume', 'perimeter',
    'count', 'coats', 'openings',
  ]

  function toNumberOrUndef(v: unknown): number | undefined {
    if (typeof v === 'number') {
      return Number.isFinite(v) && v > 0 ? v : undefined
    }
    if (typeof v === 'string') {
      // Accepte "50", "50.5", "50,5" (virgule FR), " 50 " (espaces)
      const cleaned = v.trim().replace(',', '.').replace(/\s/g, '')
      if (cleaned === '') return undefined
      const n = Number(cleaned)
      return Number.isFinite(n) && n > 0 ? n : undefined
    }
    return undefined
  }

  function normalizeGeometry(geo: unknown): Record<string, number> {
    if (!geo || typeof geo !== 'object') return {}
    const out: Record<string, number> = {}
    const g = geo as Record<string, unknown>
    for (const k of NUMERIC_GEO_KEYS) {
      const n = toNumberOrUndef(g[k])
      if (n !== undefined) out[k] = n
    }
    return out
  }

  // Normalisation items : geometry toujours objet propre, label string
  if (parsed && typeof parsed === 'object') {
    const p = parsed as Record<string, unknown>
    // items doit être un array
    if (!Array.isArray(p.items)) p.items = []
    // Normalise chaque item
    p.items = (p.items as unknown[]).map(item => {
      if (!item || typeof item !== 'object') return null
      const it = item as Record<string, unknown>
      return {
        recipeId: typeof it.recipeId === 'string' ? it.recipeId : '',
        geometry: normalizeGeometry(it.geometry),
        label: typeof it.label === 'string' ? it.label : undefined,
      }
    }).filter((x: unknown) => x !== null && (x as { recipeId: string }).recipeId !== '')
    // Assumptions / questions : arrays de strings
    if (!Array.isArray(p.assumptions)) p.assumptions = []
    if (!Array.isArray(p.questions)) p.questions = []
    p.assumptions = (p.assumptions as unknown[]).filter((x): x is string => typeof x === 'string')
    p.questions = (p.questions as unknown[]).filter((x): x is string => typeof x === 'string')
    // chantierProfile : objet ou absent (Zod gère l'optionnel)
    if (p.chantierProfile !== undefined && (!p.chantierProfile || typeof p.chantierProfile !== 'object')) {
      delete p.chantierProfile
    }
  }

  let result: ExtractionResult
  try {
    result = ExtractionResultSchema.parse(parsed)
  } catch (zodErr) {
    // En cas d'échec de validation (cas rare après normalisation), on renvoie une extraction vide avec un message
    // lisible — pas un crash. Le détail de Zod part dans les journaux (Sentry), jamais à l'écran de l'artisan.
    journaliser(() => logger.error(
      '[estimation-materiaux] extraction : réponse de l’IA refusée par le schéma',
      { module: MODULE_JOURNAL, modele: response.model },
      zodErr,
    ))
    return {
      items: [],
      assumptions: isPt
        ? [
            'A IA devolveu uma resposta malformada.',
            'Tente novamente com uma descrição mais precisa (superfície, espessura, material).',
          ]
        : [
            "L'IA a retourné une réponse malformée.",
            'Réessayez avec une description plus précise (surface, épaisseur, matériau).',
          ],
      questions: isPt
        ? [
            'Pode precisar o tipo de obra (laje, parede, divisória, azulejo, pintura…)?',
            'Qual a superfície ou comprimento linear em metros?',
            'Qual a espessura / altura, se relevante?',
          ]
        : [
            'Pouvez-vous préciser le type d\'ouvrage (dalle, mur, cloison, carrelage, peinture…) ?',
            'Quelle surface ou linéaire en mètres ?',
            'Quelle épaisseur / hauteur si pertinente ?',
          ],
    }
  }

  if (wasTruncated) {
    result.assumptions.push(
      isPt
        ? '⚠️ Resposta da IA truncada (max_tokens atingido) — algumas obras podem estar em falta. Relance dividindo a obra em 2-3 descrições mais curtas.'
        : "⚠️ Réponse IA tronquée (max_tokens atteint) — certains ouvrages peuvent manquer. Relancez en décomposant le chantier en 2-3 descriptions plus courtes."
    )
  }

  // Filtrer les recipeId inconnus (safety) + scope pays/trades si fourni.
  // Ceinture + bretelles : même si le LLM a triché en proposant une recette
  // hors périmètre, on la rejette ici (anti-abus multi-tenant).
  const scopedRecipes = allRecipes.filter(r => {
    if (scope?.country && r.country && r.country !== scope.country) return false
    if (scope?.trades && scope.trades.length > 0 && !scope.trades.includes(r.trade)) return false
    return true
  })
  const validIds = new Set(scopedRecipes.map(r => r.id))
  const unknownIds = result.items.filter(i => !validIds.has(i.recipeId)).map(i => i.recipeId)
  if (unknownIds.length > 0) {
    const reason = isPt
      ? (scope?.trades && scope.trades.length > 0
          ? `fora do âmbito de especialidades autorizado (${scope.trades.join(', ')})`
          : 'desconhecidas')
      : (scope?.trades && scope.trades.length > 0
          ? `hors périmètre métier autorisé (${scope.trades.join(', ')})`
          : 'inconnues')
    result.assumptions.push(isPt
      ? `Receitas ${reason} ignoradas: ${unknownIds.join(', ')}`
      : `Recettes ${reason} ignorées : ${unknownIds.join(', ')}`)
    result.items = result.items.filter(i => validIds.has(i.recipeId))
  }

  // Post-validation : pour chaque item, vérifier que la géométrie contient
  // les dimensions requises par les matériaux (thickness, height, perimeter).
  // Si une dimension critique manque, ajoute une question de relance pour que
  // l'utilisateur la renseigne AVANT calcul (évite résultats à 0 surprises).
  for (const item of result.items) {
    const recipe = allRecipes.find(r => r.id === item.recipeId)
    if (!recipe) continue

    const needsThickness = recipe.materials.some(m => m.geometryMultiplier === 'thickness')
    const needsHeight = recipe.materials.some(m => m.geometryMultiplier === 'height')
    const needsPerimeter = recipe.materials.some(m => m.geometryMultiplier === 'perimeter')

    if (needsThickness && item.geometry.thickness === undefined) {
      result.questions.push(
        isPt
          ? `Qual a espessura (em cm) para "${recipe.name}"? Sem este valor, o cálculo dos materiais ligados ao volume (betão, cimento, água, brita, areia) é impossível.`
          : `Quelle épaisseur (en cm) pour "${recipe.name}" ? Sans cette valeur, le calcul des matériaux liés au volume (béton, ciment, eau, gravier, sable) est impossible.`
      )
    }
    if (needsHeight && item.geometry.height === undefined && !item.geometry.length) {
      result.questions.push(
        isPt
          ? `Qual a altura para "${recipe.name}"?`
          : `Quelle hauteur pour "${recipe.name}" ?`
      )
    }
    if (needsPerimeter && item.geometry.perimeter === undefined
        && !(item.geometry.length && item.geometry.width)) {
      result.assumptions.push(
        isPt
          ? `"${recipe.name}": perímetro não calculável — alguns acessórios (juntas, fitas, cintas periféricas) sairão a 0.`
          : `"${recipe.name}" : périmètre non calculable — certains accessoires (joints, bandes, chaînages périphériques) sortiront à 0.`
      )
    }
  }

  return result
}

export function extractionToEstimationInput(
  extraction: ExtractionResult,
  projectName?: string,
  profileFallback?: ChantierProfile
): EstimationInput {
  const input: EstimationInput = {
    projectName,
    items: extraction.items,
    chantierProfile: (extraction.chantierProfile as ChantierProfile | undefined) ?? profileFallback,
  }
  return EstimationInputSchema.parse(input)
}
