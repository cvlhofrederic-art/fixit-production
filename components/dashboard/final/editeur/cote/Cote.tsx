'use client'

import { useCadre } from '../cadre'

/** Colonne de droite de l'éditeur : résumé, conformité, rentabilité et aperçu. */
export function Cote() {
  const { ed } = useCadre()
  return <p className="cap">{ed.totaux.totalLabel}</p>
}
