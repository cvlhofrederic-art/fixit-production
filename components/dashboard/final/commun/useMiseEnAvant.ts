import { useState } from 'react'

/** Dans une carte, la ligne ou la part montrée du doigt ; les autres s'effacent (`hov` sur la carte, `ax-h` sur l'élément). */
export function useMiseEnAvant() {
  const [cible, setCible] = useState<string | null>(null)
  return {
    cible,
    gestes: (cle: string) => ({ onPointerEnter: () => setCible(cle), onPointerLeave: () => setCible(null) }),
  }
}
