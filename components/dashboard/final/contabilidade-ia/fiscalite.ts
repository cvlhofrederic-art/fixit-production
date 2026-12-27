import { JOURS_OUVRES_PAR_MOIS } from '@/lib/btp/compta-btp'
import { jourDe, somme, type FacturePainel } from '@/lib/btp/painel'
import { montantDepense, type DepenseObra } from '@/lib/btp/rentabilite-obra'
import { TAUX_NORMAL, taxeDeLaFacture } from '@/lib/btp/taxe-facture'
import type { Country } from '@/lib/config/companyTypes'
import { estDocumentEmis, facturesDuChiffreAffaires } from '@/lib/documents/liste-effective'
import { simulateTax } from '@/lib/services/tax-simulation'
import { joursEntre } from '../commun/formats'
import type { Manque } from '../commun/manque'

/** Ce que la société doit couvrir chaque mois avant tout bénéfice. */
export interface ChargesDuMois {
  gerant: number
  fixes: number
  amortissements: number
  total: number
  parJour: number
}

export function chargesDuMois(gerant: number, fixes: number, amortissements: number): ChargesDuMois {
  const total = somme([gerant, fixes, amortissements])
  return { gerant, fixes, amortissements, total, parJour: total / JOURS_OUVRES_PAR_MOIS }
}

const JOURS_PAR_MOIS = 30.44

/**
 * Mois écoulés depuis le début du premier chantier, à une décimale, un au moins. Sans limite d'un an : les charges fixes
 * couvrent la même durée que la facturation de ces chantiers.
 */
export function moisDActivite(debuts: readonly (Date | null)[], aujourdhui: Date): number {
  const premier = Math.min(aujourdhui.getTime(), ...debuts.flatMap((debut) => (debut ? [debut.getTime()] : [])))
  return Math.max(1, Math.round((joursEntre(new Date(premier), aujourdhui) / JOURS_PAR_MOIS) * 10) / 10)
}

export interface Impot {
  /** Charges fixes, gérant et amortissements sur toute la durée d'activité. */
  charges: number
  imposable: number
  montant: number
  /** En % du bénéfice. */
  taux: number
  /** Ce qui reste après impôts ; négatif en cas de perte. */
  net: number
  /** Impôt sur le revenu du dirigeant, s'il coûtait nettement moins : une société française seulement. */
  impotSurLeRevenu?: number
}

interface EntreeDeLImpot { pays: Country; marge: number; parMois: number; mois: number; annee: number; salaireDuGerant: number }

/** Une perte ne paie pas d'impôt, et reste négative. */
export function estimerLImpot({ pays, marge, parMois, mois, annee, salaireDuGerant }: EntreeDeLImpot): Impot {
  const charges = somme([parMois * mois])
  const imposable = somme([marge, -charges])
  const { is_total: montant, taux_effectif: taux, ir_alternative: revenu, recommendation } = simulateTax({
    country: pays, regime: pays === 'FR' ? 'is' : 'irc', benefice_imposable: imposable, annee, salaire_patron_net: salaireDuGerant,
    // Sa TVA suppose un taux et une part d'achats uniques : l'écran la calcule sur les factures et les dépenses.
    ca_total_ht: 0, tva_taux: 0, total_achats_ht: 0,
  })
  return { charges, imposable, montant, taux, net: somme([imposable, -montant]), impotSurLeRevenu: recommendation === 'ir' ? revenu : undefined }
}

interface EntreeDeLaTaxe {
  documents: readonly FacturePainel[]
  depenses: readonly DepenseObra[]
  annee: number
  pays: Country
}

/**
 * Taxe des factures de l'année, avoirs déduits, moins celle des dépenses de l'année ; négative : un crédit. Toutes les dépenses
 * comptent au taux normal : leur vrai taux n'est pas enregistré.
 */
export function taxeAPayer({ documents, depenses, annee, pays }: EntreeDeLaTaxe): number | Manque {
  const deLAnnee = (date: unknown): boolean => jourDe(date)?.startsWith(`${annee}-`) ?? false
  const facturee = facturesDuChiffreAffaires(documents)
    .filter((document) => estDocumentEmis(document) && deLAnnee(document.docDate)).map((document) => taxeDeLaFacture(document, pays).montant)
  if (facturee.includes(null)) return 'incomplète'
  const payee = depenses.filter(({ date }) => deLAnnee(date)).map((depense) => -montantDepense(depense) * TAUX_NORMAL[pays])
  return somme([...facturee.map((taxe) => taxe ?? 0), ...payee])
}

/** Une liste coupée garde les dépenses les plus récentes : l'année y est entière dès qu'elle remonte avant elle. */
export const anneeEntiere = (depenses: readonly DepenseObra[], annee: number): boolean => depenses.some(({ date }) => (jourDe(date) ?? '9999') < `${annee}-01-01`)
