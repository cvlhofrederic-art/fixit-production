'use client'

import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'

interface EtatVideProps {
  /** Icône de l'écran, quand rien n'y a encore été créé. */
  icone?: LucideIcon
  /** Sans titre, « Aucun résultat. » : la recherche ou le filtre ne laisse rien. */
  titre?: string
  /** Ce qui viendra remplir la liste. */
  phrase?: string
  /** L'état vide est une carte à lui seul, au lieu de remplir celle d'une liste. */
  carte?: boolean
  /** Bouton qui crée le premier élément. */
  children?: ReactNode
}

/** Prend la place d'une liste vide : dit pourquoi elle l'est, et quoi faire. */
export function EtatVide({ icone: Icone, titre, phrase, carte = false, children }: Readonly<EtatVideProps>) {
  const isPt = useLocale() === 'pt'
  return (
    // Pendant une recherche, un lecteur d'écran annonce qu'il ne reste rien.
    <div className={carte ? 'card am-vazio' : 'empty'} role={titre ? undefined : 'status'}>
      {Icone && <span className="big-ic"><Icone className="i" aria-hidden="true" /></span>}
      <b>{titre ?? (isPt ? 'Nenhum resultado.' : 'Aucun résultat.')}</b>
      {phrase && <p className="cap">{phrase}</p>}
      {children}
    </div>
  )
}
