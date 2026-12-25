/**
 * Lecture en base du contexte d'un agent IA BTP (serveur seulement). Mêmes tables, même filtre par société
 * (owner_id = société du compte) et mêmes droits que GET /api/btp : une liste que le rôle d'équipe ne voit pas en
 * entier n'est pas lue, et l'agent reçoit « non accessible ». Aucune écriture.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@/lib/logger'
import { peutEcrireTable, visibiliteListe, type PerimetreBtp } from '@/lib/btp/perimetre-compte'
import { PLAFONDS_LECTURE_BTP } from '@/lib/btp/plafonds-lecture'
import { fusionnerDepenses } from '@/lib/btp/contas-obra'
import { depensesDesContas, type LectureDesContas } from '@/lib/btp/contas-obra-serveur'
import { paysFicheBtp } from '@/lib/btp/pays-societe'
import type { AgentBtp } from './agents'
import {
  LISTES_PAR_AGENT, construireContexteAgentBtp,
  type ContexteAgentBtp, type Lecture, type Ligne, type ListeContexte,
} from './contexte'

interface SourceListe {
  source: string
  colonnes: string
  tri: string
  plafond: number
  /** Ne lire que les lignes des N derniers jours (colonne `date`). */
  depuisJours?: number
}

// `*` comme GET /api/btp quand les colonnes varient selon les migrations appliquées en production ; colonnes nommées
// pour les listes dont une colonne JSON est lourde (contenu et photos des rapports, détail des situations).
const SOURCES: Record<ListeContexte, SourceListe> = {
  // Mêmes plafonds que GET /api/btp pour les chantiers et les dépenses : une dépense rattachée à un chantier lu par
  // l'écran le retrouve ici (le prompt ne montre ensuite que les 80 chantiers les plus récents).
  chantiers: { source: 'chantiers_btp', colonnes: '*', tri: 'created_at', plafond: PLAFONDS_LECTURE_BTP.chantiers },
  membres: { source: 'membres_btp', colonnes: '*', tri: 'nom', plafond: 120 },
  equipes: { source: 'equipes_btp', colonnes: '*, equipe_membres_btp(membre_id)', tri: 'created_at', plafond: 40 },
  pointages: { source: 'pointages_btp', colonnes: '*', tri: 'date', plafond: 500, depuisJours: 30 },
  depenses: { source: 'depenses_btp', colonnes: '*', tri: 'date', plafond: PLAFONDS_LECTURE_BTP.depenses },
  rapports: { source: 'rapports_btp', colonnes: 'id, chantier_id, titre, date, status, created_at', tri: 'created_at', plafond: 12 },
  situations: { source: 'situations_btp', colonnes: 'id, chantier, numero, date, montant_marche, statut, created_at', tri: 'created_at', plafond: 40 },
  retenues: { source: 'retenues_btp', colonnes: '*', tri: 'created_at', plafond: 40 },
  charges_fixes: { source: 'charges_fixes', colonnes: '*', tri: 'categorie', plafond: 60 },
}

