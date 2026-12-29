import { useLayoutEffect, useRef, type RefObject } from 'react'
import { glisserVers, mouvementReduit, placeDans } from './commun/pastille'

/** Au-delà, le repère part de plus près : il traverserait tout le menu. */
const DISTANCE_MAX = 420

/** Le repère jaune glisse de l'entrée quittée à l'entrée ouverte, dont le texte passe de la couleur du menu à l'encre. */
function glisserLeRepere(menu: HTMLElement, quittee: HTMLElement, ouverte: HTMLElement): void {
  if (mouvementReduit() || menu.getBoundingClientRect().right <= 4) return // tiroir fermé : hors de l'écran
  const depart = placeDans(menu, quittee)
  const arrivee = placeDans(menu, ouverte)
  // Rubrique qui vient de se replier, ou menu que l'on réduit : pas de départ sûr.
  if (!depart.width || Math.abs(depart.width - arrivee.width) > 4) return
  const distance = Math.max(-DISTANCE_MAX, Math.min(DISTANCE_MAX, depart.top - arrivee.top))
  glisserVers(menu, ouverte, [{ transform: `translateY(${distance}px)` }, { transform: 'none' }], 420)
  const encre = menu.closest('.dn-blanc') ? '#33332F' : '#D9D9D4'
  ouverte.animate([{ color: encre }, { color: encre, offset: 0.3 }, { color: '#0D0D0D' }], { duration: 300 })
}

/**
 * Menu latéral du design final : à chaque changement d'écran, le repère jaune glisse vers la nouvelle entrée. L'entrée
 * ouverte est relue à chaque rendu : changée de rubrique par le compte, c'est un nouvel élément de la page.
 */
export function useRepereQuiGlisse(menu: RefObject<HTMLElement | null>, actif: boolean): void {
  const precedente = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const ouverte = menu.current?.querySelector<HTMLElement>('.dn-item.on') ?? null
    const quittee = precedente.current
    precedente.current = ouverte
    if (actif && menu.current && quittee && ouverte && quittee !== ouverte) glisserLeRepere(menu.current, quittee, ouverte)
  })
}
