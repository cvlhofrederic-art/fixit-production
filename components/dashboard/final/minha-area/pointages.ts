import type { MesPointagesLus } from '@/hooks/dashboard/useMinhaArea'
import { ajouterJours } from '@/lib/btp/agenda-regles'
import type { PointageEcran } from '@/lib/btp/pointage-regles'

/** Aujourd'hui et les 14 jours d'avant, comme dans la maquette. */
const JOURS_AVANT = 14
/** La route du pointage n'en rend jamais plus, les plus récents d'abord. */
const LIMITE_DU_SERVEUR = 100

/** Un pointage encore ouvert ne compte pas : la même règle que « Par mois » (heuresParMois). */
const heuresDe = ({ heureDepart, heuresTravaillees }: PointageEcran): number => (heureDepart ? Math.max(0, heuresTravaillees) : 0)
const sommeDes = (lignes: readonly PointageEcran[]): number => lignes.reduce((total, ligne) => total + heuresDe(ligne), 0)

export interface PointagesRecents {
  /** Du plus récent au plus ancien. */
  lignes: readonly PointageEcran[]
  heures: number
  /** Le serveur a coupé la liste avant le premier jour : le total serait faux. */
  coupes: boolean
}

/** `null` tant que rien n'est lu. */
export function pointagesRecents({ pointages }: MesPointagesLus, aujourdhui: string): PointagesRecents | null {
  if (!pointages) return null
  const premier = ajouterJours(aujourdhui, -JOURS_AVANT)
  const lignes = pointages.filter(({ date }) => date >= premier && date <= aujourdhui)
  return {
    lignes, heures: sommeDes(lignes),
    coupes: pointages.length >= LIMITE_DU_SERVEUR && lignes.length === pointages.length,
  }
}

/** Chaque jour jusqu'à aujourd'hui, même sans pointage. */
export function heuresParJour({ lignes }: PointagesRecents, aujourdhui: string): { jour: string; heures: number }[] {
  return Array.from({ length: JOURS_AVANT + 1 }, (_, rang) => {
    const jour = ajouterJours(aujourdhui, rang - JOURS_AVANT)
    return { jour, heures: sommeDes(lignes.filter(({ date }) => date === jour)) }
  })
}
