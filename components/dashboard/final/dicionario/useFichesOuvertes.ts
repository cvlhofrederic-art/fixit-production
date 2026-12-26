import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Fiche } from '@/hooks/dashboard/useDictionnaireMateriaux'
import { rendreLeFocus } from '../commun/focus'
import { useRetourFerme } from '../commun/useRetourFerme'

/** Ligne qui a ouvert une fiche : le même matériau peut être plusieurs fois dans la page. */
interface Depart { fiche: string; rang: number; hauteur: number }

const lignesDe = (zone: Element, fiche: string) => Array.from(zone.querySelectorAll<HTMLElement>('[data-fiche]')).filter((ligne) => ligne.dataset.fiche === fiche)

/**
 * Double clic sur une ligne : le second clic tombe sur la vue que le premier vient d'ouvrir, où il cocherait un point ou
 * ouvrirait le site d'un magasin. Il est écarté dès que l'élément du premier clic n'est plus dans la page.
 */
function ecarterLeSecondClic(zone: Element): () => void {
  let premier: EventTarget | null = null
  const trier = (e: Event) => {
    if (e instanceof MouseEvent && e.detail > 1 && premier instanceof Node && !premier.isConnected) {
      e.preventDefault()
      e.stopPropagation()
    } else premier = e.target
  }
  zone.addEventListener('click', trier, true)
  return () => zone.removeEventListener('click', trier, true)
}

interface Pile {
  pile: readonly Fiche[]
  ouvrir: (fiche: Fiche) => void
  retour: () => void
  fermer: () => void
}

/**
 * Fiches ouvertes l'une depuis l'autre. « Voltar » et le Retour du téléphone reviennent d'un pas, à la même hauteur et sur
 * la même ligne. `ecran` : un élément de l'écran, pour trouver la zone qui défile.
 */
export function useFichesOuvertes({ pile, ouvrir, retour, fermer }: Pile, ecran: RefObject<HTMLElement | null>) {
  const departs = useRef<Depart[]>([])
  const aRetrouver = useRef<Depart>(undefined)
  /** Points cochés de chaque situation ouverte. */
  const [verifies, setVerifies] = useState<Readonly<Record<string, readonly number[]>>>({})

  useLayoutEffect(() => {
    const depart = aRetrouver.current
    aRetrouver.current = undefined
    const zone = ecran.current?.closest('.v5-ct')
    if (!zone) return
    if (depart) {
      zone.scrollTop = depart.hauteur
      rendreLeFocus(lignesDe(zone, depart.fiche)[depart.rang] ?? null, { preventScroll: true })
    } else if (pile.length > 0) {
      // La ligne qui a ouvert la fiche n'est plus là : le clavier repart du bouton qui y ramène, en haut de l'écran.
      zone.scrollTop = 0
      zone.querySelector<HTMLElement>('[data-retour]')?.focus({ preventScroll: true })
    }
  }, [pile, ecran])

  useEffect(() => {
    const zone = ecran.current?.closest('.v5-ct')
    return zone ? ecarterLeSecondClic(zone) : undefined
  }, [ecran])

  const ouvrirDepuis = useCallback((fiche: Fiche, ligne: HTMLElement) => {
    const zone = ligne.closest('.v5-ct')
    const nom = `${fiche.type}:${fiche.id}`
    if (zone) departs.current.push({ fiche: nom, rang: lignesDe(zone, nom).indexOf(ligne), hauteur: zone.scrollTop })
    ouvrir(fiche)
  }, [ouvrir])

  /** Une situation quittée perd ses coches, sauf si la même est encore ouverte plus bas dans la pile. */
  const oublierLesCoches = () => {
    const quittee = pile[pile.length - 1]
    const encoreOuverte = pile.slice(0, -1).some(({ type, id }) => type === quittee?.type && id === quittee.id)
    if (quittee?.type === 'situation' && !encoreOuverte) setVerifies(({ [quittee.id]: _, ...autres }) => autres)
  }
  const revenir = () => {
    aRetrouver.current = departs.current.pop()
    oublierLesCoches()
    retour()
  }
  const toutFermer = () => {
    departs.current = []
    setVerifies({})
    fermer()
  }
  useRetourFerme(pile.length, revenir)

  return {
    ouvrir: ouvrirDepuis, revenir, toutFermer,
    verifiesDe: (situation: string): readonly number[] => verifies[situation] ?? [],
    verifier: (situation: string, rangs: readonly number[]) => setVerifies((avant) => ({ ...avant, [situation]: rangs })),
  }
}
