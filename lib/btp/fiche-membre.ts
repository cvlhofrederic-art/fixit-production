/**
 * Fiche d'une personne d'une société BTP : saisie, calcul croisé du net, du brut et du coût horaire, alertes, coût avant
 * d'enregistrer. Règles pures, partagées par l'écran Équipes actuel et par celui du design final.
 */

import { contratPermis, type Membre, type SocieteEmployeur, type TypeCompte, type TypeContrat } from '@/lib/btp/equipes'
import {
  calculateEmployeeCost, grossFromNet, hourlyFromMonthly, monthlyFromHourly, netFromGross, validatePayroll,
  type PayrollBreakdown, type PayrollWarning,
} from '@/lib/payroll/engine'

/** Auto : le montant saisi donne les deux autres. Manuel : chaque champ est libre. */
export type ModeCalcul = 'auto' | 'manuel'

export interface SaisieMembre {
  prenom: string
  nom: string
  telephone: string
  email: string
  typeCompte: TypeCompte
  rolePerso: string
  equipeId: string
  coutHoraire: number
  chargesPct: number
  /** Les deux salaires sont le texte du champ : vide veut dire « non renseigné ». */
  salaire_brut_mensuel: string
  salaire_net_mensuel: string
  charges_salariales_pct: number
  charges_patronales_pct: number
  type_contrat: TypeContrat
  heures_hebdo: number
  panier_repas_jour: number
  indemnite_trajet_jour: number
  prime_mensuelle: number
  detention_capital_percent: number
  actif: boolean
  /** Montant qui donne les deux autres en mode Auto : le dernier saisi. */
  _lastEdited: '' | 'brut' | 'net' | 'horaire'
}

/** Valeurs proposées à une nouvelle fiche, selon la société. */
export interface Propositions {
  chargesSalariales: number
  chargesPatronales: number
  heures: number
}

const enPourcent = (taux: number): number => Math.round(taux * 100)

/** Taux de la société arrondis à l'unité (24 % au Portugal, pas 23,75 %) ; semaine de 40 heures au Portugal, 35 en France. */
export const propositionsDeFiche = ({ config }: SocieteEmployeur, paysDesHeures: 'FR' | 'PT'): Propositions => ({
  chargesSalariales: enPourcent(config.employee_charge_rate),
  chargesPatronales: enPourcent(config.employer_charge_rate),
  heures: paysDesHeures === 'PT' ? 40 : 35,
})

export const saisieVierge = ({ chargesSalariales, chargesPatronales, heures }: Propositions): SaisieMembre => ({
  prenom: '', nom: '', telephone: '', email: '',
  typeCompte: 'ouvrier', rolePerso: '', equipeId: '',
  coutHoraire: 0, chargesPct: chargesPatronales,
  salaire_brut_mensuel: '', salaire_net_mensuel: '',
  charges_salariales_pct: chargesSalariales, charges_patronales_pct: chargesPatronales,
  type_contrat: 'cdi', heures_hebdo: heures,
  panier_repas_jour: 0, indemnite_trajet_jour: 0, prime_mensuelle: 0,
  detention_capital_percent: 100,
  actif: true,
  _lastEdited: '',
})

function sourceDuSalaire(m: Membre): SaisieMembre['_lastEdited'] {
  if (m.salaire_brut_mensuel) return 'brut'
  if (m.salaire_net_mensuel) return 'net'
  return m.coutHoraire ? 'horaire' : ''
}

const texteDuMontant = (montant: number | undefined): string => (montant ? String(montant) : '')

export function saisieDuMembre(m: Membre, propositions: Propositions): SaisieMembre {
  const typeCompte = m.typeCompte || 'ouvrier'
  return {
    prenom: m.prenom || '', nom: m.nom || '',
    telephone: m.telephone || '', email: m.email || '',
    typeCompte, rolePerso: m.rolePerso || '', equipeId: m.equipeId || '',
    coutHoraire: m.coutHoraire || 25, chargesPct: m.chargesPct || propositions.chargesPatronales,
    salaire_brut_mensuel: texteDuMontant(m.salaire_brut_mensuel),
    salaire_net_mensuel: texteDuMontant(m.salaire_net_mensuel),
    charges_salariales_pct: m.charges_salariales_pct ?? propositions.chargesSalariales,
    charges_patronales_pct: m.charges_patronales_pct ?? propositions.chargesPatronales,
    type_contrat: contratPermis(typeCompte, m.type_contrat),
    heures_hebdo: m.heures_hebdo || 35,
    panier_repas_jour: m.panier_repas_jour || 0,
    indemnite_trajet_jour: m.indemnite_trajet_jour || 0,
    prime_mensuelle: m.prime_mensuelle || 0,
    detention_capital_percent: m.detention_capital_percent ?? 100,
    actif: m.actif !== false,
    _lastEdited: sourceDuSalaire(m),
  }
}

