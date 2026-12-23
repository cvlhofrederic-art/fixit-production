/**
 * Coût des employés d'une société BTP, calculé par le moteur de paie : une journée, une heure chargée et les indemnités
 * d'une journée de chacun. Sorti de l'écran Chantiers le 23/12/2026 pour servir aussi à la « Marge moyenne » du Tableau
 * de bord final : une obra y est chiffrée avec les mêmes coûts, donc avec la même marge.
 *
 * Attend les fiches BRUTES de GET /api/btp?table=membres. Celles de useBTPData portent des charges par défaut (22 % et
 * 45 %) quand la fiche n'en dit rien : le moteur de paie ne prendrait plus les taux du pays de la société.
 */

import type { BTPSettings } from '@/lib/hooks/use-btp-data'

/** Fiche d'employé telle que la base la rend (colonnes lues ici seulement). */
export interface FicheEmploye {
  id: string
  prenom?: string
  nom?: string
  role?: string
  poste?: string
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
  daily_cost: number; actif: boolean
  /** Coût horaire chargé (moteur de paie), pour les heures pointées. */
  cout_heure: number
  /** Indemnités d'une journée (panier, trajet), hors coût horaire : ajoutées une fois par jour pointé. */
  indemnite_jour: number
}

const auCentime = (montant: number): number => Math.round(montant * 100) / 100

/** Chiffre chaque fiche. Le moteur de paie est chargé à la demande : il ne pèse pas sur l'ouverture des écrans. */
export async function chiffrerEmployes(fiches: readonly FicheEmploye[], reglages: BTPSettings): Promise<EmployeChiffre[]> {
  const { calculateEmployeeCost } = await import('@/lib/payroll/engine')
  const country = reglages.country || 'FR'
  const companyType = reglages.company_type || reglages.statut_juridique || (country === 'FR' ? 'sarl' : 'lda')
  return fiches.map((m) => {
    const netSalary = m.salaire_net_mensuel || m.salaire_net || 0
    let dailyCost = 0
    let coutHeure = 0
    let indemniteJour = 0
    if (netSalary > 0) {
      const b = calculateEmployeeCost({
        country, company_type: companyType, net_salary: netSalary,
        heures_hebdo: m.heures_hebdo || 35,
        panier_repas_jour: m.panier_repas_jour || 0,
        indemnite_trajet_jour: m.indemnite_trajet_jour || 0,
        prime_mensuelle: m.prime_mensuelle || 0,
        overrides: {
          employee_charge_rate: m.charges_salariales_pct ? m.charges_salariales_pct / 100 : undefined,
          employer_charge_rate: m.charges_patronales_pct ? m.charges_patronales_pct / 100 : undefined,
        },
      })
      dailyCost = b.cost_per_day
      coutHeure = b.cost_per_hour
      indemniteJour = b.indemnites_jour
    } else {
      const ch = m.cout_horaire || reglages.cout_horaire_ouvrier || 15
      const cp = (m.charges_patronales_pct || reglages.charges_patronales_pct || 45) / 100
      dailyCost = ch * (1 + cp) * 7
      coutHeure = ch * (1 + cp)
    }
    return {
      id: m.id, prenom: m.prenom || '', nom: m.nom || '',
      role: m.role || m.poste || 'Ouvrier',
      daily_cost: auCentime(dailyCost),
      cout_heure: auCentime(coutHeure),
      indemnite_jour: auCentime(indemniteJour),
      actif: m.actif !== false,
    }
  })
}

/** Coût d'une journée d'ouvrier par défaut (réglages) : employé sans fiche lisible, ou obra sans équipe désignée. */
export function coutJourParDefaut(reglages: Pick<BTPSettings, 'cout_horaire_ouvrier' | 'charges_patronales_pct'>): number {
  return (reglages.cout_horaire_ouvrier || 15) * (1 + (reglages.charges_patronales_pct || 45) / 100) * 7
}
