/**
 * Comptes utilisateurs d'une société BTP : ce que rend /api/pro/team, les autorisations d'un membre et les refus du
 * serveur en clair. Sans React ni réseau.
 */
import type { AccessLevel, ProTeamRole } from '@/lib/permissions'
import { getDefaultPermissionsForRole, getEffectivePermissions } from '@/lib/permissions'
import { MESSAGES_REFUS_DOCUMENTS } from '@/lib/documents/messages-refus'

/** Écart d'un membre avec les droits par défaut de son rôle. */
export interface Derogation { module_id: string; access_level: string }

/** Niveau d'accès de chaque module. */
export type Niveaux = Record<string, AccessLevel>

export interface CompteEquipe {
  id: string
  email: string
  full_name: string
  phone: string
  role: ProTeamRole
  /** Catégorie professionnelle affichée (titre libre) ; sans effet sur les droits. */
  job_title?: string | null
  assigned_chantiers: string[]
  invite_sent_at: string | null
  accepted_at: string | null
  last_login_at: string | null
  is_active: boolean
  created_at: string
  permission_overrides: Derogation[]
}

export interface Invitation {
  email: string
  full_name: string
  phone: string
  memberRole: ProTeamRole
  job_title: string
}

/** Réponse du serveur à une écriture. */
export interface ReponseEquipe {
  reussi: boolean
  /** Code HTTP ; 0 quand aucune réponse n'est arrivée. */
  statut: number
  corps: { error?: string; code?: string; member?: { email?: unknown }; email_sent?: boolean }
}

export interface TexteBilingue { pt: string; fr: string }

/** Refus de /api/pro/team qui portent un code stable (app/api/pro/team/route.ts, REFUS_EQUIPE), traduits ici. */
export const MESSAGES_EQUIPE: Readonly<Record<string, TexteBilingue>> = {
  deja_membre: {
    pt: 'Este e-mail já está na sua equipa (membro ou convite pendente).',
    fr: 'Cet email est déjà membre de votre équipe',
  },
  societe_non_resolue: {
    pt: 'A sua conta não está associada a nenhuma empresa ativa. Peça ao gerente titular que verifique o seu acesso.',
    fr: "Votre compte n'est rattaché à aucune société active. Demandez au gérant titulaire de vérifier votre accès.",
  },
  perimetre_illisible: {
    pt: 'Não foi possível verificar o seu acesso à empresa neste momento. Tente novamente dentro de instantes.',
    fr: "Votre accès à la société n'a pas pu être vérifié pour le moment. Réessayez dans un instant.",
  },
  droits_equipe_illisibles: MESSAGES_REFUS_DOCUMENTS.droits_equipe_illisibles,
  gerant_reserve: {
    pt: 'Só o gerente titular da empresa pode criar, alterar ou retirar um gerente.',
    fr: 'Seul le gérant titulaire de la société peut créer, modifier ou retirer un gérant.',
  },
  sa_propre_ligne: {
    pt: 'Não pode alterar as suas próprias permissões nem o seu próprio acesso.',
    fr: 'Vous ne pouvez pas modifier vos propres droits ni votre propre accès.',
  },
  gerant_lie: {
    pt: 'Um gerente não se elimina: desative-o (a desativação pode ser revertida, a eliminação não).',
    fr: 'Un gérant ne se supprime pas : désactivez-le (la désactivation se défait, la suppression non).',
  },
  gerant_tous_droits: {
    pt: 'Um gerente tem todas as permissões: não se restringem módulo a módulo.',
    fr: 'Un gérant a tous les droits : ses permissions ne se restreignent pas module par module.',
  },
}

/** Mêmes dérogations (module et niveau), dans n'importe quel ordre. */
function memesDerogations(a: Derogation[], b: Derogation[]): boolean {
  const cle = (liste: Derogation[]) => liste.map(d => `${d.module_id}:${d.access_level}`).sort((x, y) => x.localeCompare(y)).join('|')
  return cle(a) === cle(b)
}

/** Droits réels d'un membre : ceux de son rôle, puis ses dérogations. */
export function niveauxDuCompte(compte: Pick<CompteEquipe, 'role' | 'permission_overrides'>): Niveaux {
  return getEffectivePermissions(
    compte.role,
    compte.permission_overrides?.map(d => ({ module_id: d.module_id, access_level: d.access_level as AccessLevel })) || [],
  )
}

/** Ce que l'enregistrement d'un membre envoie : seulement ce qui a changé. */
export interface ModificationsDuCompte { permissions?: Derogation[]; job_title?: string }

/**
 * La catégorie (texte vide = retirée) et les dérogations qui ont changé ; null quand rien n'a changé. Les renvoyer
 * inchangées comptait comme une modification de droits, refusée sur sa propre ligne : le titulaire ne pouvait plus
 * saisir sa propre catégorie.
 */
export function modificationsDuCompte(compte: CompteEquipe, niveaux: Niveaux, categorie: string): ModificationsDuCompte | null {
  const defauts = getDefaultPermissionsForRole(compte.role)
  const derogations = Object.entries(niveaux)
    .filter(([moduleId, niveau]) => defauts[moduleId] !== niveau)
    .map(([module_id, access_level]) => ({ module_id, access_level }))
  const categorieModifiee = categorie.trim() !== (compte.job_title ?? '')
  const derogationsModifiees = !memesDerogations(derogations, compte.permission_overrides ?? [])
  if (!categorieModifiee && !derogationsModifiees) return null
  return { ...(derogationsModifiees ? { permissions: derogations } : {}), ...(categorieModifiee ? { job_title: categorie } : {}) }
}

/** Adresse que le serveur a retenue pour une invitation (en minuscules, sans espaces). */
export const adresseInvitee = ({ corps }: ReponseEquipe, saisie: string): string => (
  typeof corps.member?.email === 'string' ? corps.member.email : saisie.trim().toLowerCase())