/** Ce qui part à l'enregistrement : la fiche entière, un salaire vide effaçant celui enregistré. */
export function membreDeLaSaisie({ _lastEdited, salaire_brut_mensuel, salaire_net_mensuel, ...champs }: SaisieMembre): Omit<Membre, 'id' | 'createdAt'> {
  return {
    ...champs,
    salaire_brut_mensuel: salaire_brut_mensuel ? Number.parseFloat(salaire_brut_mensuel) : undefined,
    salaire_net_mensuel: salaire_net_mensuel ? Number.parseFloat(salaire_net_mensuel) : undefined,
  }
}

/** Premier champ obligatoire resté vide : le curseur peut y aller. */
export function champManquant({ prenom, nom }: Pick<SaisieMembre, 'prenom' | 'nom'>): 'prenom' | 'nom' | null {
  if (!prenom.trim()) return 'prenom'
  return nom.trim() ? null : 'nom'
}

// ── Changer un champ de la fiche ────────────────────────────────────────────────────────────────────────────────────

const nombre = (texte: string): number => Number.parseFloat(texte) || 0
const netDuBrut = (brut: number, chargesPct: number): number => netFromGross(brut, chargesPct / 100)
const brutDuNet = (net: number, chargesPct: number): number => grossFromNet(net, chargesPct / 100)

/** Le contrat devenu impossible est remplacé ; le gérant prend les charges du dirigeant, et les rend en changeant de métier. */
export function changerTypeCompte(saisie: SaisieMembre, typeCompte: TypeCompte, { config }: SocieteEmployeur): SaisieMembre {
  const suivante = { ...saisie, typeCompte, type_contrat: contratPermis(typeCompte, saisie.type_contrat) }
  if (typeCompte === 'gerant') return { ...suivante, charges_salariales_pct: 0, charges_patronales_pct: enPourcent(config.boss_charge_rate) }
  if (saisie.typeCompte !== 'gerant') return suivante
  return { ...suivante, charges_salariales_pct: enPourcent(config.employee_charge_rate), charges_patronales_pct: enPourcent(config.employer_charge_rate) }
}

export function changerHeures(saisie: SaisieMembre, texte: string, mode: ModeCalcul, heuresProposees: number): SaisieMembre {
  const heures_hebdo = Number.parseFloat(texte) || heuresProposees
  const brut = nombre(saisie.salaire_brut_mensuel)
  if (mode === 'manuel' || brut <= 0) return { ...saisie, heures_hebdo }
  return { ...saisie, heures_hebdo, coutHoraire: hourlyFromMonthly(brut, heures_hebdo) }
}

/** Le salaire source reste ; l'autre suit. À partir du coût horaire, ni l'un ni l'autre ne bouge. Vide ou 0 : 22 %. */
export function changerChargesSalariales(saisie: SaisieMembre, texte: string, mode: ModeCalcul): SaisieMembre {
  const charges_salariales_pct = Number.parseFloat(texte) || 22
  const suivante = { ...saisie, charges_salariales_pct }
  if (mode === 'manuel') return suivante
  const brut = nombre(saisie.salaire_brut_mensuel)
  const net = nombre(saisie.salaire_net_mensuel)
  if (saisie._lastEdited === 'brut' && brut > 0) return { ...suivante, salaire_net_mensuel: String(netDuBrut(brut, charges_salariales_pct)) }
  if (saisie._lastEdited !== 'net' || net <= 0) return suivante
  const nouveauBrut = brutDuNet(net, charges_salariales_pct)
  return { ...suivante, salaire_brut_mensuel: String(nouveauBrut), coutHoraire: hourlyFromMonthly(nouveauBrut, saisie.heures_hebdo) }
}

/** Vide ou 0 : 45 %. */
export const changerChargesPatronales = (saisie: SaisieMembre, texte: string): SaisieMembre =>
  ({ ...saisie, charges_patronales_pct: Number.parseFloat(texte) || 45 })

export function changerNet(saisie: SaisieMembre, texte: string, mode: ModeCalcul): SaisieMembre {
  const suivante = { ...saisie, salaire_net_mensuel: texte }
  if (mode === 'manuel') return suivante
  const net = nombre(texte)
  if (net <= 0) return { ...suivante, _lastEdited: 'net' }
  const brut = brutDuNet(net, saisie.charges_salariales_pct)
  return { ...suivante, salaire_brut_mensuel: String(brut), coutHoraire: hourlyFromMonthly(brut, saisie.heures_hebdo), _lastEdited: 'net' }
}

export function changerBrut(saisie: SaisieMembre, texte: string, mode: ModeCalcul): SaisieMembre {
  const suivante = { ...saisie, salaire_brut_mensuel: texte }
  if (mode === 'manuel') return suivante
  const brut = nombre(texte)
  if (brut <= 0) return { ...suivante, _lastEdited: 'brut' }
  return {
    ...suivante,
    salaire_net_mensuel: String(netDuBrut(brut, saisie.charges_salariales_pct)),
    coutHoraire: hourlyFromMonthly(brut, saisie.heures_hebdo),
    _lastEdited: 'brut',
  }
}

