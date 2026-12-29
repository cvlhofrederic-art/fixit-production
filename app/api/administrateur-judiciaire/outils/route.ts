// app/api/administrateur-judiciaire/outils/route.ts
//
// Outils IA de la succursale Administrateur judiciaire sur Claude Sonnet 5.5 :
// - « analyse-devis » : contrôle d'un devis ou d'une facture collé(e) en texte (Technique & travaux) ;
// - « redaction-pv » : projet de procès-verbal d'assemblée générale (Outils IA › Rédaction de PV) ;
// - « saisie-facture » : lecture d'une facture fournisseur, image ou PDF de 4 Mo au plus (Outils IA › Saisie de factures).
// Même garde que la route des agents (app/api/administrateur-judiciaire/agent) : accès réservé au cabinet
// (lib/administrateur-judiciaire/acces-cabinet-serveur.ts), limite de débit, données personnelles (e-mails, téléphones,
// IBAN, adresses) masquées avant le modèle et rétablies dans la réponse. Décision du 18/12/2026 : les noms des personnes
// et des prestataires sont remplacés par des pseudonymes DANS LE NAVIGATEUR, avant l'envoi
// (lib/administrateur-judiciaire/ia/envoi-ia.ts) ; le serveur ne les pose plus, ne connaît aucun nom et n'en rétablit
// aucun. Il exige le marqueur de protocole (ia/format-pseudonymes.ts).
// Le fichier de la facture n'est ni masqué ni pseudonymisé (le base64 serait altéré, et le fournisseur est justement ce
// qu'il faut y lire) : le serveur et le modèle voient la pièce entière. Elle ne part ni dans les journaux ni dans
// Langfuse, qui ne reçoit, pour chaque outil, que des métadonnées (tâche, longueurs, nombres, jetons, statut, latence).
// IA par cabinet, en deux niveaux (décision du 18/12/2026, lib/administrateur-judiciaire/autorisation-ia-serveur.ts) :
// le projet de PV demande la liste AJ_CABINETS_IA_TEXTE ; la lecture de facture et l'analyse de devis (pièce entière)
// demandent AJ_CABINETS_IA_PIECES ; compte super administrateur compris. Sinon 403 ia_non_activee : avant toute
// lecture du corps quand les deux niveaux sont fermés, sinon juste après la lecture du seul champ « tache » (elle est
// dans le corps), et toujours avant le masquage, le test de clé, la trace et l'appel au modèle.
import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { controlerAccesRouteAJ } from '@/lib/administrateur-judiciaire/acces-cabinet-serveur'
import { NIVEAU_IA_PAR_FONCTION } from '@/lib/administrateur-judiciaire/autorisation-ia'
import { niveauxIAOuverts, refusIANonActivee } from '@/lib/administrateur-judiciaire/autorisation-ia-serveur'
import { checkRateLimit, getClientIP, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { getSecret } from '@/lib/env'
import { callClaudeWithRetry, ErreurClaude, hasAnthropicKey, type ClaudeCallConfig } from '@/lib/claude'
import type { GroqCallOptions } from '@/lib/groq'
import { traceAgent } from '@/lib/langfuse'
import { sanitizeContextForLLM, resolveSanitizedToken } from '@/lib/ai/sanitize-context'
import { porteLeMarqueur } from '@/lib/administrateur-judiciaire/ia/format-pseudonymes'
import {
  TAILLE_MAX_TEXTE_DEVIS,
  normaliserFactureExtraite,
  verifierDataUrlFacture,
  type FactureExtraite,
  type TacheOutilAJ,
} from '@/lib/administrateur-judiciaire/ia/outils'
import {
  construireDemandeAnalyseDevis,
  construireDemandePv,
  construireDemandeSaisieFacture,
  construirePromptAnalyseDevis,
  construirePromptRedactionPv,
  construirePromptSaisieFacture,
} from '@/lib/administrateur-judiciaire/ia/prompts-outils'

/** Corps de requête maximal (octets) : facture de 4 Mo encodée en base64 (≈ 5,6 Mo) et le reste de la demande. */
const TAILLE_MAX_CORPS = 6_000_000

/** Contexte du PV sérialisé (caractères) : copropriété et mandat, quelques centaines de caractères en pratique. */
const TAILLE_MAX_CONTEXTE = 20_000

/** Budget de réponse (hors réflexion, ajoutée par lib/claude) : le PV est le plus long. */
const MAX_TOKENS: Record<TacheOutilAJ, number> = { 'analyse-devis': 2500, 'redaction-pv': 4000, 'saisie-facture': 800 }

/** Ajoutée à une réponse coupée par max_tokens (italique en astérisques : seule forme rendue par MarkdownIA). */
const MENTION_TRONQUEE = '\n\n*(Réponse interrompue : longueur maximale atteinte. Relancez la demande.)*'

/**
 * Les écrans coupent le devis, les résolutions et le nom du fichier AVANT de poser les pseudonymes, et un pseudonyme
 * peut être plus long que le nom qu'il remplace (« Roc » → « Copropriétaire 12 ») : la marge évite de refuser une
 * demande pour cette seule raison.
 */
const MARGE_TEXTE_DEVIS = 2000
const LONGUEUR_MAX_RESOLUTION = 400
const LONGUEUR_MAX_NOM_FICHIER = 300

/** Posé par le navigateur après les pseudonymes (ia/envoi-ia.ts). */
const Marqueur = z.literal(1)

const DateIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const BodySchema = z.discriminatedUnion('tache', [
  z.object({
    pseudonymes: Marqueur,
    tache: z.literal('analyse-devis'),
    texte: z.string().trim().min(1).max(TAILLE_MAX_TEXTE_DEVIS + MARGE_TEXTE_DEVIS),
    dateDuJour: DateIso.optional(),
  }),
  z.object({
    pseudonymes: Marqueur,
    tache: z.literal('redaction-pv'),
    copropriete: z.string().trim().min(1).max(200),
    resolutions: z.array(z.string().trim().min(1).max(LONGUEUR_MAX_RESOLUTION)).min(1).max(30),
    dateDuJour: DateIso.optional(),
    contexte: z.record(z.string(), z.unknown()).default({}),
  }),
  z.object({
    pseudonymes: Marqueur,
    tache: z.literal('saisie-facture'),
    fichier: z.string().min(1).max(TAILLE_MAX_CORPS),
    nomFichier: z.string().trim().max(LONGUEUR_MAX_NOM_FICHIER).default(''),
    coproprietes: z
      .array(z.object({ nom: z.string().trim().max(200), adresse: z.string().trim().optional() }))
      .default([])
      .transform((liste) =>
        liste
          .filter((c) => c.nom)
          .slice(0, 50)
          .map((c) => ({ nom: c.nom, ...(c.adresse ? { adresse: c.adresse.slice(0, 300) } : {}) })),
      ),
  }),
])

type Corps = z.infer<typeof BodySchema>

/** Le seul champ lu avant le contrôle du niveau d'IA : la tâche demandée. */
const TacheSchema = z.object({ tache: z.enum(['analyse-devis', 'redaction-pv', 'saisie-facture']) })

/**
 * Requête prête pour Claude : messages, configuration, rétablissement de la réponse et métadonnées de trace (des
 * nombres et des types, aucun texte de la demande).
 */
interface Demande {
  opts: GroqCallOptions
  config: ClaudeCallConfig
  /** Texte du modèle → données masquées rétablies (table en mémoire, le temps de la requête). Les pseudonymes restent. */
  retablir: (texte: string) => string
  trace: Record<string, string | number>
}

const erreur = (code: string, status: number) => NextResponse.json({ error: code }, { status })

/**
 * Données masquées (e-mails, téléphones, IBAN, adresses selon `options`) ; `retablir` les remet dans la réponse. Les
 * pseudonymes reçus du navigateur passent tels quels, ses jetons d'e-mail aussi (il les rétablit lui-même).
 */
function masquer<T extends Record<string, unknown>>(donnees: T, options?: Parameters<typeof sanitizeContextForLLM>[1]) {
  const { sanitized: envoi, tokenMap } = sanitizeContextForLLM(donnees, options)
  return { envoi, retablir: (texte: string) => resolveSanitizedToken(texte, tokenMap) ?? texte }
}

export async function POST(req: NextRequest) {
  const ip = getClientIP(req)
  if (!(await checkRateLimit(`aj-outils:${ip}`, 20, 60_000))) return rateLimitResponse()

  // Accès réservé au cabinet : 401 sans session ou hors syndic, 403 pour un compte refusé.
  const acces = await controlerAccesRouteAJ('outils')
  if (!acces.ok) return acces.reponse
  const { user } = acces

  // IA par cabinet : les deux niveaux fermés → refus avant toute lecture du corps.
  const ia = await niveauxIAOuverts(acces.cabinetId)
  if (!ia.texte && !ia.pieces) return refusIANonActivee('outils', 'tous')

  if (Number(req.headers.get('content-length') ?? 0) > TAILLE_MAX_CORPS) return erreur('fichier_trop_volumineux', 413)
  const brut = await req.text().catch(() => '')
  if (brut.length > TAILLE_MAX_CORPS) return erreur('fichier_trop_volumineux', 413)
  let json: unknown = null
  try {
    json = JSON.parse(brut)
  } catch (err) {
    // Ni le message de l'erreur ni le corps : le message de JSON.parse cite les premiers caractères du corps.
    logger.warn('[administrateur-judiciaire/outils] corps JSON illisible', { type: err instanceof Error ? err.name : 'inconnu', longueur: brut.length })
  }

  // Niveau de la tâche fermé → refus avant le schéma complet, le masquage, le test de clé, la trace et le modèle.
  const tache = TacheSchema.safeParse(json)
  if (!tache.success) return erreur('requete_invalide', 400)
  const niveau = NIVEAU_IA_PAR_FONCTION[tache.data.tache]
  if (!ia[niveau]) return refusIANonActivee('outils', niveau)
  // Page restée ouverte depuis une version qui laissait les pseudonymes au serveur : ses noms seraient en clair.
  if (!porteLeMarqueur(json)) return erreur('pseudonymes_absents', 400)

  const parsed = BodySchema.safeParse(json)
  if (!parsed.success) return erreur('requete_invalide', 400)
  const corps = parsed.data

  const demande = construireDemande(corps)
  if (demande instanceof NextResponse) return demande

  // La lecture d'un fichier n'a pas de secours possible (les modèles de production de Groq ne lisent ni image ni PDF).
  const claudeDisponible = await hasAnthropicKey()
  if (!claudeDisponible && (corps.tache === 'saisie-facture' || !(await getSecret('GROQ_API_KEY')))) {
    return erreur('ia_indisponible', 503)
  }

  try {
    // Trace Langfuse sans aucun texte (devis, PV, facture, réponse, message d'erreur) : seulement des métadonnées.
    const reponse = await traceAgent(
      {
        agent_id: `aj-${corps.tache}`,
        user_id: user.id,
        metadonneesSeules: true,
        metadata: { succursale: 'administrateur-judiciaire', tache: corps.tache, ...demande.trace },
      },
      () => callClaudeWithRetry(demande.opts, demande.config),
    )
    const choix = reponse.choices?.[0]
    const brut = choix?.message?.content?.trim() ?? ''
    if (!brut) return erreur('reponse_vide', 502)

    if (corps.tache === 'saisie-facture') {
      const facture = lireFacture(brut, demande.retablir)
      if (!facture) {
        logger.warn('[administrateur-judiciaire/outils] réponse de saisie illisible', { longueur: brut.length })
        return erreur('reponse_invalide', 502)
      }
      return NextResponse.json({ facture, modele: reponse.model ?? null })
    }

    const texte = demande.retablir(brut) + (choix?.finish_reason === 'length' ? MENTION_TRONQUEE : '')
    return NextResponse.json({ text: texte, modele: reponse.model ?? null })
  } catch (err) {
    if (corps.tache === 'saisie-facture' && err instanceof ErreurClaude && err.statut === 400) {
      logger.warn('[administrateur-judiciaire/outils] fichier refusé par le modèle', { erreur: err.message.slice(0, 200) })
      return erreur('fichier_illisible', 422)
    }
    logger.error('[administrateur-judiciaire/outils] échec de l’appel IA', {
      tache: corps.tache,
      erreur: err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200),
    })
    return erreur('ia_indisponible', 502)
  }
}

