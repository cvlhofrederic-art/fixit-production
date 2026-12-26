import { estSonCompte, gestesPermis, statutDuCompte, type Acteur, type CompteEquipe, type GestesPermis, type StatutDuCompte } from '@/lib/btp/comptes-equipe'
import { isValidProTeamRole, type ProTeamRole } from '@/lib/permissions'
import type { TypeDeContrat } from '../commun/Etiquettes'
import { jourMoisAnnee, joursEntre } from '../commun/formats'
import { estManque, type Manque } from '../commun/manque'
import { nomDuRole } from '../commun/roles'
import type { Contrats } from './useContrats'

/** Un compte, prêt à afficher. */
export interface LigneCompte {
  id: string
  nom: string
  email: string
  telephone: string
  /** Titre libre ; vide quand rien n'est saisi. */
  categorie: string
  role: ProTeamRole
  contrat?: TypeDeContrat
  statut: StatutDuCompte
  /** Compte connecté. */
  soi: boolean
  /** Jours depuis la dernière connexion ; absent quand elle n'est pas connue. */
  jours?: number
  derniereConnexion?: Date
  gestes: GestesPermis
  compte: CompteEquipe
}

/** Un compte abîmé (nombre ou null à la place d'un texte) ne casse pas l'écran. */
const texteSur = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur) : '').trim()

export function compteSur(compte: CompteEquipe): CompteEquipe {
  return {
    ...compte,
    full_name: texteSur(compte.full_name), email: texteSur(compte.email).toLowerCase(), phone: texteSur(compte.phone), job_title: texteSur(compte.job_title),
    permission_overrides: Array.isArray(compte.permission_overrides) ? compte.permission_overrides.filter(Boolean) : [],
  }
}

function dateSure(valeur: unknown): Date | undefined {
  const date = typeof valeur === 'string' ? new Date(valeur) : undefined
  return date && !Number.isNaN(date.getTime()) ? date : undefined
}

function contratDe({ role, email }: CompteEquipe, contrats: Contrats | Manque): TypeDeContrat | undefined {
  // Un gérant n'a pas de contrat de travail : son statut vient de son rôle.
  if (role === 'GERANT') return 'gerant'
  return estManque(contrats) ? undefined : contrats.get(email)
}

export function lignesDesComptes(comptes: readonly CompteEquipe[], contrats: Contrats | Manque, acteur: Acteur, isPt: boolean): LigneCompte[] {
  const maintenant = new Date()
  return comptes.filter(Boolean).map(compteSur).map((compte) => {
    const soi = estSonCompte(compte, acteur)
    const derniereConnexion = dateSure(compte.last_login_at)
    const joursPasses = derniereConnexion && Math.max(0, joursEntre(derniereConnexion, maintenant))
    return {
      id: compte.id, email: compte.email, telephone: compte.phone, categorie: compte.job_title ?? '', role: compte.role,
      nom: compte.full_name || compte.email || (isPt ? 'Sem nome' : 'Sans nom'),
      contrat: contratDe(compte, contrats), statut: statutDuCompte(compte), soi, derniereConnexion,
      jours: soi ? 0 : joursPasses, gestes: gestesPermis(compte, acteur), compte,
    }
  })
}

/** Un rôle inconnu garde le nom reçu : il ne passe pas pour celui d'un ouvrier. */
export const nomDuRoleDuCompte = (role: ProTeamRole, isPt: boolean): string => (isValidProTeamRole(role) ? nomDuRole(role.toLowerCase(), isPt) : texteSur(role))

const NOMS_DES_CONTRATS: Readonly<Record<TypeDeContrat, { pt: string; fr: string }>> = {
  gerant: { pt: 'Sócio-gerente', fr: 'Associé-gérant' }, cdi: { pt: 'Sem termo', fr: 'CDI' }, cdd: { pt: 'A termo', fr: 'CDD' },
  interim: { pt: 'Temporário', fr: 'Intérim' }, apprenti: { pt: 'Aprendiz', fr: 'Apprenti' }, stage: { pt: 'Estagiário', fr: 'Stagiaire' },
  independant: { pt: 'Independente', fr: 'Indépendant' },
}

/** « Associé-gérant », « CDI », « A termo »… : plus court que dans Équipes, la colonne est étroite. */
export const nomCourtDuContrat = (contrat: TypeDeContrat, isPt: boolean): string => NOMS_DES_CONTRATS[contrat][isPt ? 'pt' : 'fr']

const STATUTS: Readonly<Record<StatutDuCompte, { pt: string; fr: string }>> = {
  actif: { pt: 'Ativo', fr: 'Actif' }, attente: { pt: 'Pendente', fr: 'En attente' }, desactive: { pt: 'Inativo', fr: 'Inactif' },
}
export const nomDuStatut = (statut: StatutDuCompte, isPt: boolean): string => STATUTS[statut][isPt ? 'pt' : 'fr']

/** « Aujourd'hui 10:05 », « Hier », « 17/12/2026 ». */
export function dernierAcces({ derniereConnexion: date, jours }: LigneCompte, isPt: boolean): string | undefined {
  if (!date) return undefined
  if (jours === 0) return `${isPt ? 'Hoje' : "Aujourd'hui"} ${[date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':')}`
  if (jours === 1) return isPt ? 'Ontem' : 'Hier'
  return jourMoisAnnee(date)
}

/** Une adresse e-mail n'a pas d'espace où passer à la ligne : sans cela, elle sort d'une fenêtre de téléphone. */
export const ADRESSE_A_LA_LIGNE = { overflowWrap: 'anywhere' } as const

/** « d' » devant Ana, « de » devant Rui. */
export const particuleDe = (nom: string): string => (/^[aeiou]/i.test(nom.normalize('NFD')) ? "d'" : 'de ')
export const deNom = (nom: string): string => particuleDe(nom) + nom