export function changerCoutHoraire(saisie: SaisieMembre, texte: string, mode: ModeCalcul): SaisieMembre {
  const coutHoraire = nombre(texte)
  const suivante = { ...saisie, coutHoraire }
  if (mode === 'manuel') return suivante
  if (coutHoraire <= 0) return { ...suivante, _lastEdited: 'horaire' }
  const brut = monthlyFromHourly(coutHoraire, saisie.heures_hebdo)
  return {
    ...suivante,
    salaire_brut_mensuel: String(brut),
    salaire_net_mensuel: String(netDuBrut(brut, saisie.charges_salariales_pct)),
    _lastEdited: 'horaire',
  }
}

// ── Alertes et coût de la saisie ────────────────────────────────────────────────────────────────────────────────────

/** Net et brut tous deux saisis, mais qui ne vont pas ensemble. */
function incoherences(brut: number, net: number, charges: number, isPt: boolean): string[] {
  if (brut <= 0 || net <= 0) return []
  const attendu = netDuBrut(brut, charges)
  const ecart = Math.abs(net - attendu)
  const alertes: string[] = []
  if (ecart > 50) {
    alertes.push(isPt
      ? `Incoerência: com ${charges}% de encargos, bruto ${brut} € deveria dar líquido ~${attendu} € (diferença: ${ecart} €)`
      : `Incohérence : avec ${charges}% de charges salariales, brut ${brut}€ devrait donner net ~${attendu}€ (écart : ${ecart}€)`)
  }
  if (net >= brut) alertes.push(isPt ? 'O líquido não pode ser igual ou superior ao bruto!' : 'Le net ne peut pas être supérieur ou égal au brut !')
  return alertes
}

/**
 * Alertes de la saisie elle-même : net et brut incohérents, montants sous le SMIC. Celles du moteur de paie, avec
 * d'autres seuils et le salaire minimum portugais, viennent avec `decompositionDuSalaire`.
 */
export function alertesDeSaisie(saisie: SaisieMembre, pays: 'FR' | 'PT', isPt: boolean): string[] {
  const brut = nombre(saisie.salaire_brut_mensuel)
  const alertes = incoherences(brut, nombre(saisie.salaire_net_mensuel), saisie.charges_salariales_pct, isPt)
  // Seuils du SMIC (2025) : seulement pour une société française. Lus en portugais, ils disent qu'il s'agit du minimum français.
  if (pays !== 'FR') return alertes
  if (brut > 0 && brut < 1747) {
    alertes.push(isPt ? 'Salário abaixo do salário mínimo francês bruto de 2025 (1 747 €)' : 'Salaire en dessous du SMIC brut 2025 (1 747€)')
  }
  if (saisie.coutHoraire > 0 && saisie.coutHoraire < 11.52) {
    alertes.push(isPt ? 'Custo horário abaixo do salário mínimo francês por hora (11,52 €)' : 'Coût horaire en dessous du SMIC horaire (11,52€)')
  }
  return alertes
}

/** En mode Auto, les taux sont ceux de la société, même si la fiche en porte d'autres ; en Manuel, ceux de la fiche. */
const coutPourLeNet = (net: number, saisie: SaisieMembre, mode: ModeCalcul, { pays, forme }: SocieteEmployeur): PayrollBreakdown =>
  calculateEmployeeCost({
    country: pays,
    company_type: forme,
    net_salary: net,
    heures_hebdo: saisie.heures_hebdo || 35,
    panier_repas_jour: saisie.panier_repas_jour,
    indemnite_trajet_jour: saisie.indemnite_trajet_jour,
    prime_mensuelle: saisie.prime_mensuelle,
    overrides: mode === 'manuel' ? {
      employee_charge_rate: saisie.charges_salariales_pct / 100,
      employer_charge_rate: saisie.charges_patronales_pct / 100,
    } : undefined,
  })

/** Du net au coût d'un mois pour l'employeur, avec les alertes du moteur de paie ; null sans salaire net. */
export function decompositionDuSalaire(saisie: SaisieMembre, mode: ModeCalcul, societe: SocieteEmployeur): { cout: PayrollBreakdown; alertes: PayrollWarning[] } | null {
  const net = nombre(saisie.salaire_net_mensuel)
  if (net <= 0) return null
  const cout = coutPourLeNet(net, saisie, mode, societe)
  return { cout, alertes: validatePayroll(cout) }
}

/** Coût réel de la fiche en cours, à partir du net, sinon du coût horaire ; null quand ni l'un ni l'autre n'est saisi. */
export function coutDeLaSaisie(saisie: SaisieMembre, mode: ModeCalcul, societe: SocieteEmployeur): PayrollBreakdown | null {
  const net = nombre(saisie.salaire_net_mensuel)
  if (net > 0) return coutPourLeNet(net, saisie, mode, societe)
  if (saisie.coutHoraire <= 0) return null
  const brut = monthlyFromHourly(saisie.coutHoraire, saisie.heures_hebdo)
  return coutPourLeNet(netFromGross(brut, societe.config.employee_charge_rate), saisie, mode, societe)
}
