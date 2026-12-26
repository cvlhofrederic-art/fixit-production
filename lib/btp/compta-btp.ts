/**
 * Comptabilité intelligente d'une société BTP : charges fixes ramenées au mois, coût du gérant, postes et note d'un chantier,
 * « et si… » d'un retard ou d'ouvriers en plus. Calculs purs, partagés par l'écran actuel et par celui du design final ;
 * ceux du seul écran actuel sont à la fin.
 *
 * Aucun de ces calculs n'a été relu par un comptable.
 */

import type { FraiFixe, BTPSettings } from '@/lib/hooks/use-btp-data'
import { calculateBossCost, type BossPayrollResult } from '@/lib/payroll/engine'
import { calculateChantierProfitability, calculateGlobalProfitability } from '@/lib/services/profitability'
import type { ChantierProfitability, WorkerDetail } from '@/lib/services/pipeline-types'
import { simulateTax } from '@/lib/services/tax-simulation'
import { repartitionDepensesObra, type DepenseObra } from './rentabilite-obra'

/** Une ligne de la vue v_rentabilite_chantier (GET /api/btp?table=rentabilite). */
export interface LigneRentabilite {
  chantier_id: string; titre: string; client: string; budget: number
  date_debut: string; date_fin: string; statut: string
  marge_prevue_pct: number; tva_taux: number; montant_facture: number
  acompte_recu: number; penalite_retard_jour: number
  jours_prevu: number; total_heures: number; nb_ouvriers: number
  nb_jours_pointes: number
  cout_main_oeuvre_brut: number; cout_charges_patronales: number; cout_indemnites: number; cout_main_oeuvre_total: number
  total_materiaux: number; total_autres: number; total_depenses: number
  cout_total: number; ca_reel: number; benefice_net: number
  benefice_par_homme_jour: number; perte_par_jour_retard: number
  // Factures et devis liés
  montant_facture_ht_lie?: number; montant_devis_ht_lie?: number
  nb_factures_liees?: number; nb_devis_lies?: number
  total_frais_annexes_factures?: number; total_frais_annexes_devis?: number
  detail_ouvriers: WorkerDetail[]
}

/** Une ligne de `charges_fixes`. */
export interface ChargeFixe { id: string; label: string; montant: number; frequence: string; categorie: string }

export const JOURS_OUVRES_PAR_MOIS = 22

const MOIS_PAR_PERIODE: Readonly<Record<string, number>> = { mensuel: 1, trimestriel: 3, annuel: 12 }

/** Montant d'une charge, ramené au mois ; une fréquence inconnue ne compte pas. */
export function chargeParMois({ montant, frequence }: Pick<ChargeFixe, 'montant' | 'frequence'>): number {
  const mois = MOIS_PAR_PERIODE[frequence]
  return mois ? montant / mois : 0
}

export const totalMensuelDesCharges = (charges: readonly Pick<ChargeFixe, 'montant' | 'frequence'>[]): number =>
  charges.reduce((total, charge) => total + chargeParMois(charge), 0)

/** Ancienne liste de frais fixes, gardée dans les réglages (`frais_fixes_mensuels`) : au mois ou à l'année. */
export const totalMensuelDesAnciensFrais = (frais: readonly FraiFixe[] | null | undefined): number =>
  (frais || []).reduce((total, { frequence, montant }) => total + (frequence === 'annuel' ? montant / 12 : montant), 0)

/** L'ancien écran lit un zéro comme un champ vide : il reprend le taux de la forme, et ne chiffre pas un salaire de 0. */
interface LectureDesZeros { zeroEstUnReglage?: boolean }

/** Salaire brut, cotisations et coût du gérant pour un mois ; null sans salaire réglé. */
export function coutDuGerant(reglages: BTPSettings, { zeroEstUnReglage = false }: LectureDesZeros = {}): BossPayrollResult | null {
  const estRegle = (valeur: number | null | undefined): valeur is number =>
    valeur !== null && valeur !== undefined && (valeur > 0 || (zeroEstUnReglage && Number(valeur) === 0))
  const { salaire_patron_mensuel: base, taux_cotisations_patron: taux } = reglages
  if (!estRegle(base)) return null
  return calculateBossCost({
    country: reglages.country || 'FR',
    company_type: reglages.company_type || reglages.statut_juridique || 'sarl',
    salary: base,
    salary_type: reglages.salaire_patron_type || 'net',
    override_charge_rate: estRegle(taux) ? taux / 100 : undefined,
  })
}

/** Ce que le gérant coûte à la société chaque mois, cotisations comprises ; 0 sans salaire réglé. */
export const coutMensuelDuGerant = (reglages: BTPSettings, zeros?: LectureDesZeros): number => coutDuGerant(reglages, zeros)?.total_cost ?? 0

export interface PostesDuChantier { materiaux: number; carburant: number | null; peages: number | null; autres: number }

/**
 * Où est parti l'argent d'un chantier, hors main-d'œuvre : matériaux (vue de rentabilité), carburant et péages (dépenses
 * rattachées), et le reste des « autres dépenses » de la vue sans eux. Dépenses non lues (null) : carburant et péages sont
 * inconnus, les « autres » de la vue restent entières.
 */
export function postesDuChantier(ligne: LigneRentabilite, depenses: readonly DepenseObra[] | null): PostesDuChantier {
  const { total_materiaux: materiaux, total_autres: autres } = ligne
  if (!depenses) return { materiaux, carburant: null, peages: null, autres: autres || 0 }
  const { carburant, peages } = repartitionDepensesObra(depenses, ligne.chantier_id)
  return { materiaux, carburant, peages, autres: Math.max(0, (autres || 0) - carburant - peages) }
}

