/**
 * Coût des employés d'une société BTP, calculé par le moteur de paie : une journée, une heure chargée et les indemnités
 * d'une journée de chacun. L'écran Chantiers et la « Marge moyenne » du Tableau de bord final chiffrent une obra avec ces
 * mêmes coûts.
 *
 * Attend les fiches BRUTES de GET /api/btp?table=membres. Celles de useBTPData portent des charges par défaut (22 % et
 * 45 %) quand la fiche n'en dit rien : le moteur de paie ne prendrait plus les taux du pays de la société.
 */

import type { BTPSettings } from '@/lib/hooks/use-btp-data'
import type { calculateEmployeeCost } from '@/lib/payroll/engine'

/** Fiche d'employé telle que la base la rend (colonnes lues ici seulement). */
export interface FicheEmploye {
  id: string
  prenom?: string
  nom?: string
  role?: string
  poste?: string
  /** Fonction choisie dans Équipes ('ouvrier', 'chef_chantier'…). */
  type_compte?: string
  actif?: boolean
  salaire_net_mensuel?: number
  salaire_net?: number
  heures_hebdo?: number
  panier_repas_jour?: number
  indemnite_trajet_jour?: number
  prime_mensuelle?: number
  charges_salariales_pct?: number
  charges_patronales_pct?: number
  cout_horaire?: number
}

/** Employé chiffré, actif ou non : un ancien employé a coûté les jours où il était sur l'obra. */
export interface EmployeChiffre {
  id: string; prenom: string; nom: string; role: string
  /** Fonction choisie dans Équipes ('ouvrier', 'chef_chantier'…), à la différence de `role`, presque toujours « Ouvrier ». */
  type_compte?: string
  daily_cost: number; actif: boolean
  /** Coût horaire chargé (moteur de paie), pour les heures pointées. */
  cout_heure: number
  /** Indemnités d'une journée (panier, trajet), hors coût horaire : ajoutées une fois par jour pointé. */
  indemnite_jour: number
}

const auCentime = (montant: number): number => Math.round(montant * 100) / 100

/** Coût d'une journée et d'une heure chargée, et indemnités d'une journée. */
interface CoutEmploye { jour: number; heure: number; indemnites: number }

/** Employé payé au mois : le moteur de paie, avec les taux de sa fiche ou ceux du pays. */
function coutSelonLaPaie(m: FicheEmploye, netMensuel: number, reglages: BTPSettings, calculer: typeof calculateEmployeeCost): CoutEmploye {
  const country = reglages.country || 'FR'
  const { cost_per_day, cost_per_hour, indemnites_jour } = calculer({
    country, company_type: reglages.company_type || reglages.statut_juridique || (country === 'FR' ? 'sarl' : 'lda'),
    net_salary: netMensuel,
    heures_hebdo: m.heures_hebdo || 35,
    panier_repas_jour: m.panier_repas_jour || 0,
    indemnite_trajet_jour: m.indemnite_trajet_jour || 0,
    prime_mensuelle: m.prime_mensuelle || 0,
    overrides: {
      employee_charge_rate: m.charges_salariales_pct ? m.charges_salariales_pct / 100 : undefined,
      employer_charge_rate: m.charges_patronales_pct ? m.charges_patronales_pct / 100 : undefined,
    },
  })
  return { jour: cost_per_day, heure: cost_per_hour, indemnites: indemnites_jour }
}

/** Fiche sans salaire : son coût horaire, ou celui des réglages, chargé ; journée de 7 heures. */
function coutHoraireCharge(m: FicheEmploye, reglages: BTPSettings): CoutEmploye {
  const horaire = m.cout_horaire || reglages.cout_horaire_ouvrier || 15
  const heure = horaire * (1 + (m.charges_patronales_pct || reglages.charges_patronales_pct || 45) / 100)
  return { jour: heure * 7, heure, indemnites: 0 }
}

/** Chiffre chaque fiche. Le moteur de paie est chargé à la demande : il ne pèse pas sur l'ouverture des écrans. */
export async function chiffrerEmployes(fiches: readonly FicheEmploye[], reglages: BTPSettings): Promise<EmployeChiffre[]> {
  const { calculateEmployeeCost: calculer } = await import('@/lib/payroll/engine')
  return fiches.map((m) => {
    const netMensuel = m.salaire_net_mensuel || m.salaire_net || 0
    const cout = netMensuel > 0 ? coutSelonLaPaie(m, netMensuel, reglages, calculer) : coutHoraireCharge(m, reglages)
    return {
      id: m.id, prenom: m.prenom || '', nom: m.nom || '',
      role: m.role || m.poste || 'Ouvrier',
      type_compte: m.type_compte,
      daily_cost: auCentime(cout.jour),
      cout_heure: auCentime(cout.heure),
      indemnite_jour: auCentime(cout.indemnites),
      actif: m.actif !== false,
    }
  })
}

/** Coût d'une journée d'ouvrier par défaut (réglages) : employé sans fiche lisible, ou obra sans équipe désignée. */
export function coutJourParDefaut(reglages: Pick<BTPSettings, 'cout_horaire_ouvrier' | 'charges_patronales_pct'>): number {
  return (reglages.cout_horaire_ouvrier || 15) * (1 + (reglages.charges_patronales_pct || 45) / 100) * 7
}
