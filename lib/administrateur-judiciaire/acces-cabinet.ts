/**
 * Accès réservé au cabinet (point 1 de sécurité de la fiche du 02/12/2026) : règle pure, sans base ni secret.
 * Le contrôle serveur (acces-cabinet-serveur.ts) relit la session, la liste et l'équipe, puis l'applique dans le layout
 * de la page et dans les trois routes d'API du module.
 *
 * Qui entre :
 * - le super administrateur de la plateforme VÉRIFIÉ par isSuperAdmin (rôle app_metadata ET e-mail de la liste
 *   ADMIN_EMAIL / ADMIN_EMAIL_2), jamais en « vue en tant que » : règle de Vitfix Signal (décision du 11/11/2026,
 *   lib/vitfixsignal/acces-espace.ts). Son cabinet reste son identifiant, comme avant ;
 * - le titulaire d'un cabinet (rôle « syndic ») : son identifiant est le cabinet, qui doit figurer dans la liste ;
 * - un collaborateur (rôle syndic_*) : UNE ligne ACTIVE de syndic_team_members ET app_metadata.cabinet_id égal au cabinet
 *   de cette ligne (une ligne seule ne prouve pas l'appartenance, R36 : app/api/syndic/team/route.ts), cabinet listé.
 *   Aucun repli sur la ligne seule ni sur l'identifiant du compte.
 * Tout autre compte est refusé. La « vue en tant que » (_original_role) suit son rôle d'emprunt, sans passe-droit.
 *
 * Liste fermée : variable d'environnement AJ_CABINETS_AUTORISES (identifiants des comptes titulaires, séparés par des
 * virgules), posée hors du dépôt par `wrangler secret put`. Absente, vide ou sans identifiant valable : liste vide, le
 * module n'est ouvert à aucun cabinet (seul le super administrateur vérifié entre).
 */
import { z } from 'zod'

/** Nom de la variable d'environnement de la liste fermée (aucune valeur dans le dépôt). */
export const VARIABLE_CABINETS_AJ = 'AJ_CABINETS_AUTORISES'

const IdentifiantCabinet = z.uuid()

/** Liste fermée lue dans la valeur de la variable : entrées rognées, en minuscules ; toute entrée invalide est écartée. */
export function lireCabinetsAutorisesAJ(valeur: string | null | undefined): ReadonlySet<string> {
  const cabinets = new Set<string>()
  for (const entree of (valeur ?? '').split(',')) {
    const id = entree.trim().toLowerCase()
    if (IdentifiantCabinet.safeParse(id).success) cabinets.add(id)
  }
  return cabinets
}

/** Motif d'un refus (journalisé sans donnée personnelle). */
export type MotifRefusAJ =
  /** Ni syndic, ni syndic_*, ni super_admin (client, artisan, « vue en tant que prestataire »…). */
  | 'role_non_admis'
  /** Rôle super_admin sans e-mail de la liste ADMIN_EMAIL / ADMIN_EMAIL_2. */
  | 'super_admin_non_verifie'
  /** Cabinet absent de la liste fermée. */
  | 'cabinet_non_autorise'
  /** Collaborateur sans app_metadata.cabinet_id (compte invité ancien). */
  | 'membre_sans_cabinet'
  /** Collaborateur sans ligne active (retiré ou désactivé). */
  | 'membre_inactif'
  /** Ligne active d'un autre cabinet que celui de app_metadata.cabinet_id. */
  | 'membre_autre_cabinet'
  /** Collaborateur actif dans plusieurs cabinets. */
  | 'membre_plusieurs_cabinets'
  /** Lecture de l'équipe en erreur : fermé par défaut (contrôle serveur). */
  | 'erreur_lecture'

export type ProfilAccesAJ = 'super_admin' | 'titulaire' | 'membre'

export type DecisionAccesAJ =
  | { acces: 'autorise'; cabinetId: string; profil: ProfilAccesAJ }
  | { acces: 'refuse'; motif: MotifRefusAJ }

export interface EntreeDecisionAccesAJ {
  compte: { id: string; app_metadata?: Record<string, unknown> }
  /** isSuperAdmin(compte) : rôle super_admin ET e-mail de la liste. */
  superAdminVerifie: boolean
  cabinetsAutorises: ReadonlySet<string>
  /** Cabinets des lignes actives de syndic_team_members du compte (lues pour un rôle syndic_* seulement). */
  lignesActives: readonly string[]
}

const refus = (motif: MotifRefusAJ): DecisionAccesAJ => ({ acces: 'refuse', motif })

export function decisionAccesAJ({ compte, superAdminVerifie, cabinetsAutorises, lignesActives }: EntreeDecisionAccesAJ): DecisionAccesAJ {
  if (superAdminVerifie) return { acces: 'autorise', cabinetId: compte.id, profil: 'super_admin' }
  const meta = compte.app_metadata ?? {}
  const role = typeof meta.role === 'string' ? meta.role : ''
  const listee = (cabinet: string) => cabinetsAutorises.has(cabinet.toLowerCase())

  if (role === 'syndic') {
    return listee(compte.id) ? { acces: 'autorise', cabinetId: compte.id, profil: 'titulaire' } : refus('cabinet_non_autorise')
  }
  if (role.startsWith('syndic_')) {
    const cabinetDuCompte = typeof meta.cabinet_id === 'string' ? meta.cabinet_id : ''
    if (!cabinetDuCompte) return refus('membre_sans_cabinet')
    if (lignesActives.length === 0) return refus('membre_inactif')
    if (lignesActives.length > 1) return refus('membre_plusieurs_cabinets')
    const cabinet = lignesActives[0]
    if (cabinet !== cabinetDuCompte) return refus('membre_autre_cabinet')
    return listee(cabinet) ? { acces: 'autorise', cabinetId: cabinet, profil: 'membre' } : refus('cabinet_non_autorise')
  }
  return refus(role === 'super_admin' ? 'super_admin_non_verifie' : 'role_non_admis')
}
