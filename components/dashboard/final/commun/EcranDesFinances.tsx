'use client'

import type { ReactNode } from 'react'
import { BandeDuMois } from './BandeDuMois'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from './EcranFinal'
import { useFinances, type EntreeFinances, type Finances } from './useFinances'

/** Ce que la page donne à Recettes et à Statistiques. */
export type EntreeEcranDesFinances = EntreeEcran & EntreeFinances

type EcranDesFinancesProps = EntreeEcranDesFinances & {
  /** Module dont ce compte a, ou non, le droit de modification. */
  module: string
  titre: string
  sousTitre: string
  children: (finances: Finances) => ReactNode
}

/** Cadre de Recettes et de Statistiques : mêmes lectures, et la même bande du mois en tête. */
export function EcranDesFinances({ module, titre, sousTitre, rubrique, aller, children, ...entree }: Readonly<EcranDesFinancesProps>) {
  const finances = useFinances(entree)
  return (
    <EcranFinal pret={finances.pret}>
      <EnTeteEcran titre={titre} sousTitre={sousTitre} rubrique={rubrique} aller={aller} lectureSeule={!entree.droits.modifie(module)} />
      {finances.pret ? <><BandeDuMois mois={finances.aujourdhui} {...finances.duMois} />{children(finances)}</> : <EnLecture />}
    </EcranFinal>
  )
}
