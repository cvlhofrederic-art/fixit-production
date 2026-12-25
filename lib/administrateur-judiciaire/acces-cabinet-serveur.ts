/**
 * Accès réservé au cabinet : contrôle serveur unique du module, appliqué dans le layout de la page
 * (app/(commun)/administrateur-judiciaire/layout.tsx) et dans ses trois routes d'API (agent, outils, ordres-prestataire).
 * La règle est dans acces-cabinet.ts ; ce module relit, à CHAQUE appel et sans cache :
 * - la session (cookie) ;
 * - la liste fermée AJ_CABINETS_AUTORISES (getSecret : secret du Worker posé par `wrangler secret put`) ;
 * - pour un collaborateur (syndic_*), ses lignes ACTIVES de syndic_team_members : un retrait ou une désactivation vaut dès
 *   l'appel suivant (resolveCabinetId de lib/auth-helpers.ts garde 60 s et se replie sur l'identifiant du compte : il
 *   n'est pas utilisé ici).
 * Fermé par défaut : lecture de l'équipe en erreur → refus. Journaux sans donnée personnelle (contexte, motif, code).
 * middleware.ts n'est pas modifié : il reste le premier barrage, par le rôle seul.
 */
import type { User } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { getUserRole, isSuperAdmin } from '@/lib/auth-helpers'
import { getSecret } from '@/lib/env'
import { logger } from '@/lib/logger'
import { supabaseAdmin } from '@/lib/supabase-server'
import { createServerSupabaseClient } from '@/lib/supabase-server-component'
import {
  VARIABLE_CABINETS_AJ,
  decisionAccesAJ,
  lireCabinetsAutorisesAJ,
  type MotifRefusAJ,
  type ProfilAccesAJ,
} from '@/lib/administrateur-judiciaire/acces-cabinet'

/** Point d'entrée contrôlé (journaux). */
export type ContexteAccesAJ = 'page' | 'agent' | 'outils' | 'ordres-prestataire'

export type ControleAccesAJ =
  | { acces: 'autorise'; user: User; cabinetId: string; profil: ProfilAccesAJ }
  | { acces: 'connexion' }
  | { acces: 'refuse'; motif: MotifRefusAJ }

const JOURNAL = '[administrateur-judiciaire/acces]'

/** Cabinets des lignes actives du compte (deux suffisent à décider) ; null : lecture en erreur, journalisée. */
async function lignesActivesDuCompte(userId: string, contexte: ContexteAccesAJ): Promise<string[] | null> {
  try {
    const { data, error } = await supabaseAdmin
      .from('syndic_team_members')
      .select('cabinet_id')
      .eq('user_id', userId)
      .eq('is_active', true)
      .limit(2)
    if (error) {
      logger.error(`${JOURNAL} lecture de l’équipe en erreur`, { contexte, code: error.code ?? null })
      return null
    }
    return ((data ?? []) as Array<{ cabinet_id: unknown }>).map((l) => (typeof l.cabinet_id === 'string' ? l.cabinet_id : ''))
  } catch (err) {
    logger.error(`${JOURNAL} lecture de l’équipe impossible`, { contexte, erreur: err instanceof Error ? err.name : 'inconnue' })
    return null
  }
}

/** Décision pour le compte de la session. */
export async function controlerAccesAJ(contexte: ContexteAccesAJ): Promise<ControleAccesAJ> {
  const supabase = await createServerSupabaseClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { acces: 'connexion' }

  const superAdminVerifie = isSuperAdmin(user)
  let lignesActives: string[] = []
  if (!superAdminVerifie && getUserRole(user).startsWith('syndic_')) {
    const lues = await lignesActivesDuCompte(user.id, contexte)
    if (!lues) {
      logger.warn(`${JOURNAL} accès refusé`, { contexte, motif: 'erreur_lecture' })
      return { acces: 'refuse', motif: 'erreur_lecture' }
    }
    lignesActives = lues
  }

  const cabinetsAutorises = lireCabinetsAutorisesAJ(await getSecret(VARIABLE_CABINETS_AJ))
  const decision = decisionAccesAJ({ compte: user, superAdminVerifie, cabinetsAutorises, lignesActives })
  if (decision.acces === 'autorise') return { ...decision, user }
  logger.warn(`${JOURNAL} accès refusé`, { contexte, motif: decision.motif })
  return decision
}

export type ControleRouteAJ = { ok: true; user: User; cabinetId: string } | { ok: false; reponse: NextResponse }

/**
 * Contrôle d'une route d'API du module. Sans session ou rôle hors syndic : 401 non_autorise, comme avant. Compte refusé
 * (cabinet hors liste, collaborateur retiré ou désactivé, super administrateur non vérifié…) : 403 acces_refuse, sans le
 * motif. L'écran garde ses messages actuels (ils dépendent du seul code HTTP).
 */
export async function controlerAccesRouteAJ(contexte: ContexteAccesAJ): Promise<ControleRouteAJ> {
  const controle = await controlerAccesAJ(contexte)
  if (controle.acces === 'autorise') return { ok: true, user: controle.user, cabinetId: controle.cabinetId }
  if (controle.acces === 'connexion' || controle.motif === 'role_non_admis') {
    return { ok: false, reponse: NextResponse.json({ error: 'non_autorise' }, { status: 401 }) }
  }
  return { ok: false, reponse: NextResponse.json({ error: 'acces_refuse' }, { status: 403 }) }
}
