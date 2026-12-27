import { useEffect, useReducer } from 'react'

const PAUSE = 30_000

/** L'heure qu'il est ; « 12 min » avance même quand rien de neuf n'arrive du serveur. */
export function useMaintenant(): Date {
  const [, redessiner] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const minuterie = setInterval(redessiner, PAUSE)
    return () => clearInterval(minuterie)
  }, [])
  return new Date()
}
