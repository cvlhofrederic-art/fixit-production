import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { getAuthUser, isProSocieteRole } from '@/lib/auth-helpers'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { appelerIA, iaTexteDisponible } from '@/lib/ai/relais'
import { logger } from '@/lib/logger'

export const maxDuration = 30

// ── Validation ───────────────────────────────────────────────────────────────
// Schéma borné (constat F16 du test d'intrusion du 18/12/2026) : chaque texte reçu part dans le prompt d'une
// génération de 8 000 jetons ; lots, références et qualifications n'avaient aucune borne. Les bornes laissent passer
// toute demande de l'écran Sous-traitance DC4 (components/dashboard/btp/SousTraitanceDC4Section.tsx). Les champs
// inconnus (« designation » des lots envoyés par l'écran) sont écartés, comme avant ils étaient ignorés.

const lotSchema = z.object({
  numero: z.string().max(20),
  intitule: z.string().max(300).optional(),
  montantEstime: z.number().optional(),
  description: z.string().max(500).optional(),
})

const companyDataSchema = z.object({
  raisonSociale: z.string().max(200).optional(),
  siret: z.string().max(20).optional(),
  nif: z.string().max(20).optional(),
  qualifications: z.array(z.string().max(200)).max(20).optional(),
  effectif: z.number().optional(),
  caAnnuel: z.number().optional(),
  references: z.array(z.string().max(300)).max(20).optional(),
  assuranceDecennale: z.boolean().optional(),
  alvaraClasse: z.string().max(20).optional(),
})

const dceRequestSchema = z.object({
  country: z.enum(['FR', 'PT']),
  projectType: z.string().min(1).max(200),
  projectDescription: z.string().min(1).max(5000),
  lots: z.array(lotSchema).min(1).max(50),
  budget: z.number().positive(),
  deadline: z.string().min(1).max(50),
  companyData: companyDataSchema.optional(),
  documents: z.array(z.string().max(200)).max(30).optional(),
})

type DCERequest = z.infer<typeof dceRequestSchema>

/** Message rendu pour le premier champ refusé par le schéma (sans détail interne). */
const MESSAGES_CHAMP: Record<string, string> = {
  country: 'country requis (FR ou PT)',
  projectType: 'projectType requis (200 caractères au plus)',
  projectDescription: 'projectDescription requis (max 5000 caractères)',
  lots: 'lots requis (de 1 à 50 lots, textes bornés)',
  budget: 'budget requis (nombre positif)',
  deadline: 'deadline requis (date string)',
  companyData: 'companyData invalide (textes trop longs ou listes de plus de 20 éléments)',
  documents: 'documents invalide (30 noms de 200 caractères au plus)',
}

function validateDCERequest(body: unknown): { success: true; data: DCERequest } | { success: false; error: string } {
  const lu = dceRequestSchema.safeParse(body)
  if (lu.success) return { success: true, data: lu.data }
  return { success: false, error: MESSAGES_CHAMP[String(lu.error.issues[0]?.path[0] ?? '')] ?? 'Corps de requête invalide' }
}

// ── System prompt ────────────────────────────────────────────────────────────

