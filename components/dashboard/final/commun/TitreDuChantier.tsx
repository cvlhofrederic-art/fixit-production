import { TriangleAlert } from 'lucide-react'
import type { Chantier } from './chantier'

/** Titre d'un chantier ; en retard, un triangle suit son dernier mot sans jamais passer seul à la ligne. */
export function TitreDuChantier({ titre, enRetard }: Readonly<Pick<Chantier, 'titre' | 'enRetard'>>) {
  if (!enRetard) return <b>{titre}</b>
  const coupe = titre.lastIndexOf(' ') + 1
  return (
    <b className="late">
      {titre.slice(0, coupe)}
      <span className="nw">{titre.slice(coupe)}<TriangleAlert className="i" aria-hidden="true" /></span>
    </b>
  )
}