/** Bénéfice, marge et note sur 10 d'un chantier (lib/services/profitability.ts). */
export const chiffrerChantier = (ligne: LigneRentabilite): ChantierProfitability =>
  calculateChantierProfitability({ ...ligne, id: ligne.chantier_id }, { ...ligne, detail_ouvriers: ligne.detail_ouvriers || [] })

export interface HypothesesDuChantier { jours: number; ouvriers: number }

export interface ChantierSimule { perteRetard: number; coutOuvriers: number; benefice: number; marge: number }

const HEURES_PAR_JOUR = 8

/**
 * « Et si… » : un jour de retard coûte la perte par jour de la vue ; un ouvrier de plus est payé 8 heures par jour, au coût
 * horaire et aux charges des réglages, sur les jours déjà pointés du chantier (un au moins).
 */
export function simulerChantier(
  { benefice, ca, perteParJour, joursPointes }: { benefice: number; ca: number; perteParJour: number; joursPointes: number },
  { jours, ouvriers }: HypothesesDuChantier,
  { cout_horaire_ouvrier: coutHoraire, charges_patronales_pct: charges }: Pick<BTPSettings, 'cout_horaire_ouvrier' | 'charges_patronales_pct'>,
): ChantierSimule {
  const perteRetard = perteParJour * jours
  const parJour = ouvriers * HEURES_PAR_JOUR * coutHoraire * (1 + charges / 100)
  const coutOuvriers = parJour * Math.max(1, joursPointes || 1)
  const nouveau = benefice - perteRetard - coutOuvriers
  return { perteRetard, coutOuvriers, benefice: nouveau, marge: ca > 0 ? (nouveau / ca) * 100 : 0 }
}

// ── Écran d'avant le design final ────────────────────────────────────────────

const compteDansLeBilan = ({ statut }: LigneRentabilite): boolean => statut === 'En cours' || statut === 'Terminé'

/** Note et résultat des chantiers en cours et terminés. */
export const chiffrerLesChantiers = (lignes: readonly LigneRentabilite[]): ChantierProfitability[] => lignes.filter(compteDansLeBilan).map(chiffrerChantier)

interface EntreeBilan {
  lignes: readonly LigneRentabilite[]
  chantiers: ChantierProfitability[]
  /** Par mois : ancienne liste de frais fixes, et gérant cotisations comprises. */
  fraisFixes: number
  gerant: number
  reglages: BTPSettings
}

/** Totaux, impôt et TVA estimée. Un mois compte par mois de début différent ; 30 % des coûts sont pris pour des achats. */
export function bilanDesChantiers({ lignes, chantiers, fraisFixes, gerant, reglages }: EntreeBilan) {
  const comptees = lignes.filter(compteDansLeBilan)
  const nbMois = Math.max(1, new Set(comptees.map((ligne) => (ligne.date_debut || '').slice(0, 7))).size)
  const global = calculateGlobalProfitability({
    chantiers,
    frais_fixes_mensuel: fraisFixes,
    salaire_patron_charge: gerant,
    amortissements: reglages.amortissements_mensuels || 0,
    taux_is: (reglages.taux_is ?? 25) / 100, // 0 est un vrai taux (ENI, SNC à l'IR) : ne pas retomber sur 25 %
    nb_mois: nbMois,
  })
  // Impôt par tranches (FR 15/25 % ; PT de l'année, 2026 : 15/19 %, lib/services/tax-simulation.ts).
  const country = reglages.country || 'FR'
  const impot = simulateTax({
    country,
    regime: country === 'FR' ? 'is' : 'irc',
    benefice_imposable: global.benefice_brut,
    ca_total_ht: global.total_ca,
    tva_taux: country === 'FR' ? 0.20 : 0.23,
    total_achats_ht: global.total_cout_chantiers * 0.3,
    salaire_patron_net: reglages.salaire_patron_mensuel || 0,
  })
  return {
    nbChantiers: global.nb_chantiers, ca: global.total_ca, cout: global.total_cout_chantiers, marge: global.marge_globale_pct,
    impots: impot.is_total, benefApresImpots: impot.benefice_apres_impots, tauxEffectif: impot.taux_effectif, tvaAPayer: impot.tva_a_payer,
    irAlternative: impot.ir_alternative, recommendation: impot.recommendation,
  }
}

/** Fiche d'employé telle que la route la rend, ou sous ses anciens noms. */
export interface MembreCompta {
  id: string; prenom?: string; nom?: string; typeCompte?: string; type_compte?: string; type_contrat?: string
  cout_horaire?: number; coutHoraire?: number; charges_pct?: number; chargesPct?: number; panier_repas_jour?: number; indemnite_trajet_jour?: number
}

/**
 * Coût d'un employé : coût horaire et charges de sa fiche, sinon ceux des réglages. L'écran final prend le calcul de l'écran
 * Équipes (`chiffrerMembre`), pour que la même personne y ait le même coût.
 */
export function coutHoraireDuMembre(membre: MembreCompta, reglages: BTPSettings) {
  const horaire = membre.cout_horaire || membre.coutHoraire || reglages.cout_horaire_ouvrier
  const charges = membre.charges_pct || membre.chargesPct || reglages.charges_patronales_pct
  const indemnites = (membre.panier_repas_jour || 0) + (membre.indemnite_trajet_jour || 0)
  const reelParHeure = horaire * (1 + charges / 100)
  return { horaire, charges, indemnites, reelParHeure, reelParJour: reelParHeure * HEURES_PAR_JOUR + indemnites }
}
