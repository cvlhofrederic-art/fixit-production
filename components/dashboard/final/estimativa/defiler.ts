import { adoucir, derouler } from '../commun/mouvement'
import { mouvementReduit } from '../commun/pastille'

/** Vide laissé au-dessus de la fiche d'un ouvrage. */
const MARGE = 12

/** Amène un bloc en haut de l'écran. Seule la zone de l'écran défile : `scrollIntoView` ferait aussi glisser la page derrière. */
export function defilerVers(bloc: Element | null, marge = MARGE): void {
  const zone = bloc?.closest('.v5-ct')
  if (!bloc || !zone) return
  const depart = zone.scrollTop
  const distance = bloc.getBoundingClientRect().top - zone.getBoundingClientRect().top - marge
  if (mouvementReduit()) zone.scrollTop = depart + distance
  else derouler(420, (part) => { zone.scrollTop = depart + distance * adoucir(part) }, () => bloc.isConnected)
}
