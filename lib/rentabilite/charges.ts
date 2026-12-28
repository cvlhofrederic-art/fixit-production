import type { RefTaux, Juridiction, FormeJuridique } from './types'
import { getTaux } from './ref-taux'
import type { TauxApplique } from './types'

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

// ── Input shapes ──

export interface CalcChargesSocialesInput {
  allTaux: RefTaux[]
  juridiction: Juridiction
  formeJuridique: FormeJuridique
  ca: number
  masseSalariale: number
  beneficeBrut: number
  date: Date
}

export interface CalcChargesFiscalesInput {
  allTaux: RefTaux[]
  juridiction: Juridiction
  formeJuridique: FormeJuridique
  beneficeAvantImpot: number
  date: Date
}

export interface ChargesResult {
  montant: number
  taux_appliques: TauxApplique[]
}

// ── Social Charges ──

export function calculeChargesSociales(input: CalcChargesSocialesInput): ChargesResult {
  const { allTaux, juridiction, formeJuridique, ca, masseSalariale, beneficeBrut, date } = input
  const taux_appliques: TauxApplique[] = []

  // FR forms — cotisations on CA
  if (
    formeJuridique === 'auto_entrepreneur' ||
    formeJuridique === 'micro_bic' ||
    formeJuridique === 'micro_bnc'
  ) {
    const entry = getTaux(allTaux, 'FR', 'cotisations_sociales', formeJuridique, date)
    if (!entry) return { montant: 0, taux_appliques }
    taux_appliques.push({ type: 'cotisations_sociales', taux: entry.taux, source: entry.source_reglementaire })
    return { montant: round2((entry.taux / 100) * ca), taux_appliques }
  }

  // EI — SSI on bénéfice brut
  if (formeJuridique === 'ei') {
    const entry = getTaux(allTaux, 'FR', 'cotisations_sociales', 'ei', date)
    if (!entry) return { montant: 0, taux_appliques }
    taux_appliques.push({ type: 'cotisations_sociales', taux: entry.taux, source: entry.source_reglementaire })
    return { montant: round2((entry.taux / 100) * beneficeBrut), taux_appliques }
  }

  // EURL à l'IR (et sociétés de personnes rapportées à elle) : charges patronales des salariés, plus les cotisations du
  // gérant TNS sur le bénéfice qui lui revient (ligne cotisations_sociales eurl_ir, SSI), comme pour l'EI. Avant le
  // 29/11/2026, seules les charges des salariés étaient comptées : une EURL à l'IR paraissait plus rentable qu'une EI.
  if (formeJuridique === 'eurl_ir') {
    const patronales = getTaux(allTaux, 'FR', 'charges_patronales', 'eurl_ir', date)
    const tns = getTaux(allTaux, 'FR', 'cotisations_sociales', 'eurl_ir', date)
    let montant = 0
    if (patronales) {
      taux_appliques.push({ type: 'charges_patronales', taux: patronales.taux, source: patronales.source_reglementaire })
      montant += (patronales.taux / 100) * masseSalariale
    }
    if (tns) {
      taux_appliques.push({ type: 'cotisations_sociales', taux: tns.taux, source: tns.source_reglementaire })
      montant += (tns.taux / 100) * Math.max(0, beneficeBrut - montant)
    }
    return { montant: round2(montant), taux_appliques }
  }

  // FR corporate forms — charges patronales on masse salariale
  if (
    formeJuridique === 'eurl_is' ||
    formeJuridique === 'sarl' ||
    formeJuridique === 'sasu' ||
    formeJuridique === 'sas' ||
    formeJuridique === 'sa_fr'
  ) {
    const entry = getTaux(allTaux, 'FR', 'charges_patronales', formeJuridique, date)
    if (!entry) return { montant: 0, taux_appliques }
    taux_appliques.push({ type: 'charges_patronales', taux: entry.taux, source: entry.source_reglementaire })
    return { montant: round2((entry.taux / 100) * masseSalariale), taux_appliques }
  }

  // PT — trabalhador independente: 21.4% on 70% of CA
  if (formeJuridique === 'trabalhador_independente') {
    const entryTaux = getTaux(allTaux, 'PT', 'cotisations_sociales', 'trabalhador_independente', date)
    const entryBase = getTaux(allTaux, 'PT', 'base_incidence', 'trabalhador_independente', date)
    if (!entryTaux) return { montant: 0, taux_appliques }
    const basePct = entryBase ? entryBase.taux / 100 : 0.7
    const base = ca * basePct
    taux_appliques.push({ type: 'cotisations_sociales', taux: entryTaux.taux, source: entryTaux.source_reglementaire })
    return { montant: round2((entryTaux.taux / 100) * base), taux_appliques }
  }

  // PT — ENI (et titulaire d'EIRL) du BTP, Código dos Regimes Contributivos :
  // - son taux : 25,2 % (art. 168.º n.º 4, empresários em nome individual et titulaires d'EIRL ; ligne eni de ref_taux) ;
  // - sa base : le rendimento relevante, 70 % des prestations de services (art. 162.º n.º 1 a), même ligne base_incidence
  //   que le trabalhador independente). Hypothèse : les travaux sont des prestations de services ; une entreprise en
  //   comptabilité organisée cotise en réalité sur le lucro tributável de l'année précédente (art. 162.º n.º 3), non modélisé ;
  // - ses salariés : TSU patronale de tout employeur (art. 53.º, 23,75 %), sur la masse salariale.
  // Avant le 29/11/2026 : 21,4 % appliqués à tout le chiffre d'affaires, sans TSU des salariés.
  if (formeJuridique === 'eni') {
    const entry = getTaux(allTaux, 'PT', 'cotisations_sociales', 'eni', date)
    const entryBase = getTaux(allTaux, 'PT', 'base_incidence', 'eni', date)
      ?? getTaux(allTaux, 'PT', 'base_incidence', 'trabalhador_independente', date)
    const entryTSU = getTaux(allTaux, 'PT', 'tsu_patronal', 'eni', date)
      ?? getTaux(allTaux, 'PT', 'tsu_patronal', 'lda', date)
    let montant = 0
    if (entry) {
      const basePct = entryBase ? entryBase.taux / 100 : 0.7
      taux_appliques.push({ type: 'cotisations_sociales', taux: entry.taux, source: entry.source_reglementaire })
      montant += (entry.taux / 100) * ca * basePct
    }
    if (entryTSU && masseSalariale > 0) {
      taux_appliques.push({ type: 'tsu_patronal', taux: entryTSU.taux, source: entryTSU.source_reglementaire })
      montant += (entryTSU.taux / 100) * masseSalariale
    }
    return { montant: round2(montant), taux_appliques }
  }

  // PT corporate: TSU patronal + FCT on masse salariale
  if (
    formeJuridique === 'unipessoal_lda' ||
    formeJuridique === 'lda' ||
    formeJuridique === 'sa_pt'
  ) {
    const entryTSU = getTaux(allTaux, 'PT', 'tsu_patronal', formeJuridique, date)
    const entryFCT = getTaux(allTaux, 'PT', 'fct', formeJuridique, date)
    let montant = 0
    if (entryTSU) {
      taux_appliques.push({ type: 'tsu_patronal', taux: entryTSU.taux, source: entryTSU.source_reglementaire })
      montant += (entryTSU.taux / 100) * masseSalariale
    }
    if (entryFCT) {
      taux_appliques.push({ type: 'fct', taux: entryFCT.taux, source: entryFCT.source_reglementaire })
      montant += (entryFCT.taux / 100) * masseSalariale
    }
    return { montant: round2(montant), taux_appliques }
  }

  return { montant: 0, taux_appliques }
}

