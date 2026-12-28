/** Un bloc vient d'arriver sous le bas de l'écran : il y monte, sans que son propre haut en sorte. */
export function montrerLArrivee(bloc: Element): void {
  const zone = bloc.closest('.v5-ct')
  if (!zone) return
  const [place, cadre] = [bloc.getBoundingClientRect(), zone.getBoundingClientRect()]
  if (place.bottom > cadre.bottom) zone.scrollTop += Math.min(place.bottom - cadre.bottom, place.top - cadre.top)
}

/**
 * L'écran défile jusqu'au détail quand il ne se voit pas : sous la liste (tablette, téléphone), ou à côté d'elle mais plus haut,
 * quand la liste est longue. Sinon l'appui semblerait sans effet.
 */
export function montrerLeDetail(liste: HTMLElement | null): void {
  const detail = liste?.nextElementSibling
  const zone = liste?.closest('.v5-ct')
  if (!detail || !zone) return
  const haut = detail.getBoundingClientRect().top
  const debut = zone.getBoundingClientRect().top
  const dessous = haut >= liste.getBoundingClientRect().bottom
  // Le détail prend toute la hauteur de la liste : c'est son contenu qui dit s'il en reste à l'écran.
  const plusHaut = (detail.lastElementChild ?? detail).getBoundingClientRect().bottom <= debut
  // Seule la zone de l'écran défile : scrollIntoView ferait aussi glisser la page derrière elle.
  if (dessous || plusHaut) zone.scrollTop += haut - debut
}
