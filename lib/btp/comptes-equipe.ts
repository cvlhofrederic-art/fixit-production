/**
 * Comptes utilisateurs d'une société BTP : ce que rend /api/pro/team, les autorisations d'un membre et les refus du
 * serveur en clair. Sans React ni réseau.
 */
import type { AccessLevel, ProTeamRole } from '@/lib/permissions'
import { getDefaultPermissionsForRole, getEffectivePermissions, isValidProTeamRole, PRO_TEAM_ROLES } from '@/lib/permissions'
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

/** Saisie laissée en attente : les seuls niveaux changés depuis l'ouverture, et la catégorie si elle l'a été. */
export interface RepriseDuCompte { niveaux: Niveaux; categorie?: string }

/**
 * Ce qui n'a pas encore été enregistré ; null quand rien n'a changé. Les autres niveaux n'y sont pas : rouverte plus
 * tard, la fenêtre part de ce que dit la base, pas d'une ancienne copie des droits.
 */
export function repriseDuCompte(compte: CompteEquipe, niveaux: Niveaux, categorie: string): RepriseDuCompte | null {
  const depart = niveauxDuCompte(compte)
  const changes = Object.entries(niveaux).filter(([moduleId, niveau]) => depart[moduleId] !== niveau)
  const autreCategorie = categorie.trim() !== (compte.job_title ?? '')
  if (changes.length === 0 && !autreCategorie) return null
  return { niveaux: Object.fromEntries(changes), ...(autreCategorie ? { categorie } : {}) }
}

/** Rôle, catégorie ou droits différents d'une lecture à l'autre : un autre gérant est passé entre-temps. */
export const compteModifie = (avant: CompteEquipe, apres: CompteEquipe): boolean => (
  avant.role !== apres.role || (avant.job_title ?? '') !== (apres.job_title ?? '')
  || !memesDerogations(avant.permission_overrides ?? [], apres.permission_overrides ?? []))

/** Une invitation que personne n'a encore acceptée n'est pas un compte actif. */
export type StatutDuCompte = 'actif' | 'attente' | 'desactive'

export function statutDuCompte({ is_active: actif, accepted_at: acceptation }: Pick<CompteEquipe, 'is_active' | 'accepted_at'>): StatutDuCompte {
  if (!actif) return 'desactive'
  return acceptation ? 'actif' : 'attente'
}

/** Compte connecté. */
export interface Acteur {
  gerant: boolean
  /** Gérant qui a créé la société : lui seul crée, modifie ou retire un gérant. */
  titulaire: boolean
  /** Adresse de sa session ; inconnue tant qu'elle n'est pas lue. */
  email?: string
}

/** Le serveur ne dit pas à qui est une ligne : elle se reconnaît à l'adresse, enregistrée en minuscules. */
export const estSonCompte = (compte: Pick<CompteEquipe, 'email'>, { email }: Acteur): boolean => !!email && compte.email === email.trim().toLowerCase()

export interface GestesPermis {
  /** Toute la fenêtre, la catégorie seule, ou rien. */
  modifier: 'tout' | 'categorie' | null
  activer: boolean
  supprimer: boolean
}

const AUCUN_GESTE: GestesPermis = { modifier: null, activer: false, supprimer: false }

/** Ce que le serveur accepte de ce compte sur cette ligne (app/api/pro/team/route.ts) : l'écran ne propose rien d'autre. */
export function gestesPermis(compte: Pick<CompteEquipe, 'email' | 'role' | 'accepted_at'>, acteur: Acteur): GestesPermis {
  // Adresse pas encore lue : sa propre ligne ne se reconnaît pas, rien ne se propose.
  if (!acteur.gerant || !acteur.email) return AUCUN_GESTE
  if (compte.role === 'GERANT' && !acteur.titulaire) return AUCUN_GESTE
  if (estSonCompte(compte, acteur)) return acteur.titulaire ? { ...AUCUN_GESTE, modifier: 'categorie' } : AUCUN_GESTE
  // Un gérant a tous les droits. Une fois son invitation acceptée, il se désactive mais ne se supprime plus.
  if (compte.role === 'GERANT') return { modifier: 'categorie', activer: true, supprimer: !compte.accepted_at }
  // Un rôle que ce logiciel ne connaît pas : ses droits ne s'affichent pas, donc ne se règlent pas.
  return { modifier: isValidProTeamRole(compte.role) ? 'tout' : null, activer: true, supprimer: true }
}

/** Rôles qu'une invitation peut donner : « Gérant » pour le titulaire seulement. */
export const rolesInvitables = ({ titulaire }: Acteur): readonly ProTeamRole[] => PRO_TEAM_ROLES.filter(role => titulaire || role !== 'GERANT')
