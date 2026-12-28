import type { KeyboardEvent, MouseEvent } from 'react'
import type { LucideIcon } from 'lucide-react'
import { classes } from './classes'

/**
 * Un geste par clic : le second clic d'un double clic ouvrirait un deuxième message, ou presserait le bouton venu prendre
 * la place de celui que le premier a fait partir. Entrée restée enfoncée ne presse qu'une fois.
 */
export const uneFois = (agir: () => void) => ({
  onClick: (e: MouseEvent) => { if (e.detail <= 1) agir() },
  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' && e.repeat) e.preventDefault() },
})

interface BoutonEcritProps {
  icone: LucideIcon
  libelle: string
  objet: string
  /** Explication montrée au survol, si elle dit plus que le libellé. */
  titre?: string
  /** Vert pour un bon geste, rouge pour un mauvais. */
  ton?: 'ok' | 'bad'
  disabled?: boolean
  onClick: (e: MouseEvent) => void
  onKeyDown: (e: KeyboardEvent) => void
}

/** Bouton d'une ligne avec son nom ; la feuille n'en garde que l'icône quand la place manque. */
export function BoutonEcrit({ icone: Icone, libelle, objet, titre = libelle, ton, disabled, ...geste }: Readonly<BoutonEcritProps>) {
  return (
    <button
      type="button" className={classes('oc-tb2', ton, 'so-ic')} title={titre} disabled={disabled} {...geste}
      aria-label={titre.startsWith(libelle) ? `${titre} ${objet}` : `${libelle} ${objet} : ${titre}`}
    >
      <Icone className="i" aria-hidden="true" />{libelle}
    </button>
  )
}
