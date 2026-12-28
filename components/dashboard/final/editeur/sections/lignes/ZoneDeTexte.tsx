'use client'

import { useEffect, useLayoutEffect, useRef, type ComponentProps } from 'react'

/** Une zone de texte grandit jusqu'ici, puis défile. */
const HAUTEUR_MAXIMALE = 460
/** Pause de frappe avant de rendre la place d'un texte raccourci. */
const PAUSE = 250

const depasse = (zone: HTMLTextAreaElement): boolean => zone.scrollHeight > zone.clientHeight + 2
const hauteurVoulue = (zone: HTMLTextAreaElement): string => (
  `${Math.min(HAUTEUR_MAXIMALE, zone.scrollHeight + zone.offsetHeight - zone.clientHeight)}px`
)

/**
 * Zones à mesurer au prochain passage, toutes ensemble. Sur téléphone, écrire une hauteur fait recalculer le style de toute la
 * page : une mesure par zone, l'une après l'autre, bloquait plusieurs secondes un devis de soixante lignes.
 */
const enAttente = new Set<HTMLTextAreaElement>()

function mesurer(): void {
  const zones = [...enAttente].filter((zone) => zone.isConnected)
  enAttente.clear()
  for (const zone of zones) if (zone.style.height) zone.style.height = ''
  const hauteurs = zones.map((zone) => (depasse(zone) ? hauteurVoulue(zone) : ''))
  zones.forEach((zone, i) => { if (hauteurs[i]) zone.style.height = hauteurs[i] })
}

/** Donne à la zone la hauteur de son texte, avant l'image suivante : aucune ligne n'est coupée. */
function ajuster(zone: HTMLTextAreaElement): void {
  if (enAttente.size === 0) queueMicrotask(mesurer)
  enAttente.add(zone)
}

/**
 * Zone de texte sans tuile, qui grandit avec ce qui y est écrit. `Champ` fait de même, avec son étiquette et sa tuile.
 *
 * Le texte s'écrit ici, pas par l'attribut `value` de React : React recopierait chaque lettre dans le contenu de la balise, et
 * la page recalculerait tout son style à chaque lettre.
 */
export function ZoneDeTexte({ value, ...attributs }: Readonly<ComponentProps<'textarea'>>) {
  const zone = useRef<HTMLTextAreaElement>(null)
  const texte = String(value ?? '')

  useLayoutEffect(() => {
    if (zone.current && zone.current.value !== texte) zone.current.value = texte
  }, [texte])

  // Autre largeur (téléphone tourné, section dépliée), autre nombre de lignes. La hauteur, posée ici, ne compte pas.
  useLayoutEffect(() => {
    const element = zone.current
    if (!element) return
    ajuster(element)
    if (typeof ResizeObserver !== 'function') return
    let largeur = element.offsetWidth
    const observateur = new ResizeObserver(() => {
      if (element.offsetWidth === largeur) return
      largeur = element.offsetWidth
      ajuster(element)
    })
    observateur.observe(element)
    return () => observateur.disconnect()
  }, [])

  // Pendant la frappe, la hauteur ne change que si le texte déborde ; elle diminue à la pause.
  useEffect(() => {
    const element = zone.current
    if (!element) return
    if (depasse(element)) ajuster(element)
    else if (element.style.height) {
      const attente = setTimeout(() => ajuster(element), PAUSE)
      return () => clearTimeout(attente)
    }
  }, [texte])

  // Une rangée par ligne écrite : la zone a déjà sa hauteur avant toute mesure.
  return <textarea rows={texte.split('\n').length} {...attributs} ref={zone} />
}
