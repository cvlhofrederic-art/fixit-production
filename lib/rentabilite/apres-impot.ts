/**
 * Impôt, charges sociales et part des charges fixes d'un chantier, avec les taux du logiciel. L'écran Rentabilité d'avant garde
 * son moteur (lib/rentabilite/engine.ts, `resultatDuMoteur`) ; celui du design final part de son seul bénéfice
 * (`apresImpotDuBenefice`). La part des charges fixes et le profil de la société sont les mêmes. Module pur.
 */

import { formeMoteurRentabilite } from '@/lib/btp/pays-societe'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'
import { auCentime } from '@/lib/rentabilite/benefice-chantier'
import { calculeChargesFiscales, calculeChargesSociales, FORMES_SANS_IS, type ChargesResult } from '@/lib/rentabilite/charges'
import { calculeRentabilite } from '@/lib/rentabilite/engine'
import type { PeriodeFraisStructure } from '@/lib/rentabilite/periode-frais-structure'
import { calculeQuotePartFixes } from '@/lib/rentabilite/repartition'
import type { FormeJuridique, Juridiction, RefTaux, ResultatRentabilite } from '@/lib/rentabilite/types'

/** Chiffre d'affaires et coûts d'un chantier, hors taxes et sans charges fixes. */
export interface ComptesPourMoteur {
  id: string
  ca: number
  /** Prix de la fiche. */
  prix: number
  mainOeuvre: number
  materiaux: number
  /** Carburant, péages et autres coûts. */
  frais: number
}

/** Société : c'est elle qui dit l'impôt et les charges sociales. */
export interface ProfilFiscal {
  juridiction: Juridiction
  formeJuridique: FormeJuridique
  regimeTva: string
}

/** Profil de la société d'après ses réglages ; `pays` sert quand ils ne disent pas le leur. */
export function profilFiscal(reglages: Partial<BTPSettings> | undefined, pays: Juridiction): ProfilFiscal {
  return {
    juridiction: reglages?.country || pays,
    formeJuridique: formeMoteurRentabilite(reglages?.statut_juridique || 'auto_entrepreneur', reglages?.taux_is) as FormeJuridique,
    regimeTva: reglages?.regime_tva || 'reel_normal',
  }
}

/**
 * Part des charges fixes que porte un chantier : charges de sa période (mois × charges du mois) × son CA ÷ CA de cette
 * période, soit le taux de frais de structure de sa période appliqué à son CA (lib/rentabilite/periode-frais-structure.ts).
 */
export function partDesChargesFixes(ca: number, joursReel: number, periode: PeriodeFraisStructure | undefined, chargesDuMois: number): number {
  return calculeQuotePartFixes({
    mode: 'prorata_ca',
    ca_chantier: ca,
    ca_total_periode: periode?.caPeriode ?? 0,
    jours_chantier: joursReel,
    jours_total_periode: 22,
    charges_fixes_mensuelles: chargesDuMois,
    duree_mois: periode?.mois ?? 0,
  })
}

export function resultatDuMoteur(
  { id, ca, prix, mainOeuvre, materiaux, frais }: ComptesPourMoteur, partFixe: number,
  { profil, refTaux, date }: { profil: ProfilFiscal; refTaux: RefTaux[]; date: Date },
): ResultatRentabilite {
  return calculeRentabilite({
    chantier_id: id,
    montant_facture_ht: ca,
    montant_devis_ht: prix,
    couts: { materiaux, main_oeuvre: mainOeuvre, sous_traitance: 0, frais_annexes: frais },
    masse_salariale_brute: mainOeuvre,
    juridiction: profil.juridiction,
    forme_juridique: profil.formeJuridique,
    regime_tva: profil.regimeTva,
    periode: date,
  }, refTaux, partFixe)
}

/** Ce que le bénéfice doit encore : estimations, au centime. */
export interface ApresImpot {
  /** Cotisations d'un indépendant sur ses recettes ou son bénéfice ; null pour une société, dont les salariés sont déjà comptés. */
  cotisations: number | null
  /** Impôt sur les sociétés ; null pour un indépendant : son impôt sur le revenu dépend du foyer. */
  impot: number | null
  net: number
}

const aUnTaux = ({ taux_appliques }: ChargesResult, debut: RegExp): boolean => taux_appliques.some(({ type }) => debut.test(type))

/**
 * Impôt et cotisations sur le bénéfice d'un chantier, charges fixes comprises (design final). Le coût horaire comprend déjà
 * les charges des salariés : aucune ne s'y ajoute.
 *
 * Cotisations d'un indépendant, avant ou après les charges fixes ? EI et EURL à l'IR cotisent sur leur bénéfice (ref_taux :
 * « Cotisations SSI sur bénéfice »), et un loyer ou une assurance le diminuent : la bonne base est donc le bénéfice charges fixes
 * comprises, celle d'ici. Le moteur de l'écran d'avant prend la marge avant charges fixes et en compte trop ; il reste tel quel.
 * ENI et trabalhador independente cotisent sur 70 % de leurs recettes (Código dos Regimes Contributivos, art. 162.º n.º 1 a)), et
 * une micro-entreprise sur toutes : les charges fixes n'y changent rien, les deux calculs ont la même base.
 *
 * `jour` : jour du calcul (AAAA-MM-JJ), sans décalage d'heure le soir ou le 1er janvier. Null si aucun taux n'est en vigueur ce
 * jour-là pour cette forme de société : zéro charge serait faux.
 */
export function apresImpotDuBenefice(
  { ca, benefice }: { ca: number; benefice: number }, { profil, refTaux, jour }: { profil: ProfilFiscal; refTaux: RefTaux[]; jour: string },
): ApresImpot | null {
  const societe = { allTaux: refTaux, juridiction: profil.juridiction, formeJuridique: profil.formeJuridique, date: new Date(`${jour}T12:00:00Z`) }
  if (FORMES_SANS_IS.has(profil.formeJuridique)) {
    // Une perte ne rembourse aucune cotisation.
    const cotisations = calculeChargesSociales({ ...societe, ca, masseSalariale: 0, beneficeBrut: Math.max(0, benefice) })
    if (!aUnTaux(cotisations, /^cotisations_/)) return null
    return { cotisations: cotisations.montant, impot: null, net: auCentime(benefice - cotisations.montant) }
  }
  const impot = calculeChargesFiscales({ ...societe, beneficeAvantImpot: benefice })
  if (benefice > 0 && !aUnTaux(impot, /^(is|irc)_/)) return null
  return { cotisations: null, impot: impot.montant, net: auCentime(benefice - impot.montant) }
}
