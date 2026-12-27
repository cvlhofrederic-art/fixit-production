import { JOURS_OUVRES_PAR_MOIS } from '@/lib/btp/compta-btp'
import { jourDe, somme, type FacturePainel } from '@/lib/btp/painel'
import { montantDepense, type DepenseObra } from '@/lib/btp/rentabilite-obra'
import type { Country } from '@/lib/config/companyTypes'
import { buildDocumentLines } from '@/lib/devis-totals'
import { estDocumentEmis, facturesDuChiffreAffaires } from '@/lib/documents/liste-effective'
import { totalTtcListe, type PersistedDocument } from '@/lib/documents/liste-factures'
import { simulateTax } from '@/lib/services/tax-simulation'
import { docRevenueHT } from '@/lib/stats-doc-total'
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

/** Taux normal, celui que le calcul applique à toutes les dépenses : leur vrai taux n'est pas enregistré. */
const TAUX_NORMAL: Readonly<Record<Country, number>> = { FR: 0.2, PT: 0.23 }

interface EntreeDeLaTaxe {
  documents: readonly FacturePainel[]
  depenses: readonly DepenseObra[]
  annee: number
  pays: Country
}

/**
 * Taxe d'une facture, d'après ses lignes. Sans ligne, elle n'a que son total hors taxes : sa taxe est inconnue (null). Les
 * champs d'anciennes lignes sont repris sous le nom que lit le calcul de l'écran Factures, sinon leur montant hors taxes
 * passerait pour de la taxe en moins.
 */
function taxeDuDocument(document: FacturePainel, pays: Country): number | null {
  const lignes = buildDocumentLines(document as Parameters<typeof buildDocumentLines>[0])
  const horsTaxes = docRevenueHT(document)
  if (lignes.length === 0) return horsTaxes === 0 ? 0 : null
  const lines = lignes.map((ligne) => ({ ...ligne, totalHT: ligne.totalHT ?? ligne.total_ht ?? ligne.total ?? 0, tvaRate: ligne.tvaRate ?? ligne.tva_rate ?? TAUX_NORMAL[pays] * 100 }))
  const aplati = { ...document, lines, laborLines: [], materialLines: [], fraisLines: [], fraisAnnexes: [], customTables: [] }
  return totalTtcListe(aplati as unknown as PersistedDocument, 'pro_societe') - horsTaxes
}

/** Taxe des factures de l'année, avoirs déduits, moins celle des dépenses de l'année ; négative : un crédit. */
export function taxeAPayer({ documents, depenses, annee, pays }: EntreeDeLaTaxe): number | Manque {
  const deLAnnee = (date: unknown): boolean => jourDe(date)?.startsWith(`${annee}-`) ?? false
  const facturee = facturesDuChiffreAffaires(documents)
    .filter((document) => estDocumentEmis(document) && deLAnnee(document.docDate)).map((document) => taxeDuDocument(document, pays))
  if (facturee.includes(null)) return 'incomplète'
  const payee = depenses.filter(({ date }) => deLAnnee(date)).map((depense) => -montantDepense(depense) * TAUX_NORMAL[pays])
  return somme([...facturee.map((taxe) => taxe ?? 0), ...payee])
}

/** Une liste coupée garde les dépenses les plus récentes : l'année y est entière dès qu'elle remonte avant elle. */
export const anneeEntiere = (depenses: readonly DepenseObra[], annee: number): boolean => depenses.some(({ date }) => (jourDe(date) ?? '9999') < `${annee}-01-01`)
