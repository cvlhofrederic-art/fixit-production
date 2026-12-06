import type { KeyboardEvent } from 'react'

/** Commandes atteintes par Tab (les lignes d'une liste au tabIndex -1 se parcourent aux flèches). */
const ATTEIGNABLES = [
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([tabindex="-1"])',
  'a[href]:not([tabindex="-1"])',
].join(', ')

/**
 * Tab et Maj+Tab restent dans une fenêtre modale (aria-modal) : après sa dernière commande on revient à la première,
 * et inversement. À poser sur le onKeyDown de la fenêtre.
 */
export function garderLeFocusDans(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'Tab') return
  const commandes = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(ATTEIGNABLES))
  if (commandes.length === 0) {
    e.preventDefault()
    return
  }
  const premiere = commandes[0]
  const derniere = commandes[commandes.length - 1]
  const actif = document.activeElement
  if (e.shiftKey && actif === premiere) {
    e.preventDefault()
    derniere.focus()
  } else if (!e.shiftKey && actif === derniere) {
    e.preventDefault()
    premiere.focus()
  }
}