/** Date du jour moins `jours`, au format AAAA-MM-JJ. */
function ilYA(aujourdhui: string, jours: number): string {
  const d = new Date(`${aujourdhui}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - jours)
  return d.toISOString().slice(0, 10)
}

async function lireListe(admin: SupabaseClient, societeId: string, cle: ListeContexte, aujourdhui: string): Promise<Lecture> {
  const { source, colonnes, tri, plafond, depuisJours } = SOURCES[cle]
  try {
    let requete = admin.from(source).select(colonnes).eq('owner_id', societeId)
    if (depuisJours) requete = requete.gte('date', ilYA(aujourdhui, depuisJours))
    // Tri croissant pour les noms et les catégories, du plus récent au plus ancien pour le reste.
    const croissant = tri === 'nom' || tri === 'categorie'
    // Une ligne de plus que le maximum : sa présence dit que la liste est coupée.
    const { data, error } = await requete.order(tri, { ascending: croissant }).limit(plafond + 1)
    if (error) {
      logger.warn('[btp-agent] lecture du contexte en échec', { source, code: error.code })
      return 'erreur'
    }
    const lignes = (data ?? []) as unknown as Ligne[]
    return { lignes: lignes.slice(0, plafond), coupee: lignes.length > plafond }
  } catch (err) {
    logger.warn('[btp-agent] lecture du contexte impossible', { source, error: err instanceof Error ? err.message : String(err) })
    return 'erreur'
  }
}

async function lireSociete(admin: SupabaseClient, societeId: string): Promise<ContexteAgentBtp['societe']> {
  try {
    const { data, error } = await admin
      .from('profiles_artisan').select('company_name, legal_form, language').eq('user_id', societeId).limit(1).maybeSingle()
    if (error) {
      // Nom de la société absent : l'agent répond sans, ce n'est pas une donnée dont dépend la réponse.
      logger.warn('[btp-agent] fiche de la société illisible', { code: error.code })
      return {}
    }
    if (!data) return {}
    const fiche = data as { company_name?: unknown; legal_form?: unknown }
    const societe: ContexteAgentBtp['societe'] = {}
    if (typeof fiche.company_name === 'string' && fiche.company_name.trim()) societe.nom = fiche.company_name.trim().slice(0, 120)
    if (typeof fiche.legal_form === 'string' && fiche.legal_form.trim()) societe.formeJuridique = fiche.legal_form.trim().slice(0, 60)
    const pays = paysFicheBtp(data)
    if (pays) societe.pays = pays
    return societe
  } catch (err) {
    logger.warn('[btp-agent] fiche de la société impossible à lire', { error: err instanceof Error ? err.message : String(err) })
    return {}
  }
}

/**
 * Dépenses et contas d'obra, comme GET /api/btp (lib/btp/contas-obra.ts, 06/12/2026) : la conta compte dans les
 * dépenses de l'obra que l'agent résume. Contas illisibles : la liste des dépenses entière est dite illisible, jamais
 * rendue amputée sans le dire.
 */
async function avecLesContas(
  admin: SupabaseClient, societeId: string, depenses: Lecture, contas: LectureDesContas,
): Promise<Lecture> {
  if (depenses === null || depenses === 'erreur') return depenses
  try {
    const lues = await depensesDesContas(admin, societeId, null, contas)
    return {
      lignes: fusionnerDepenses<Ligne>(depenses.lignes, lues.lignes as unknown as Ligne[], { depenses: depenses.coupee, contas: lues.coupee }),
      coupee: depenses.coupee || lues.coupee,
    }
  } catch (err) {
    logger.warn('[btp-agent] contas des obras illisibles', { error: err instanceof Error ? err.message : String(err) })
    return 'erreur'
  }
}

/** Contexte de l'agent pour le compte : listes utiles à cet agent, lues selon les droits du compte. */
export async function lireContexteAgentBtp(params: {
  admin: SupabaseClient
  perimetre: PerimetreBtp
  agent: AgentBtp
  utilisateur?: string
  aujourdhui: string
  /** Contas d'obra ajoutées aux dépenses (lectureDesContas) ; absent ou null : depenses_btp seules. */
  contas?: LectureDesContas | null
}): Promise<ContexteAgentBtp> {
  const { admin, perimetre, agent, aujourdhui, contas } = params
  const listes = LISTES_PAR_AGENT[agent]
  const lire = async (cle: ListeContexte): Promise<Lecture> => {
    if (visibiliteListe(perimetre, cle) !== 'tout') return null
    const lecture = await lireListe(admin, perimetre.societeId, cle, aujourdhui)
    return cle === 'depenses' && contas ? avecLesContas(admin, perimetre.societeId, lecture, contas) : lecture
  }
  const [societe, ...lues] = await Promise.all([lireSociete(admin, perimetre.societeId), ...listes.map(lire)])
  const lectures: Partial<Record<ListeContexte, Lecture>> = {}
  listes.forEach((cle, i) => { lectures[cle] = lues[i] as Lecture })
  return construireContexteAgentBtp({
    agent,
    lectures,
    societe: societe as ContexteAgentBtp['societe'],
    utilisateur: params.utilisateur,
    // Un co-gérant invité (rôle GERANT) a tous les droits : il n'est pas présenté comme un compte limité.
    sousCompte: !perimetre.titulaire && perimetre.roleEquipe !== 'GERANT',
    peutCreerChantier: peutEcrireTable(perimetre, 'chantiers_btp'),
    aujourdhui,
  })
}
