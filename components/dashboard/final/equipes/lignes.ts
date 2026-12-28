import {
  contratPermis, coutHoraireCharge, estDansLEquipe, libelleMetier, metiersDEquipe, nomDuContrat,
  type EquipeBTP, type Membre, type MembreChiffre, type TypeCompte, type TypeContrat,
} from '@/lib/btp/equipes'
import type { Country } from '@/lib/config/companyTypes'
import { INSECABLE, nombre } from '../commun/formats'
import { metierDe, type Metier } from '../commun/metiers'

/** Types de compte d'une fiche, dans l'ordre proposé. */
export const TYPES_DE_COMPTE: readonly TypeCompte[] = ['ouvrier', 'chef_chantier', 'conducteur_travaux', 'secretaire', 'gerant']

/** Une personne active, prête à afficher. */
export interface LigneMembre {
  id: string
  nom: string
  type: TypeCompte
  /** « Maçon · Équipe Nord ». */
  detail: string
  contrat: TypeContrat
  heures: number
  coutHoraire: number
  /** Coûts réels ; absents quand la fiche n'a pas de salaire : inconnus, pas nuls. */
  coutReelH?: number
  coutReelJour?: number
  repas: number
  trajet: number
  prime: number
  /** Ses équipes, qu'elle les ait dans sa fiche ou que l'équipe la cite. */
  equipes: readonly EquipeBTP[]
  membre: MembreChiffre
}

export interface CarteEquipe {
  equipe: EquipeBTP
  specialite: string
  membres: readonly LigneMembre[]
  chef?: LigneMembre
  coutHoraire: number
}

/** Un montant de l'écran garde ses centimes, même nuls : « 16,00 € ». */
export const auCentime = (montant: number): string => `${nombre(montant, 2)}${INSECABLE}€`

/** Une fiche abîmée (nombre ou null à la place d'un texte) ne casse pas l'écran. */
const texteSur = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur) : '').trim()
const listeSure = (valeur: unknown): string[] => (Array.isArray(valeur) ? valeur.filter((id): id is string => typeof id === 'string') : [])
const montantSur = (valeur: unknown): number => Number(valeur) || 0

const membreSur = (m: MembreChiffre): MembreChiffre => ({
  ...m,
  prenom: texteSur(m.prenom), nom: texteSur(m.nom), rolePerso: texteSur(m.rolePerso), telephone: texteSur(m.telephone), email: texteSur(m.email),
  // Un type inconnu est celui d'un ouvrier, comme dans le reste du design final.
  typeCompte: TYPES_DE_COMPTE.includes(m.typeCompte) ? m.typeCompte : 'ouvrier',
})
export const equipesSures = (equipes: readonly EquipeBTP[]): EquipeBTP[] =>
  equipes.map((equipe) => ({ ...equipe, nom: texteSur(equipe.nom), metier: texteSur(equipe.metier), membreIds: listeSure(equipe.membreIds) }))

export const nomDe = ({ prenom, nom }: Pick<Membre, 'prenom' | 'nom'>, isPt: boolean): string => `${prenom} ${nom}`.trim() || (isPt ? 'Sem nome' : 'Sans nom')
export const nomDeLEquipe = ({ nom }: Pick<EquipeBTP, 'nom'>, isPt: boolean): string => nom || (isPt ? 'Equipa sem nome' : 'Équipe sans nom')

export function lignesDesMembres(membres: readonly MembreChiffre[], equipes: readonly EquipeBTP[], isPt: boolean): LigneMembre[] {
  return membres.map(membreSur).map((membre) => {
    const siennes = equipes.filter((equipe) => estDansLEquipe(membre, equipe))
    const { payroll } = membre
    return {
      id: membre.id, nom: nomDe(membre, isPt), type: membre.typeCompte, membre, equipes: siennes,
      detail: [membre.rolePerso, ...siennes.map((equipe) => nomDeLEquipe(equipe, isPt))].filter(Boolean).join(' · '),
      contrat: contratPermis(membre.typeCompte, membre.type_contrat), heures: membre.heures_hebdo || 35,
      coutHoraire: montantSur(membre.coutHoraire) || 25,
      coutReelH: payroll ? membre.coutReelH : undefined, coutReelJour: payroll ? membre.coutReelJour : undefined,
      repas: montantSur(membre.panier_repas_jour), trajet: montantSur(membre.indemnite_trajet_jour), prime: montantSur(membre.prime_mensuelle),
    }
  })
}

/**
 * Coût d'une heure d'équipe, au centime : le calcul de l'écran actuel, à partir du « Coût/h » des fiches et des charges
 * patronales. Celui d'une seule personne suit la même formule : dans la fiche d'une équipe, les lignes font le total.
 */
export const coutDeLEquipe = (lignes: readonly LigneMembre[]): number => Math.round(coutHoraireCharge(lignes.map(({ membre }) => membre)) * 100) / 100

/**
 * Métier d'une équipe dans la langue de l'écran : il est enregistré dans celle du moment. Écrit à la main, il reste tel quel.
 * L'écran actuel ne traduit que du français vers le portugais (libelleMetier).
 */
export const specialiteDe = (metier: string, isPt: boolean): string =>
  (isPt ? libelleMetier(metier, isPt) : metiersDEquipe(false)[metiersDEquipe(true).indexOf(metier)] ?? metier)

/** Le métier se lit d'abord dans la fin du nom (« Équipe A · Façades »), sinon dans la spécialité. */
export function metierDeLEquipe(nom: string, specialite: string): Metier {
  const duNom = metierDe(nom.split(' · ').pop() ?? '')
  return duNom.famille === 'autres' ? metierDe(specialite) : duNom
}

/** Métiers proposés. Celui qui est enregistré garde sa valeur, même dans l'autre langue ou hors de la liste. */
export function metiersProposes(enregistre: string, isPt: boolean): readonly string[] {
  const nom = specialiteDe(enregistre, isPt)
  const liste = metiersDEquipe(isPt).map((metier) => (specialiteDe(metier, isPt) === nom ? enregistre : metier))
  return !enregistre || liste.includes(enregistre) ? liste : [...liste, enregistre]
}

/** `actifs` : une personne désactivée ne travaille plus, elle ne compte pas dans son équipe. */
export function cartesDesEquipes(equipes: readonly EquipeBTP[], actifs: readonly LigneMembre[], isPt: boolean): CarteEquipe[] {
  return equipes.map((equipe) => {
    const membres = actifs.filter(({ equipes: siennes }) => siennes.includes(equipe))
    return { equipe, specialite: specialiteDe(equipe.metier, isPt), membres, coutHoraire: coutDeLEquipe(membres), chef: membres.find(({ type }) => type === 'chef_chantier') }
  })
}

/** « Travail intérimaire », « Indépendant (reçus verts) »… Le travailleur indépendant n'a pas le même statut dans les deux pays. */
export function nomDuContratFinal(contrat: TypeContrat, pays: Country, isPt: boolean): string {
  if (contrat === 'interim' && !isPt) return 'Travail intérimaire'
  if (contrat !== 'independant') return nomDuContrat(contrat, isPt)
  if (pays === 'PT') return isPt ? nomDuContrat(contrat, isPt) : 'Indépendant (reçus verts)'
  return isPt ? 'Trabalhador independente' : 'Indépendant / TNS'
}
