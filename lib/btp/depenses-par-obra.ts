/** Dépenses d'une société BTP rattachées à ses chantiers, sur une période. Logique pure, commune aux deux écrans Comptabilité. */

import { repartitionDepenses, type DepenseObra, type RepartitionDepenses } from '@/lib/btp/rentabilite-obra'

/** Période affichée par l'écran Contabilidade : une année, et un mois (0-11) ou un trimestre (0-3) s'il en a choisi un. */
export interface PeriodeCompta { annee: number; mois?: number; trimestre?: number }

/** Jour « AAAA-MM-JJ » de la période (lu tel quel, sans fuseau horaire). */
export function dansLaPeriode(jour: string | null | undefined, p: PeriodeCompta): boolean {
  if (!jour || !/^\d{4}-\d{2}-\d{2}/.test(jour)) return false
  if (Number(jour.slice(0, 4)) !== p.annee) return false
  const mois = Number(jour.slice(5, 7)) - 1
  if (p.mois !== undefined) return mois === p.mois
  if (p.trimestre !== undefined) return Math.floor(mois / 3) === p.trimestre
  return true
}

/** Une ligne du tableau : une obra et la répartition de ses dépenses de la période. */
export interface LigneObra { cle: string; titre: string; postes: RepartitionDepenses }

/** Dépenses de la période rattachées à une obra, regroupées par obra, la plus dépensière d'abord. */
export function lignesParObra(depenses: readonly DepenseObra[], titres: ReadonlyMap<string, string>, periode: PeriodeCompta): LigneObra[] {
  const parObra = new Map<string, DepenseObra[]>()
  for (const d of depenses) {
    const cle = d.chantier_id || d.chantierId
    if (!cle || !dansLaPeriode(d.date, periode)) continue
    const liste = parObra.get(cle)
    if (liste) liste.push(d)
    else parObra.set(cle, [d])
  }
  return [...parObra.entries()]
    .map(([cle, liste]) => ({ cle, titre: titres.get(cle) ?? '—', postes: repartitionDepenses(liste) }))
    .filter(l => l.postes.total !== 0)
    .sort((a, b) => b.postes.total - a.postes.total)
}
