'use client'

import type { ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useDicionario } from './contexte'
import { voirTout } from './textes'

interface VoirToutProps {
  /** Reconnaît la liste : la même reste dépliée quand on revient d'une fiche. */
  liste: string
  de: 'situation' | 'materiau'
  nombre: number
  /** Ligne d'une liste, ou pastille d'un groupe. */
  classe: 'dm-r' | 'chip'
}

/** « Ver as 13 situações », puis « Ver menos ». */
export function VoirTout({ liste, de, nombre, classe }: Readonly<VoirToutProps>) {
  const { isPt, estDepliee, basculer } = useDicionario()
  const depliee = estDepliee(liste)
  const mots = voirTout(nombre, de, depliee, isPt)
  const appuyer = (bouton: HTMLElement) => {
    const avant = bouton.getBoundingClientRect().top
    flushSync(() => basculer(liste))
    // La liste se replie au-dessus du bouton : il reste sous le doigt, au lieu de partir hors de l'écran.
    const zone = bouton.closest('.v5-ct')
    if (depliee && zone) zone.scrollTop += bouton.getBoundingClientRect().top - avant
  }
  return (
    <button type="button" className={classe} aria-expanded={depliee} onClick={(e) => appuyer(e.currentTarget)}>
      {classe === 'dm-r' ? <b>{mots}</b> : mots}
    </button>
  )
}

interface ListeACompleterProps<T> extends Pick<VoirToutProps, 'liste' | 'de'> {
  elements: readonly T[]
  /** Lignes montrées d'emblée. */
  premieres: number
  /** Ligne d'un élément. */
  children: (element: T) => ReactNode
}

/** Les premières lignes d'une liste, puis « Voir les 13 situations » pour la montrer en entier. */
export function ListeACompleter<T extends { id: string }>({ liste, de, elements, premieres, children }: Readonly<ListeACompleterProps<T>>) {
  const { estDepliee } = useDicionario()
  return (
    <ul className="dm-l">
      {(estDepliee(liste) ? elements : elements.slice(0, premieres)).map((element) => <li key={element.id}>{children(element)}</li>)}
      {elements.length > premieres && <li><VoirTout liste={liste} de={de} nombre={elements.length} classe="dm-r" /></li>}
    </ul>
  )
}
