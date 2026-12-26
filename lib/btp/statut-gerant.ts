/**
 * Statut social du gérant d'une société BTP, déduit de sa forme et, en France, de sa part du capital.
 *
 * France (URSSAF 2025, Code de commerce art. L223-18 pour la SARL, L227-6 pour la SAS) :
 *   SARL, EURL, SNC, plus de 50 % du capital : TNS (SSI), charges d'environ 40 à 45 % ; égalitaire (50 %) : pareil ;
 *   moins de 50 % : assimilé salarié (URSSAF), environ 60 à 80 %, sans chômage ;
 *   SAS, SASU, SA : assimilé salarié, quelle que soit la part.
 *   Un gérant majoritaire ne peut pas avoir de contrat de travail dans sa propre société.
 * Portugal (Segurança Social 2025, CIRS art. 2.º et 11.º) :
 *   Lda, SA : MOE (membro de órgão estatutário), TSU de 23,75 % pour la société et 11 % pour lui ;
 *   ENI, EIRL : trabalhador independente (Recibo Verde), 21,41 %.
 */

import type { SocieteEmployeur } from '@/lib/btp/equipes'

export interface StatutGerant {
  statut: 'tns' | 'assimile_salarie' | 'moe_pt' | 'independant_pt'
  label_fr: string
  label_pt: string
  fiche_de_paie: boolean
  charges_estimees: string
  alerte: string | null
  alerte_pt: string | null
}

const SANS_ALERTE = { alerte: null, alerte_pt: null }

const INDEPENDANT_PT: StatutGerant = {
  statut: 'independant_pt',
  label_fr: 'Travailleur indépendant (Recibo Verde)',
  label_pt: 'Trabalhador Independente (Recibo Verde)',
  fiche_de_paie: false,
  charges_estimees: '21,41%',
  ...SANS_ALERTE,
}
const MOE_PT: StatutGerant = {
  statut: 'moe_pt',
  label_fr: 'Gérant — Membre Organe Statutaire (MOE)',
  label_pt: 'Gerente: membro de órgão estatutário (MOE)',
  fiche_de_paie: true,
  charges_estimees: '23,75% patronal + 11% salarial',
  ...SANS_ALERTE,
}
const PRESIDENT: StatutGerant = {
  statut: 'assimile_salarie',
  label_fr: 'Président / DG — Assimilé salarié',
  label_pt: 'Presidente / DG: equiparado a assalariado',
  fiche_de_paie: true,
  charges_estimees: '60-80%',
  ...SANS_ALERTE,
}
const MAJORITAIRE: StatutGerant = {
  statut: 'tns',
  label_fr: 'Gérant majoritaire — TNS (SSI)',
  label_pt: 'Gerente maioritário: trabalhador independente',
  fiche_de_paie: false,
  charges_estimees: '40-45%',
  alerte: 'Un gérant majoritaire ne peut pas avoir de contrat de travail dans sa société (art. L223-18 C.com).',
  alerte_pt: 'Um gerente maioritário não pode ter contrato de trabalho na sua própria sociedade (art. L223-18 do Código Comercial francês).',
}
const EGALITAIRE: StatutGerant = {
  statut: 'tns',
  label_fr: 'Gérant égalitaire — TNS (SSI)',
  label_pt: 'Gerente com 50% do capital: trabalhador independente',
  fiche_de_paie: false,
  charges_estimees: '40-45%',
  alerte: '50% = égalitaire → traité comme majoritaire par l\'URSSAF.',
  alerte_pt: '50% do capital: tratado como maioritário pela segurança social francesa.',
}
const MINORITAIRE: StatutGerant = {
  statut: 'assimile_salarie',
  label_fr: 'Gérant minoritaire — Assimilé salarié',
  label_pt: 'Gerente minoritário: equiparado a assalariado',
  fiche_de_paie: true,
  charges_estimees: '60-80%',
  ...SANS_ALERTE,
}

export function statutDuGerant({ pays, forme, config }: SocieteEmployeur, partDuCapital: number): StatutGerant {
  if (pays === 'PT') return config.boss_is_tns ? INDEPENDANT_PT : MOE_PT
  if (['sas', 'sasu', 'sa', 'sca'].includes(forme)) return PRESIDENT
  if (partDuCapital > 50) return MAJORITAIRE
  return partDuCapital === 50 ? EGALITAIRE : MINORITAIRE
}

/** La part du capital ne change le statut que dans ces formes françaises : ailleurs, elle n'est pas demandée. */
export const partDuCapitalDemandee = ({ pays, forme }: SocieteEmployeur): boolean =>
  pays === 'FR' && ['sarl', 'eurl', 'snc', 'scs'].includes(forme)
