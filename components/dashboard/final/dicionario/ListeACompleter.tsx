'use client'

import type { ReactNode } from 'react'
import { useDicionario } from './contexte'
import { voirTout } from './textes'

interface ListeACompleterProps<T> {
  /** Reconnaît la liste : la même reste dépliée quand on revient d'une fiche. */
  nom: string
  de: 'situation' | 'materiau'
  elements: readonly T[]
  /** Lignes montrées d'emblée. */
  premieres: number
  ligne: (element: T) => ReactNode
}

/** Les premières lignes d'une liste, puis « Voir les 13 situations » pour la montrer en entier. */
export function ListeACompleter<T extends { id: string }>({ nom, de, elements, premieres, ligne }: Readonly<ListeACompleterProps<T>>) {
  const { isPt, estDepliee, basculer } = useDicionario()
  const depliee = estDepliee(nom)
  return (
    <ul className="dm-l">
      {(depliee ? elements : elements.slice(0, premieres)).map((element) => <li key={element.id}>{ligne(element)}</li>)}
      {elements.length > premieres && (
        <li><button type="button" className="dm-r" aria-expanded={depliee} onClick={() => basculer(nom)}><b>{voirTout(elements.length, de, depliee, isPt)}</b></button></li>
      )}
    </ul>
  )
}
