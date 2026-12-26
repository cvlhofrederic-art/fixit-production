'use client'

import { useRef, type ComponentProps, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { classes } from '../commun/classes'

/** Entrée ou Espace, comme sur un bouton ; une touche restée enfoncée ne compte qu'une fois. */
export const surActivation = (geste: (e: KeyboardEvent<HTMLElement>) => void) => (e: KeyboardEvent<HTMLElement>) => {
  if (e.key !== 'Enter' && e.key !== ' ') return
  e.preventDefault()
  e.stopPropagation()
  if (!e.repeat) geste(e)
}

interface BoutonABulleProps extends Omit<ComponentProps<'span'>, 'onClick' | 'onKeyDown'> {
  balise: 'span' | 'small'
  ouverte: boolean
  /** Reçoit l'élément cliqué : la bulle s'y accroche. */
  ouvrir: (ancre: HTMLElement) => void
}

/** Petit texte qui ouvre une bulle, avec les balises de la maquette. Dans une case du calendrier, son clic ne crée rien. */
export function BoutonABulle({ balise: Balise, ouverte, ouvrir, className, children, ...attributs }: Readonly<BoutonABulleProps>) {
  return (
    <Balise
      {...attributs} className={classes(className, 'ax-abre', ouverte && 'ax-bo')} role="button" tabIndex={0} aria-haspopup="dialog" aria-expanded={ouverte}
      onClick={(e: MouseEvent<HTMLElement>) => { e.stopPropagation(); ouvrir(e.currentTarget) }} onKeyDown={surActivation((e) => ouvrir(e.currentTarget))}
    >
      {children}
    </Balise>
  )
}

interface LigneABulleProps {
  ouverte: boolean
  /** `pointe` : endroit du clic, en pixels depuis le bord gauche de la ligne. */
  ouvrir: (ancre: HTMLElement, pointe?: number) => void
  /** Attributs du titre de la ligne, à poser sur sa balise : la ligne entière répond à la souris, son titre au clavier. */
  children: (titre: Pick<ComponentProps<'b'>, 'ref' | 'role' | 'tabIndex' | 'aria-haspopup' | 'aria-expanded' | 'onKeyDown'>) => ReactNode
}

/** Ligne d'une liste dont un clic ouvre la bulle. */
export function LigneABulle({ ouverte, ouvrir, children }: Readonly<LigneABulleProps>) {
  const titre = useRef<HTMLElement>(null)
  // En plus du titre, qui répond aux touches : la ligne n'est pas elle-même un bouton.
  const cliquer = (e: MouseEvent<HTMLLIElement>) => {
    if (e.target instanceof Element && e.target.closest('a,button')) return
    ouvrir(e.currentTarget, e.clientX > 0 ? e.clientX - e.currentTarget.getBoundingClientRect().left : undefined)
  }
  // La bulle fermée rend le focus à la ligne : il va à son titre, qui répond aux touches.
  const passerAuTitre = (e: FocusEvent<HTMLLIElement>) => { if (e.target === e.currentTarget) titre.current?.focus({ preventScroll: true }) }
  return (
    <li className={classes('ax-abre', ouverte && 'ax-bo')} tabIndex={-1} onClickCapture={cliquer} onFocus={passerAuTitre}>
      {children({
        ref: titre, role: 'button', tabIndex: 0, 'aria-haspopup': 'dialog', 'aria-expanded': ouverte,
        onKeyDown: surActivation((e) => { const ligne = e.currentTarget.closest('li'); if (ligne) ouvrir(ligne) }),
      })}
    </li>
  )
}
