/**
 * Retenues de garantie d'une société BTP : montant retenu, libération un an après la fin des travaux, totaux par statut.
 * Logique pure, partagée par l'écran actuel et par le design final. Les dates sont des jours AAAA-MM-JJ.
 */

import { cleDate, dateDeCle, dateValide, joursEntre } from '@/lib/agenda/dates'

/** En cours, libération (« mainlevée ») demandée, puis somme rendue. */
export type StatutRetenue = 'active' | 'mainlevée_demandée' | 'libérée'

/** Retenue, telle que useBTPData la rend. */
export interface Retenue {
  id: string
  chantier: string
  chantier_id?: string
  client: string
  montantMarche: number
  /** Pourcentage du montant du marché. */
  tauxRetenue: number
  montantRetenu: number
  /** '' quand elle n'est pas connue. */
  dateFinTravaux: string
  /** Jour où la retenue a vraiment été libérée ; le jour prévu : dateLiberationPrevue. */
  dateLiberation?: string
  statut: StatutRetenue
  /** Une caution bancaire remplace la somme retenue. */
  caution: boolean
}

export interface TotalRetenues {
  nombre: number
  montant: number
}
export type TotauxRetenues = Readonly<Record<StatutRetenue, TotalRetenues>>

/** Taux d'une retenue, en pourcentage. */
const TAUX = { minimum: 1, maximum: 10, habituel: 5 }

/** Taux saisi, ramené entre 1 et 10 ; vide ou nul, il vaut 5. */
export const tauxAdmis = (taux: number): number => Math.min(TAUX.maximum, Math.max(TAUX.minimum, taux || TAUX.habituel))

/** Sans arrondi, comme l'écran l'envoie : la base garde deux décimales. */
export function montantDeLaRetenue(montantMarche: number, tauxRetenue: number): number {
  return montantMarche * tauxRetenue / 100
}

/** Jour où la retenue peut être libérée ; '' sans fin des travaux lisible. Un 29 février donne le 1er mars. */
export function dateLiberationPrevue(finTravaux: string): string {
  if (!dateValide(finTravaux)) return ''
  const fin = dateDeCle(finTravaux)
  return cleDate(new Date(fin.getFullYear() + 1, fin.getMonth(), fin.getDate()))
}

/** Jours du calendrier avant la libération : 0 le jour même, négatif ensuite ; null sans fin des travaux lisible. */
export function joursAvantLiberation(finTravaux: string, aujourdhui: string): number | null {
  const liberation = dateLiberationPrevue(finTravaux)
  return liberation ? joursEntre(aujourdhui, liberation) : null
}

/** Une retenue, et le jour prévu de sa libération. */
export interface RetenueDatee extends Retenue {
  /** '' sans fin des travaux lisible. */
  liberation: string
  /** Jours avant ce jour ; null sans lui. */
  joursRestants: number | null
}

/** De la prochaine à libérer à la plus lointaine, puis celles sans date, puis celles déjà libérées. */
export function retenuesParLiberation(retenues: readonly Retenue[], aujourdhui: string): RetenueDatee[] {
  const rang = ({ statut, liberation }: RetenueDatee) => `${statut === 'libérée' ? 1 : 0}${liberation || 'sans date'}`
  return retenues
    .map(r => ({ ...r, liberation: dateLiberationPrevue(r.dateFinTravaux), joursRestants: joursAvantLiberation(r.dateFinTravaux, aujourdhui) }))
    .sort((a, b) => rang(a).localeCompare(rang(b)))
}

function totalDuStatut(retenues: readonly Retenue[], statut: StatutRetenue): TotalRetenues {
  const duStatut = retenues.filter(r => r.statut === statut)
  return { nombre: duStatut.length, montant: duStatut.reduce((somme, r) => somme + r.montantRetenu, 0) }
}

export function totauxParStatut(retenues: readonly Retenue[]): TotauxRetenues {
  return {
    active: totalDuStatut(retenues, 'active'),
    mainlevée_demandée: totalDuStatut(retenues, 'mainlevée_demandée'),
    libérée: totalDuStatut(retenues, 'libérée'),
  }
}
