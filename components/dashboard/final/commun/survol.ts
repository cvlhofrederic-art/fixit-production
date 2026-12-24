import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'

/** Après un toucher, l'infobulle reste le temps d'être lue. */
const LECTURE_AU_DOIGT = 2400

interface Survol {
  /** Dernier élément montré : l'infobulle garde son texte pendant qu'elle s'efface. */
  rang: number
  visible: boolean
}
const RIEN: Survol = { rang: -1, visible: false }

/**
 * L'élément d'un graphique montré à la souris, au doigt ou au clavier, avec son infobulle. Le doigt levé, elle s'efface
 * d'elle-même ; un graphique que le toucher a choisi (il a le focus) la garde jusqu'à ce qu'on touche ailleurs.
 */
export function useSurvol(nombre: number, trouver: (e: PointerEvent<HTMLElement>) => number) {
  const [survol, setSurvol] = useState(RIEN)
  // Un élément de plus ou de moins (des mois plus anciens arrivent) : le même rang en désigne un autre.
  const [nombreConnu, setNombreConnu] = useState(nombre)
  if (nombreConnu !== nombre) {
    setNombreConnu(nombre)
    setSurvol(RIEN)
  }
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(minuteur.current), [])

  const cacher = useCallback(() => setSurvol((s) => (s.visible ? { ...s, visible: false } : s)), [])
  const montrer = (rang: number) => {
    clearTimeout(minuteur.current)
    setSurvol((s) => (s.visible && s.rang === rang ? s : { rang, visible: rang >= 0 }))
  }
  const suivre = (e: PointerEvent<HTMLElement>) => montrer(trouver(e))
  const quitter = (e: PointerEvent<HTMLElement>) => {
    clearTimeout(minuteur.current)
    const graphique = e.currentTarget
    if (e.pointerType === 'touch') minuteur.current = setTimeout(() => { if (document.activeElement !== graphique) cacher() }, LECTURE_AU_DOIGT)
    else cacher()
  }
  return { ...survol, montrer, cacher, gestes: { onPointerMove: suivre, onPointerDown: suivre, onPointerLeave: quitter } }
}
