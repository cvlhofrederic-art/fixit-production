/**
 * Personnes et équipes d'une société BTP : contrats possibles par métier, coût de chacun, composition et coût d'une
 * équipe. Règles pures, partagées par l'écran Équipes actuel et par celui du design final.
 * La fiche d'une personne (saisie, calculs, alertes) : lib/btp/fiche-membre.ts.
 */

import { resolveCompanyType, type CompanyTypeConfig } from '@/lib/config/companyTypes'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'
import { calculateEmployeeCost, netFromGross, type PayrollBreakdown } from '@/lib/payroll/engine'

export type TypeCompte = 'ouvrier' | 'chef_chantier' | 'conducteur_travaux' | 'secretaire' | 'gerant'
export type TypeContrat = 'cdi' | 'cdd' | 'interim' | 'apprenti' | 'stage' | 'independant'

/** Personne de la société, telle que useBTPData la rend. */
export interface Membre {
  id: string
  prenom: string
  nom: string
  telephone: string
  email: string
  typeCompte: TypeCompte
  rolePerso: string
  /** Équipe choisie dans la fiche ; l'autre façon de rattacher est EquipeBTP.membreIds. */
  equipeId: string
  coutHoraire: number
  chargesPct: number
  salaire_brut_mensuel?: number
  salaire_net_mensuel?: number
  charges_salariales_pct: number
  charges_patronales_pct: number
  type_contrat: TypeContrat
  heures_hebdo: number
  panier_repas_jour: number
  indemnite_trajet_jour: number
  prime_mensuelle: number
  /** Part du capital d'un gérant. Aucune colonne en base : jamais enregistrée. */
  detention_capital_percent?: number
  actif: boolean
  createdAt: string
}

export interface EquipeBTP {
  id: string
  nom: string
  metier: string
  chantierId: string
  membreIds: string[]
  createdAt: string
}

/**
 * Contrats possibles par métier, dans l'ordre proposé (URSSAF, droit du travail français) ; /api/btp applique la même règle.
 * Gérant : TNS ou mandataire social, pas salarié de sa propre société. Ouvrier : tout sauf indépendant (lien de
 * subordination). Chef de chantier : poste qualifié, pas de stage. Conducteur de travaux : poste à responsabilité.
 * Secrétaire : poste compatible avec l'alternance.
 */
const CONTRATS_PAR_TYPE: Readonly<Record<TypeCompte, readonly TypeContrat[]>> = {
  gerant: ['independant'],
  ouvrier: ['cdi', 'cdd', 'interim', 'apprenti'],
  chef_chantier: ['cdi', 'cdd', 'interim'],
  conducteur_travaux: ['cdi', 'cdd'],
  secretaire: ['cdi', 'cdd', 'apprenti', 'stage'],
}

export const contratsPossibles = (type: TypeCompte): readonly TypeContrat[] => CONTRATS_PAR_TYPE[type] || ['independant']

/** Le contrat enregistré s'il est possible pour ce métier, sinon le premier possible. */
export function contratPermis(type: TypeCompte, contrat: TypeContrat): TypeContrat {
  const possibles = contratsPossibles(type)
  return possibles.includes(contrat) ? contrat : possibles[0]
}

const CONTRATS_FR: Readonly<Record<TypeContrat, string>> = {
  cdi: 'CDI', cdd: 'CDD', interim: 'Intérim', apprenti: 'Apprenti', stage: 'Stage', independant: 'Indépendant',
}
const CONTRATS_PT: Readonly<Record<TypeContrat, string>> = {
  cdi: 'CTI (sem termo)', cdd: 'CTC (a termo)', interim: 'Trabalho temporário', apprenti: 'Aprendiz', stage: 'Estágio',
  independant: 'Independente / Recibo Verde',
}
export const nomDuContrat = (contrat: TypeContrat, isPt: boolean): string => (isPt ? CONTRATS_PT : CONTRATS_FR)[contrat]

const METIERS_FR = ['Maçonnerie', 'Plomberie', 'Électricité', 'Menuiserie', 'Peinture', 'Carrelage', 'Charpente', 'Couverture', 'Isolation', 'Démolition', 'VRD', 'Étanchéité', 'Serrurerie', 'Climatisation', 'Métallerie / Ferronnerie', 'Multi-corps']
const METIERS_PT = ['Alvenaria', 'Canalização', 'Eletricidade', 'Carpintaria', 'Pintura', 'Cerâmica / Azulejos', 'Estrutura de madeira', 'Cobertura / Telhado', 'Isolamento', 'Demolição', 'Infraestruturas / VRD', 'Impermeabilização', 'Serralharia', 'Climatização / AVAC', 'Metalurgia / Ferraria', 'Multi-ofícios']

/** Métiers proposés à une équipe : le texte choisi est enregistré tel quel, dans la langue de l'écran du moment. */
export const metiersDEquipe = (isPt: boolean): readonly string[] => (isPt ? METIERS_PT : METIERS_FR)

