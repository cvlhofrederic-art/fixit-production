import type { HTMLAttributes, KeyboardEvent, MouseEvent } from 'react'

/** Gestes d'un tableau dont chaque ligne déplie son détail : un clic sur la ligne, ou Entrée sur le nom. */
export function gestesDeDepliage<Id extends string>(ouvert: Id | undefined, basculer: (id: Id) => void) {
  return {
    auClic: (id: Id) => (e: MouseEvent) => {
      if (e.target instanceof Element && !e.target.closest('a,button')) basculer(id)
    },
    // Un lecteur d'écran, lui, clique sur le nom : la ligne reçoit ce clic.
    titre: (id: Id): HTMLAttributes<HTMLElement> => ({
      role: 'button', tabIndex: 0, 'aria-expanded': id === ouvert,
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        if (!e.repeat) basculer(id)
      },
    }),
  }
}
