import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/** Carte de la colonne de droite, son nom sur l'onglet jaune. */
export function Carte({ icone: Icone, titre, children }: Readonly<{ icone: LucideIcon; titre: string; children: ReactNode }>) {
  return (
    <article className="card oc-sec oc-l">
      <h2 className="oc-h"><Icone className="i" aria-hidden="true" />{titre}</h2>
      {children}
    </article>
  )
}