function buildDCESystemPrompt(data: DCERequest): string {
  const isFR = data.country === 'FR'
  const fmt = (v: number) =>
    new Intl.NumberFormat(isFR ? 'fr-FR' : 'pt-PT', { style: 'currency', currency: 'EUR' }).format(v)

  const lotsDescription = data.lots
    .map((l) => `  - Lot ${l.numero} : ${l.intitule}${l.montantEstime ? ` (estimé ${fmt(l.montantEstime)})` : ''}${l.description ? ` — ${l.description}` : ''}`)
    .join('\n')

  const companyBlock = data.companyData
    ? `
DONNÉES DE L'ENTREPRISE CANDIDATE :
- Raison sociale : ${data.companyData.raisonSociale || 'Non renseigné'}
- ${isFR ? 'SIRET' : 'NIF'} : ${(isFR ? data.companyData.siret : data.companyData.nif) || 'Non renseigné'}
- Qualifications : ${data.companyData.qualifications?.join(', ') || 'Non renseignées'}
- Effectif : ${data.companyData.effectif || 'Non renseigné'}
- CA annuel : ${data.companyData.caAnnuel ? fmt(data.companyData.caAnnuel) : 'Non renseigné'}
- Références : ${data.companyData.references?.join(', ') || 'Aucune'}
- Assurance décennale : ${data.companyData.assuranceDecennale ? 'Oui' : 'Non renseigné'}
${!isFR && data.companyData.alvaraClasse ? `- Alvará classe : ${data.companyData.alvaraClasse}` : ''}`
    : ''

  const docsBlock = data.documents?.length
    ? `\nDOCUMENTS DCE FOURNIS : ${data.documents.join(', ')}`
    : ''

  const reglementationFR = `
RÉGLEMENTATION MARCHÉS PUBLICS FRANCE :
- Code de la commande publique (CCP) 2019 + décrets 2024-2025
- Seuils MAPA : travaux < 100 000 € HT (sans publicité ni mise en concurrence possible < 40 000 €)
- Seuils formalisés : travaux ≥ 5 538 000 € HT (appel d'offres obligatoire)
- Pièces administratives : DC1 (lettre de candidature), DC2 (capacités du candidat), DC4 (sous-traitance)
- Mémoire technique : pièce maîtresse de notation (40-60% de la note habituellement)
- Retenue de garantie : 5% max (art. R2191-32 CCP), libérée à réception + 1 an
- Garantie à première demande : substituable à la retenue de garantie
- Sous-traitance : déclaration obligatoire DC4, paiement direct obligatoire > seuil
- Délai global de paiement : 30 jours (collectivités), 60 jours (EP santé)
- Avance forfaitaire : 20% si marché > 50 000 € HT et durée > 2 mois
- Variation prix : clause obligatoire si marché > 3 mois (actualisation ou révision)
- Assurances obligatoires : décennale + RC professionnelle
- Qualibat / OPQIBI / RGE selon nature des travaux`

  const reglementationPT = `
REGULAMENTAÇÃO CONTRATAÇÃO PÚBLICA PORTUGAL :
- Código dos Contratos Públicos (CCP) — DL 18/2008, revisão 2023
- Ajuste direto : < 30 000 € (regime simplificado < 5 000 €)
- Consulta prévia : < 150 000 € (obras)
- Concurso público : ≥ 150 000 € (obras), ≥ 75 000 € (bens/serviços)
- Concurso limitado por prévia qualificação : obras complexas
- Habilitação : certidão permanente, declaração IRS/IRC, certidão SS e AT
- Título do IMPIC obrigatório : alvará com a classe (1ª a 9ª) e as subcategorias da obra, ou certificado de empreiteiro de obras públicas, só até 40 000 € e nas subcategorias do anexo II da Lei n.º 41/2015
  Classes: 1 (≤200k€), 2 (≤400k€), 3 (≤800k€), 4 (≤1,6M€), 5 (≤3,2M€)...
- Caução : 5% do preço contratual (garantia bancária, seguro-caução, depósito)
- Prazo de pagamento : 30 dias (entidades públicas), 60 dias (saúde)
- Adiantamento : possível até 30% do preço contratual
- Revisão de preços : cláusula obrigatória se prazo > 12 meses
- Seguro de responsabilidade civil profissional obrigatório
- Declaração de subcontratação obrigatória`

  return `Tu es un expert senior en analyse de DCE (Dossiers de Consultation des Entreprises) pour le secteur BTP. Tu maîtrises parfaitement la réglementation des marchés publics et privés ${isFR ? 'en France' : 'au Portugal'}.

CONTEXTE DU MARCHÉ À ANALYSER :
- Pays : ${isFR ? 'France' : 'Portugal'}
- Type de projet : ${data.projectType}
- Description : ${data.projectDescription}
- Budget estimé : ${fmt(data.budget)}
- Date limite de remise : ${data.deadline}
- Lots :
${lotsDescription}
${companyBlock}${docsBlock}

${isFR ? reglementationFR : reglementationPT}

INSTRUCTIONS — Analyse complète en 8 sections :

Tu dois produire une réponse JSON strictement structurée avec ces 8 clés :

1. "analyseMarche" : {
   "nature" : string (type de marché : travaux, fournitures, services, mixte),
   "localisation" : string,
   "complexite" : "faible" | "moyenne" | "élevée" | "très élevée",
   "risquesPrincipaux" : string[] (5 risques identifiés),
   "criteresProbables" : [{ "critere": string, "ponderationEstimee": string }],
   "analyse" : string (synthèse 3-5 phrases)
}

2. "exigencesAdministratives" : {
   "documentsObligatoires" : string[] (${isFR ? 'DC1, DC2, DC4, attestations, etc.' : 'habilitação, certidões, alvará, etc.'}),
   "certifications" : string[] (qualifications requises ou recommandées),
   "delais" : { "remise": string, "validiteOffre": string, "executionEstimee": string },
   "garanties" : { "type": string, "montant": string, "duree": string },
   "pointsVigilance" : string[] (pièges fréquents dans la constitution du dossier)
}

3. "strategieReponse" : {
   "axeTechnique" : string (différenciation technique proposée),
   "axePrix" : string (positionnement tarifaire recommandé),
   "axeDelais" : string (optimisation planning proposée),
   "recommandations" : string[] (5-8 recommandations concrètes)
}

4. "memoireTechnique" : {
   "sections" : [
     { "titre": string, "contenu": string, "pointsCles": string[] }
   ] (8 sections : présentation entreprise, compréhension du besoin, méthodologie, moyens humains, moyens matériels, planning, qualité/sécurité/environnement, références similaires)
}

5. "analyseFinanciere" : {
   "coherenceBPU" : string (analyse de cohérence du Bordereau de Prix Unitaires),
   "anomaliesPrix" : string[] (prix anormalement bas ou hauts identifiés),
   "margeRecommandee" : string,
   "optimisations" : string[] (leviers de réduction de coûts sans dégrader la qualité),
   "risquesFinanciers" : string[]
}

6. "sousTraitance" : {
   "lotsAExternaliser" : string[] (lots ou parties recommandées en sous-traitance),
   "justification" : string,
   "documentRequis" : string (${isFR ? 'DC4 + acte spécial' : 'declaração de subcontratação'}),
   "precautions" : string[]
}

7. "scoring" : {
   "noteGlobale" : number (score de compétitivité /100),
   "probabiliteGain" : string (pourcentage estimé de chances de gagner),
   "forces" : string[],
   "faiblesses" : string[],
   "actionsAmelioratrices" : string[] (actions pour gagner 10-15 points)
}

8. "checklistPreDepot" : {
   "items" : [
     { "categorie": string, "element": string, "obligatoire": boolean, "statut": "à_vérifier" }
   ] (liste exhaustive des vérifications avant dépôt)
}

RÈGLES :
- Réponds UNIQUEMENT en JSON valide, pas de texte avant ou après.
- Sois précis et actionnable. Chaque recommandation doit être directement applicable.
- Adapte le vocabulaire réglementaire au pays (${isFR ? 'France — CCP' : 'Portugal — CCP/DL 18/2008'}).
- Si des informations manquent, indique-le dans les sections concernées et fournis des valeurs par défaut raisonnables.
- Les montants doivent être en euros, formatés selon la locale ${isFR ? 'fr-FR' : 'pt-PT'}.`
}

