import type { MaterialPhase } from '@/lib/estimation-materiaux'
import { nombre } from '../commun/formats'

export type Mots = Readonly<{ fr: string; pt: string }>
export const dire = ({ fr, pt }: Mots, isPt: boolean): string => (isPt ? pt : fr)

export const NOM_DE_L_ECRAN: Mots = { fr: 'Estimation des matériaux', pt: 'Estimativa de materiais' }
export const RECOMMENCER: Mots = { fr: 'Repartir de zéro', pt: 'Recomeçar do zero' }
/** Le premier nom d'une paire suit le nombre 1, le second les autres. */
export const OUVRAGES = { fr: ['ouvrage', 'ouvrages'], pt: ['trabalho', 'trabalhos'] } as const
export const MATERIAUX = { fr: ['matériau', 'matériaux'], pt: ['material', 'materiais'] } as const

/** Les matériaux en option forment une dernière phase, à part. */
export type Phase = MaterialPhase | 'options'
export const PHASES: Readonly<Record<Phase, Mots>> = {
  preparation: { fr: 'Préparation (en amont)', pt: 'Preparação (a montante)' },
  principal: { fr: 'Ouvrage principal', pt: 'Trabalho principal' },
  accessoires: { fr: 'Accessoires de mise en œuvre', pt: 'Acessórios de execução' },
  finitions: { fr: 'Finitions', pt: 'Acabamentos' },
  options: { fr: 'Options conditionnelles', pt: 'Opções condicionais' },
}

/** « 3,78 » ou « 24 » : deux décimales, sauf pour un nombre rond. */
export function quantite(valeur: number): string {
  const texte = nombre(valeur, 2)
  return texte.endsWith(',00') ? texte.slice(0, -3) : texte
}

const UNITES: Readonly<Record<string, Mots>> = { m2: { fr: 'm²', pt: 'm²' }, m3: { fr: 'm³', pt: 'm³' }, u: { fr: 'u', pt: 'un' } }
export const uniteEcrite = (unite: string, isPt: boolean): string => (UNITES[unite] ? dire(UNITES[unite], isPt) : unite)
