import { useLayoutEffect, useRef, type RefObject } from 'react'

/** Ce que montre l'infobulle, en pixels dans le graphique : les deux bords de l'élément, et la largeur du graphique. */
interface Repere {
  gauche: number
  droite: number
  largeur: number
}

interface EntreeInfobulle {
  visible: boolean
  mesurer: () => Repere | null
  /** De combien elle peut dépasser du graphique, de chaque côté. */
  debord: { gauche: number; droite: number }
  /** Distance au haut du graphique. */
  haut: number
}

/**
 * Infobulle (`.ax-tip`) d'un graphique en colonnes : à droite de l'élément montré, à gauche s'il n'y a plus la place. Elle
 * apparaît à sa place, puis glisse d'un élément à l'autre.
 */
export function useInfobulleACote({ visible, mesurer, debord, haut }: EntreeInfobulle): RefObject<HTMLDivElement | null> {
  const infobulle = useRef<HTMLDivElement>(null)
  const etaitVisible = useRef(false)
  // À chaque rendu : la taille du graphique ou les montants écrits dans l'infobulle ont pu changer.
  useLayoutEffect(() => {
    const bulle = infobulle.current
    const apparait = !etaitVisible.current
    etaitVisible.current = visible
    const repere = visible ? mesurer() : null
    if (!bulle || !repere?.largeur) return
    const { gauche, droite, largeur } = repere
    const [aDroite, aGauche] = [droite + 2, gauche - bulle.offsetWidth - 2]
    const tientADroite = aDroite + bulle.offsetWidth <= largeur + debord.droite
    const voulue = tientADroite || aGauche < -debord.gauche ? aDroite : aGauche
    const place = Math.min(largeur + debord.droite - bulle.offsetWidth, Math.max(-debord.gauche, voulue))
    if (apparait) bulle.style.transition = 'opacity .14s'
    bulle.style.transform = `translate(${place.toFixed(1)}px, ${haut}px)`
    if (!apparait) return
    bulle.getBoundingClientRect()
    bulle.style.transition = ''
  })
  return infobulle
}