function construireDemande(corps: Corps): Demande | NextResponse {
  const dateDuJour =
    ('dateDuJour' in corps && corps.dateDuJour) || new Date().toISOString().slice(0, 10)

  switch (corps.tache) {
    case 'analyse-devis': {
      // Seuls e-mails, téléphones et IBAN sont masqués : l'indice d'adresse rendrait illisibles des lignes de
      // devis (« 25 chemin de câble… ») et les coordonnées d'une entreprise ne sont pas des données personnelles.
      const { envoi, retablir } = masquer({ texte: corps.texte }, { types: ['email', 'phone', 'iban'] })
      return {
        opts: {
          messages: [
            { role: 'system', content: construirePromptAnalyseDevis(dateDuJour) },
            { role: 'user', content: construireDemandeAnalyseDevis(envoi.texte) },
          ],
          max_tokens: MAX_TOKENS['analyse-devis'],
        },
        config: { effort: 'medium' },
        retablir,
        trace: { longueurTexte: corps.texte.length },
      }
    }
    case 'redaction-pv': {
      const tailleContexte = JSON.stringify(corps.contexte).length
      if (tailleContexte > TAILLE_MAX_CONTEXTE) return erreur('contexte_trop_volumineux', 413)
      // Contexte, copropriété et résolutions masqués ensemble (même table).
      const { envoi, retablir } = masquer({
        contexte: corps.contexte,
        copropriete: corps.copropriete,
        resolutions: corps.resolutions,
      })
      return {
        opts: {
          messages: [
            { role: 'system', content: construirePromptRedactionPv(JSON.stringify(envoi.contexte, null, 1), dateDuJour) },
            { role: 'user', content: construireDemandePv(envoi.copropriete, envoi.resolutions) },
          ],
          max_tokens: MAX_TOKENS['redaction-pv'],
        },
        config: { effort: 'medium' },
        retablir,
        trace: { resolutions: corps.resolutions.length, tailleContexte },
      }
    }
    case 'saisie-facture': {
      const fichier = verifierDataUrlFacture(corps.fichier)
      if (!fichier.ok) {
        return fichier.raison === 'taille' ? erreur('fichier_trop_volumineux', 413) : erreur('format_non_pris_en_charge', 400)
      }
      // Adresses d'immeubles en clair : elles servent à reconnaître la copropriété sur la facture (ce ne sont pas des
      // données personnelles) ; seul le nom du fichier est masqué.
      const { envoi, retablir } = masquer({ nomFichier: corps.nomFichier })
      return {
        opts: {
          messages: [
            { role: 'system', content: construirePromptSaisieFacture(JSON.stringify(corps.coproprietes, null, 1)) },
            {
              role: 'user',
              content: [
                // lib/claude convertit la data URL en bloc image (PNG, JPEG, WebP) ou document (PDF).
                { type: 'image_url', image_url: { url: corps.fichier } },
                { type: 'text', text: construireDemandeSaisieFacture(envoi.nomFichier) },
              ],
            },
          ],
          max_tokens: MAX_TOKENS['saisie-facture'],
          response_format: { type: 'json_object' },
        },
        config: { effort: 'low', disableGroqFallback: true },
        retablir,
        trace: { typeFichier: fichier.type, octets: fichier.octets, coproprietes: corps.coproprietes.length },
      }
    }
  }
}

/** JSON de la réponse → facture normalisée, données masquées rétablies dans les textes ; null si illisible. */
function lireFacture(brut: string, retablir: (texte: string) => string): FactureExtraite | null {
  let objet: unknown
  try {
    objet = JSON.parse(brut)
  } catch (err) {
    // Même règle que pour le corps : le message de JSON.parse cite la réponse du modèle, donc parfois un nom lu dans la pièce.
    logger.warn('[administrateur-judiciaire/outils] JSON de saisie invalide', { type: err instanceof Error ? err.name : 'inconnu', longueur: brut.length })
    return null
  }
  const facture = normaliserFactureExtraite(objet)
  if (!facture) return null
  const resolue = Object.entries(facture).map(([cle, valeur]) => [
    cle,
    typeof valeur === 'string' ? retablir(valeur) : valeur,
  ])
  return Object.fromEntries(resolue) as FactureExtraite
}
