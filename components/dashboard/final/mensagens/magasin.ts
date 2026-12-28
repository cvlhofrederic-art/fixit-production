import { useSyncExternalStore } from 'react'

/** Valeurs tenues par la page et non par l'écran : le quitter ne les efface pas, le rouvrir les montre. */
export interface Magasin<T> {
  lire: () => ReadonlyMap<string, T>
  /** `undefined` retire la valeur. */
  poser: (cle: string, valeur: T | undefined) => void
  abonner: (prevenir: () => void) => () => void
}

export function creerMagasin<T>(): Magasin<T> {
  let valeurs: ReadonlyMap<string, T> = new Map()
  const abonnes = new Set<() => void>()
  return {
    lire: () => valeurs,
    poser: (cle, valeur) => {
      const suite = new Map(valeurs)
      if (valeur === undefined) suite.delete(cle)
      else suite.set(cle, valeur)
      valeurs = suite
      abonnes.forEach((prevenir) => prevenir())
    },
    abonner: (prevenir) => {
      abonnes.add(prevenir)
      return () => { abonnes.delete(prevenir) }
    },
  }
}

export const useMagasin = <T>({ abonner, lire }: Magasin<T>): ReadonlyMap<string, T> => useSyncExternalStore(abonner, lire, lire)
