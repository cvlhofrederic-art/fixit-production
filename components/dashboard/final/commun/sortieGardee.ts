import { useEffect, useRef } from 'react'

/** Reçoit la suite demandée ; rend vrai si l'écran la retient, une question posée. */
type Garde = (suite: () => void) => boolean

/** L'écran affiché qui tient à prévenir avant d'être quitté : un seul à la fois. */
const garde: { actuelle: Garde | null } = { actuelle: null }

/** Changer d'écran, ou ouvrir un autre document : tout de suite, ou après la réponse de l'écran affiché. */
export function quitterLEcran(suite: () => void): void {
  if (!garde.actuelle?.(suite)) suite()
}

/** La personne a répondu : la suite passe sans être retenue une seconde fois. */
export function laisserSortir(suite: () => void): void {
  const { actuelle } = garde
  garde.actuelle = null
  suite()
  // Un autre document s'ouvre dans le même écran, qui reste affiché : il prévient aussi pour celui-là.
  garde.actuelle ??= actuelle
}

/** Menu, action rapide, notification ou Fixy : l'écran répond d'abord, comme pour son bouton Retour. */
export function useSortieGardee(retenir: Garde): void {
  const derniere = useRef(retenir)
  useEffect(() => { derniere.current = retenir })
  useEffect(() => {
    const ici: Garde = (suite) => derniere.current(suite)
    garde.actuelle = ici
    return () => { if (garde.actuelle === ici) garde.actuelle = null }
  }, [])
}