// ── Fiscal Charges ──

// Forms not subject to corporate tax (IS/IRC)
export const FORMES_SANS_IS: ReadonlySet<FormeJuridique> = new Set<FormeJuridique>([
  'auto_entrepreneur', 'micro_bic', 'micro_bnc', 'ei', 'eurl_ir',
  'eni', 'trabalhador_independente',
])

/**
 * Tranches d'IS / IRC valables à la date : la période de validité (date_debut_validite, date_fin_validite) compte, sans
 * quoi les tranches de deux années (2026 et 2027) s'additionneraient. Avant le 29/11/2026, toutes étaient prises.
 */
function tranchesValides(allTaux: RefTaux[], juridiction: Juridiction, typeCharge: string, date: Date): RefTaux[] {
  const jour = date.toISOString().split('T')[0]
  return allTaux.filter((t) =>
    t.juridiction === juridiction && t.type_charge === typeCharge && t.regime === 'all'
    && t.date_debut_validite <= jour && (!t.date_fin_validite || t.date_fin_validite >= jour))
}

function calculeISFR(allTaux: RefTaux[], benefice: number, date: Date): ChargesResult {
  const taux_appliques: TauxApplique[] = []
  if (benefice <= 0) return { montant: 0, taux_appliques }

  const tranches = tranchesValides(allTaux, 'FR', 'is_seuil_pme', date)
  let is = 0
  for (const tranche of tranches) {
    const min = tranche.seuil_min ?? 0
    const max = tranche.seuil_max ?? Infinity
    if (benefice <= min) continue
    const base = Math.min(benefice, max) - min
    if (base <= 0) continue
    const contribution = (tranche.taux / 100) * base
    is += contribution
    taux_appliques.push({ type: `is_${tranche.taux}pct`, taux: tranche.taux, source: tranche.source_reglementaire })
  }
  return { montant: round2(is), taux_appliques }
}

