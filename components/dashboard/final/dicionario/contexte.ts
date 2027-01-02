import { createContext, useContext } from 'react'
import type { Fiche } from '@/hooks/dashboard/useDictionnaireMateriaux'
import type { Dictionnaire, Materiau } from '@/lib/dictionnaire-materiaux'
import type { LibellesDictionnaire } from '@/lib/dictionnaire-materiaux/libelles'

/** Ce dont toutes les parties de l'écran ont besoin. */
export interface Contexte {
  isPt: boolean
  libelles: LibellesDictionnaire
  dico: Dictionnaire
  materiauxParId: ReadonlyMap<string, Materiau>
  /** `ligne` : ce qui l'ouvre, à retrouver en revenant. */
  ouvrir: (fiche: Fiche, ligne: HTMLElement) => void
  /** Listes montrées en entier : elles le restent quand on revient d'une fiche. */
  estDepliee: (liste: string) => boolean
  basculer: (liste: string) => void
}

export const ContexteDicionario = createContext<Contexte | null>(null)

export function useDicionario(): Contexte {
  const contexte = useContext(ContexteDicionario)
  if (!contexte) throw new Error('useDicionario sans ContexteDicionario')
  return contexte
}
