'use client'

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'

/** En deçà, la largeur cachée n'est qu'une bordure ou un arrondi. */
const MARGE = 6

/** Dans une fenêtre, rien ne s'estompe : le fondu effacerait à moitié le dernier choix d'un petit sélecteur. */
const FENETRE = '.dlg'

/** Ce qu'une zone cache à droite : rien, une suite à annoncer, ou une suite sans fondu (arrivée au bout, ou dans une fenêtre). */
type Defilement = 'tout' | 'suite' | 'fin'

/** Suit le défilement horizontal d'une zone, qui prend la classe `ax-scr` (fondu à droite) tant qu'il y a une suite. */
export function useDefilement(zone: RefObject<HTMLElement | null>): Defilement {
  const [etat, setEtat] = useState<Defilement>('tout')
  useEffect(() => {
    const element = zone.current
    if (!element) return
    const regarder = () => {
      const cache = element.scrollWidth - element.clientWidth
      const resteAVoir = element.scrollLeft < cache - MARGE && !element.closest(FENETRE) ? 'suite' : 'fin'
      setEtat(cache > MARGE ? resteAVoir : 'tout')
    }
    element.addEventListener('scroll', regarder, { passive: true })
    // La zone change de largeur (fenêtre, menu), ou son contenu (police chargée, nouvelles lignes).
    const observateur = typeof ResizeObserver === 'function' ? new ResizeObserver(regarder) : null
    for (const e of [element, ...element.children]) observateur?.observe(e)
    return () => {
      element.removeEventListener('scroll', regarder)
      observateur?.disconnect()
    }
  }, [zone])
  return etat
}

interface ZoneQuiDefileProps {
  /** Nom du contenu, lu quand le clavier entre dans la zone pour la faire défiler. */
  libelle: string
  /** `tbl-wrap` autour d'une table qui porte elle-même la classe `tbl`. `pg-sc` : frise d'un planning. `agg-sc` : grille d'un agenda. `kb pp-kb` : colonnes du pipeline. `agt-tw` : tableau d'une réponse d'un agent IA. */
  classe?: 'tbl' | 'tbl-wrap' | 'pg-sc' | 'agg-sc' | 'kb pp-kb' | 'agt-tw'
  /** Reçoit l'élément, pour qui choisit où il s'ouvre. */
  zone?: RefObject<HTMLDivElement | null>
  children: ReactNode
}

/** Conteneur d'un tableau, d'une frise ou de colonnes : s'il manque de place, il défile, avec un fondu à droite tant qu'il reste quelque chose à voir. */
export function ZoneQuiDefile({ libelle, classe = 'tbl', zone: recue, children }: Readonly<ZoneQuiDefileProps>) {
  const propre = useRef<HTMLDivElement>(null)
  const zone = recue ?? propre
  const etat = useDefilement(zone)
  const auClavier = etat === 'tout' ? undefined : { role: 'region', 'aria-label': libelle, tabIndex: 0 }
  return <div className={etat === 'suite' ? `${classe} ax-scr` : classe} ref={zone} {...auClavier}>{children}</div>
}