function calculeIRCPT(allTaux: RefTaux[], benefice: number, date: Date): ChargesResult {
  const taux_appliques: TauxApplique[] = []
  if (benefice <= 0) return { montant: 0, taux_appliques }

  const tranches = tranchesValides(allTaux, 'PT', 'irc_seuil_pme', date)
  let irc = 0
  for (const tranche of tranches) {
    const min = tranche.seuil_min ?? 0
    const max = tranche.seuil_max ?? Infinity
    if (benefice <= min) continue
    const base = Math.min(benefice, max) - min
    if (base <= 0) continue
    const contribution = (tranche.taux / 100) * base
    irc += contribution
    taux_appliques.push({ type: `irc_${tranche.taux}pct`, taux: tranche.taux, source: tranche.source_reglementaire })
  }

  // Derrama municipale : jusqu'à 1,5 % du LUCRO TRIBUTÁVEL (Regime Financeiro das Autarquias Locais, art. 18.º), pas de
  // l'IRC. Avant le 29/11/2026, elle était calculée sur l'IRC (environ 1,5 % × 19 % : sous-estimée de plus de 80 %).
  const derrama = getTaux(allTaux, 'PT', 'derrama_municipal', 'all', date)
  let derramaMontant = 0
  if (derrama) {
    derramaMontant = (derrama.taux / 100) * benefice
    taux_appliques.push({ type: 'derrama_municipal', taux: derrama.taux, source: derrama.source_reglementaire })
  }

  return { montant: round2(irc + derramaMontant), taux_appliques }
}

export function calculeChargesFiscales(input: CalcChargesFiscalesInput): ChargesResult {
  const { allTaux, juridiction, formeJuridique, beneficeAvantImpot, date } = input

  if (FORMES_SANS_IS.has(formeJuridique)) {
    return { montant: 0, taux_appliques: [] }
  }

  if (juridiction === 'FR') {
    return calculeISFR(allTaux, beneficeAvantImpot, date)
  }

  if (juridiction === 'PT') {
    return calculeIRCPT(allTaux, beneficeAvantImpot, date)
  }

  return { montant: 0, taux_appliques: [] }
}
