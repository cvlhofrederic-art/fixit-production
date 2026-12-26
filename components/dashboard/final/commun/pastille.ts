/**
 * Pastille qui glisse d'une option à l'autre (design final) : onglets, filtres, et repère jaune du menu latéral. À part
 * de mouvement.ts, car le menu l'emploie sur tous les écrans, y compris ceux qui ne sont pas encore refaits.
 */

export const SORTIE = 'cubic-bezier(.16,1,.3,1)'

export function mouvementReduit(): boolean {
  if (typeof window === 'undefined' || typeof Element.prototype.animate !== 'function') return true
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export interface Place { left: number; top: number; width: number; height: number }

/** Place d'un élément dans un conteneur qui peut défiler, comptée sans l'échelle d'une animation en cours. */
export function placeDans(conteneur: HTMLElement, element: Element): Place {
  const cadre = conteneur.getBoundingClientRect()
  const echelle = cadre.width / conteneur.offsetWidth || 1
  const r = element.getBoundingClientRect()
  return {
    left: (r.left - cadre.left) / echelle + conteneur.scrollLeft, top: (r.top - cadre.top) / echelle + conteneur.scrollTop,
    width: r.width / echelle, height: r.height / echelle,
  }
}

export const enPixels = ({ left, top, width, height }: Place) =>
  ({ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` })

/** Pose une pastille aux couleurs de l'option choisie, la fait glisser jusqu'à elle, puis rend ses couleurs à l'option. */
export function glisserVers(conteneur: HTMLElement, choisie: HTMLElement, etapes: Keyframe[], duree: number): void {
  conteneur.querySelectorAll(':scope>.ax-th').forEach((e) => e.remove())
  conteneur.querySelectorAll('.ax-lim').forEach((e) => e.classList.remove('ax-lim'))

  // L'option vient d'être choisie : sans couper son fondu, on lirait encore ses couleurs d'avant.
  choisie.style.transition = 'none'
  const style = getComputedStyle(choisie)
  const pastille = document.createElement('i')
  pastille.className = 'ax-th'
  Object.assign(pastille.style, enPixels(placeDans(conteneur, choisie)), {
    background: style.backgroundColor, boxShadow: style.boxShadow, borderRadius: style.borderTopLeftRadius,
    border: `${style.borderTopWidth} solid ${style.borderTopColor}`,
  })
  choisie.style.transition = ''
  conteneur.classList.add('ax-tg')
  choisie.classList.add('ax-lim')
  conteneur.prepend(pastille)

  // L'option reprend sa couleur sans fondu, puis la pastille s'efface : aucun clignotement entre les deux.
  const poser = () => {
    choisie.style.transition = 'none'
    choisie.classList.remove('ax-lim')
    choisie.getBoundingClientRect()
    pastille.remove()
    requestAnimationFrame(() => { choisie.style.transition = '' })
    if (!conteneur.querySelector(':scope>.ax-th')) conteneur.classList.remove('ax-tg')
  }
  pastille.animate(etapes, { duration: duree, easing: SORTIE }).finished.then(poser, poser)
}

/** Onglets et filtres : la pastille de l'option active glisse de l'ancienne option à la nouvelle. */
export function glisserPastille(groupe: HTMLElement, ancienne: Element | undefined, nouvelle: HTMLElement | undefined): void {
  if (!ancienne || !nouvelle || ancienne === nouvelle || mouvementReduit() || !groupe.getBoundingClientRect().width) return
  const etapes = [ancienne, nouvelle].map((option) => enPixels(placeDans(groupe, option)))
  glisserVers(groupe, nouvelle, etapes, 380)
}