// Les valeurs enregistrées ne changent pas : seul l'affichage portugais est corrigé (sigle français « VRD », calque
// « Metalurgia / Ferraria »), et une valeur de la liste française s'affiche en portugais.
const METIERS_PT_CORRIGES: Readonly<Record<string, string>> = {
  'Infraestruturas / VRD': 'Infraestruturas e redes',
  'Metalurgia / Ferraria': 'Estruturas metálicas / Ferro forjado',
}
const METIERS_PT_AFFICHES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(METIERS_FR.map((fr, i) => [fr, METIERS_PT_CORRIGES[METIERS_PT[i]] ?? METIERS_PT[i]])),
  ...METIERS_PT_CORRIGES,
}
export const libelleMetier = (metier: string, isPt: boolean): string => (isPt ? METIERS_PT_AFFICHES[metier] ?? metier : metier)

/** Société qui emploie : son pays, sa forme et ses taux. */
export interface SocieteEmployeur {
  pays: BTPSettings['country']
  forme: string
  config: CompanyTypeConfig
}

export function societeEmployeur({ country, company_type }: Pick<BTPSettings, 'country' | 'company_type'>): SocieteEmployeur {
  const pays = country || 'FR'
  const forme = company_type || 'sarl'
  return { pays, forme, config: resolveCompanyType(forme, pays) }
}

export interface MembreChiffre extends Membre {
  /** Calcul de paie ; null quand la fiche n'a ni net ni brut : le coût est alors inconnu, pas nul. */
  payroll: PayrollBreakdown | null
  /** Coût réel d'une heure, sans les indemnités de repas et de trajet ; 0 quand il est inconnu. */
  coutReelH: number
  /** Coût réel d'une journée, ces indemnités comprises ; 0 quand il est inconnu. */
  coutReelJour: number
}

/** Coût réel d'une personne par le moteur de paie (12 mois), avec les taux de charges de sa fiche. */
export function chiffrerMembre(m: Membre, { pays, forme, config }: SocieteEmployeur): MembreChiffre {
  const net = m.salaire_net_mensuel || (m.salaire_brut_mensuel ? netFromGross(m.salaire_brut_mensuel, config.employee_charge_rate) : 0)
  const payroll = net > 0 ? calculateEmployeeCost({
    country: pays,
    company_type: forme,
    net_salary: net,
    heures_hebdo: m.heures_hebdo || 35,
    panier_repas_jour: m.panier_repas_jour || 0,
    indemnite_trajet_jour: m.indemnite_trajet_jour || 0,
    prime_mensuelle: m.prime_mensuelle || 0,
    overrides: {
      employee_charge_rate: m.charges_salariales_pct ? m.charges_salariales_pct / 100 : undefined,
      employer_charge_rate: m.charges_patronales_pct ? m.charges_patronales_pct / 100 : undefined,
    },
  }) : null
  return { ...m, payroll, coutReelH: payroll?.cost_per_hour || 0, coutReelJour: payroll?.cost_per_day || 0 }
}

const moyenneAuCentime = (membres: readonly MembreChiffre[]): number =>
  Math.round(membres.reduce((somme, m) => somme + m.coutReelH, 0) / membres.length * 100) / 100

/** Moyenne de l'écran actuel : une personne au coût inconnu y compte pour 0. */
export const coutMoyenReel = (membres: readonly MembreChiffre[]): number => (membres.length > 0 ? moyenneAuCentime(membres) : 0)

/** Moyenne des seules personnes au coût connu (null s'il n'y en a pas), et combien elles sont. Pour le design final. */
export function coutMoyenConnu(membres: readonly MembreChiffre[]): { moyenne: number | null; connus: number } {
  const connus = membres.filter(m => m.payroll !== null)
  return { moyenne: connus.length > 0 ? moyenneAuCentime(connus) : null, connus: connus.length }
}

/** Personnes que l'équipe cite : la seule appartenance que lit l'écran actuel. */
export const membresCites = <M extends Pick<Membre, 'id'>>(equipe: EquipeBTP, membres: readonly M[]): M[] =>
  membres.filter(m => equipe.membreIds?.includes(m.id))

/**
 * La personne est-elle dans l'équipe, citée par elle ou rattachée par sa fiche ? Les deux comptent, comme au pointage
 * (equipesDuMembre, lib/btp/pointage-regles.ts). Pour le design final.
 */
export const estDansLEquipe = (membre: Pick<Membre, 'id' | 'equipeId'>, equipe: Pick<EquipeBTP, 'id' | 'membreIds'>): boolean =>
  Boolean(equipe.membreIds?.includes(membre.id)) || (Boolean(membre.equipeId) && membre.equipeId === equipe.id)

/** Premier chef de chantier de ces personnes, sinon la première (écran actuel). */
export const chefOuPremier = <M extends Pick<Membre, 'typeCompte'>>(membres: readonly M[]): M | undefined =>
  membres.find(m => m.typeCompte === 'chef_chantier') || membres[0]

/** Coût d'une heure de ces personnes, charges patronales comprises, non arrondi : à partir du « Coût/h » des fiches, pas du coût réel. */
export const coutHoraireCharge = (membres: readonly Membre[]): number =>
  membres.reduce((somme, m) => somme + (m.coutHoraire || 25) * (1 + (m.charges_patronales_pct || m.chargesPct || 45) / 100), 0)
