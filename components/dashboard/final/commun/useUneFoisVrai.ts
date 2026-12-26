import { useState } from 'react'

/** Vrai dès la première fois : une relecture n'efface pas l'écran déjà montré. */
export function useUneFoisVrai(valeur: boolean): boolean {
  const [vrai, setVrai] = useState(valeur)
  if (valeur && !vrai) setVrai(true)
  return vrai || valeur
}
