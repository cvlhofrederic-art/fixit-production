import type { KeyboardEvent } from 'react'

/**
 * Commandes atteintes par Tab. Les éléments au tabIndex -1 n'en sont pas : lignes d'une liste parcourue aux flèches,
 * fenêtre elle-même (focalisable pour garder la main au clavier après un clic dans une zone sans commande).
 */
const ATTEIGNABLES = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]',
].map(selecteur => `${selecteur}:not([tabindex="-1"])`).join(', ')

/**
 * Commande affichée : ni rubrique repliée, ni pied du menu caché sur petit écran (display: none, visibility: hidden).
 * Navigateur sans checkVisibility : toutes comptent.
 */
export const estAffichee = (element: HTMLElement): boolean =>
  typeof element.checkVisibility !== 'function' || element.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true })

/**
 * Tab et Maj+Tab restent dans une fenêtre modale (aria-modal) : après sa dernière commande on revient à la première,
 * et inversement. Focus sur la fenêtre elle-même, ou sur un élément qui n'est pas une commande : Tab repart de la
 * première, Maj+Tab de la dernière. À poser sur le onKeyDown de la fenêtre.
 */
export function garderLeFocusDans(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'Tab') return
  const commandes = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(ATTEIGNABLES)).filter(estAffichee)
  const premiere = commandes[0]
  const derniere = commandes.at(-1)
  if (!premiere || !derniere) {
    e.preventDefault()
    return
  }
  const actif = document.activeElement
  const surUneCommande = actif instanceof HTMLElement && commandes.includes(actif)
  if (!surUneCommande) {
    e.preventDefault()
    if (e.shiftKey) derniere.focus()
    else premiere.focus()
  } else if (e.shiftKey && actif === premiere) {
    e.preventDefault()
    derniere.focus()
  } else if (!e.shiftKey && actif === derniere) {
    e.preventDefault()
    premiere.focus()
  }
}
