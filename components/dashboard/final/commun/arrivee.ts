'use client'

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

/** Attributs de la zone qui défile : elle peut prendre le focus, sans contour. */
export const ZONE_FOCALISABLE = { tabIndex: -1, style: { outline: 'none' } } as const

interface Arrivee {
  /** Fois où l'écran déjà affiché a été rouvert. */
  reouvertures: number
  /** Écran choisi dans la recherche rapide : celui qui est déjà affiché revient en haut, et le menu montre son entrée. */
  rouvrir: (choisi: string) => void
}

/**
 * Changement d'écran, comme dans la maquette : la zone qui défile revient en haut et prend le focus, pour que le clavier
 * et le lecteur d'écran continuent dans le nouvel écran. Un champ de cet écran ou une fenêtre qui l'a déjà pris le garde.
 */
export function useArriveeSurEcran(zone: RefObject<HTMLElement | null>, ecran: string, actif: boolean): Arrivee {
  const precedent = useRef(ecran)
  useEffect(() => {
    if (precedent.current === ecran) return
    precedent.current = ecran
    const element = zone.current
    if (!actif || !element) return
    element.scrollTop = 0
    const courant = document.activeElement
    if (element.contains(courant) || courant?.closest('[role="dialog"], [role="alertdialog"]')) return
    element.focus({ preventScroll: true })
  }, [zone, ecran, actif])

  const [reouvertures, setReouvertures] = useState(0)
  const rouvrir = useCallback((choisi: string) => {
    if (!actif || choisi !== ecran) return
    if (zone.current) zone.current.scrollTop = 0
    setReouvertures((n) => n + 1)
  }, [zone, ecran, actif])
  return { reouvertures, rouvrir }
}