// ── POST handler ─────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  try {
    // Rate limiting — 5 req/min (analyse lourde)
    const ip = getClientIP(request)
    if (!(await checkRateLimit(ip, 5, 60_000))) return rateLimitResponse()

    // Auth
    const user = await getAuthUser(request)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    // Réservé aux sociétés BTP, seules à avoir l'écran Sous-traitance DC4 (constat F16 : tout compte, client compris).
    if (!isProSocieteRole(user)) return NextResponse.json({ error: 'Réservé aux comptes de société' }, { status: 403 })

    const rawBody = await request.json()
    const v = validateDCERequest(rawBody)
    if (!v.success) {
      return NextResponse.json({ error: v.error }, { status: 400 })
    }
    const data = v.data

    if (!(await iaTexteDisponible())) {
      return NextResponse.json(
        { error: 'L’analyse par IA est indisponible pour le moment. Réessayez plus tard.' },
        { status: 503 }
      )
    }

    const systemPrompt = buildDCESystemPrompt(data)

    const userMessage = `Analyse ce DCE et produis le JSON structuré avec les 8 sections demandées.

Projet : ${data.projectType} — ${data.projectDescription}
Budget : ${data.budget} €
Deadline : ${data.deadline}
Pays : ${data.country}
Nombre de lots : ${data.lots.length}
${data.companyData?.raisonSociale ? `Entreprise candidate : ${data.companyData.raisonSociale}` : 'Aucune donnée entreprise fournie — utilise des valeurs génériques.'}`

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage },
    ]

    // Groq, puis Workers AI en relais. Long rapport non streamé (8 000 jetons) : 90 s pour l'ensemble.
    const groqData = await appelerIA(
      {
        messages,
        temperature: 0.15,
        max_tokens: 8000,
        response_format: { type: 'json_object' },
      },
      { contexte: 'dce-analyse', maxRetries: 2, budgetMs: 90_000 }
    )

    const rawContent = groqData.choices?.[0]?.message?.content
    if (!rawContent) {
      logger.error('[dce-analyse] Empty AI response')
      return NextResponse.json(
        { error: 'Réponse vide du modèle IA. Réessayez.' },
        { status: 502 }
      )
    }

    // Parse and validate JSON structure
    let analysis: Record<string, unknown>
    try {
      analysis = JSON.parse(rawContent)
    } catch {
      logger.error('[dce-analyse] Invalid JSON from AI:', rawContent.substring(0, 200))
      return NextResponse.json(
        { error: 'Réponse IA mal formatée. Réessayez.' },
        { status: 502 }
      )
    }

    const expectedSections = [
      'analyseMarche',
      'exigencesAdministratives',
      'strategieReponse',
      'memoireTechnique',
      'analyseFinanciere',
      'sousTraitance',
      'scoring',
      'checklistPreDepot',
    ]

    const missingSections = expectedSections.filter((s) => !(s in analysis))
    if (missingSections.length > 0) {
      logger.warn('[dce-analyse] Missing sections:', missingSections.join(', '))
    }

    return NextResponse.json({
      analysis,
      meta: {
        country: data.country,
        projectType: data.projectType,
        budget: data.budget,
        lotsCount: data.lots.length,
        tokens: groqData.usage?.total_tokens || 0,
        missingSections: missingSections.length > 0 ? missingSections : undefined,
      },
    })
  } catch (err) {
    logger.error('[dce-analyse] Unexpected error:', err)
    return NextResponse.json(
      { error: 'Erreur interne. Réessayez dans quelques instants.' },
      { status: 500 }
    )
  }
}
