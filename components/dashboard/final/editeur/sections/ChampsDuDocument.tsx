'use client'

import { useState, type ComponentProps, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../../commun/Champ'
import type { TeinteTuile } from '../../commun/Etiquettes'
import { inviteDuChamp, useCadre } from '../cadre'

interface Commun {
  libelle: ReactNode
  icone: LucideIcon
  couleur: TeinteTuile
  aide?: ReactNode
  /** Étoile rouge. Rien ne bloque la saisie : la validation dit elle-même ce qui manque. */
  requis?: boolean
  exemple?: string
}

interface ChampTexteProps extends Commun {
  valeur: string
  changer: (valeur: string) => void
  nature?: 'text' | 'email'
  /** Précision que peu de documents portent : vide, elle ne se montre pas sur un document émis. */
  accessoire?: boolean
  saisie?: Pick<ComponentProps<'input'>, 'id' | 'title' | 'maxLength' | 'inputMode'>
}

/** Ligne de texte du document. */
export function ChampTexte({ valeur, changer, nature = 'text', accessoire = false, requis, exemple, saisie, ...champ }: Readonly<ChampTexteProps>) {
  const isPt = useLocale() === 'pt'
  const { lecture } = useCadre()
  if (lecture && accessoire && valeur.trim() === '') return null
  return (
    <Champ
      {...champ} {...saisie} type={nature} required={requis} autoComplete="off" value={valeur}
      placeholder={inviteDuChamp(lecture, isPt, exemple)} onChange={(e) => changer(e.target.value)}
    />
  )
}

interface ChampNombreProps extends Commun {
  /** Zéro ou rien : le champ est vide. */
  valeur: number | undefined
  changer: (valeur: number | undefined) => void
  /** Sans virgule : un rang, un nombre de jours. */
  entier?: boolean
  min?: number
  max?: number
  step?: string
  zeroVide?: boolean
}

/** Nombre du document. « 12e » ou un pourcentage de 300 se met en rouge : le navigateur rend le premier vide, sans rien dire. */
export function ChampNombre({ valeur, changer, entier = false, zeroVide = false, requis, exemple, step, ...champ }: Readonly<ChampNombreProps>) {
  const isPt = useLocale() === 'pt'
  const { lecture } = useCadre()
  const [aCorriger, setACorriger] = useState(false)
  const lire = (texte: string): number | undefined => {
    const lu = entier ? Number.parseInt(texte, 10) : Number.parseFloat(texte)
    return Number.isNaN(lu) ? undefined : lu
  }
  return (
    <Champ
      {...champ} type="number" required={requis} step={entier ? '1' : step} inputMode={entier ? 'numeric' : 'decimal'} enErreur={aCorriger}
      value={(zeroVide && valeur === 0 ? undefined : valeur) ?? ''} placeholder={inviteDuChamp(lecture, isPt, exemple)}
      onChange={({ target: { value, validity } }) => {
        setACorriger(validity.badInput || validity.rangeUnderflow || validity.rangeOverflow)
        changer(lire(value))
      }}
    />
  )
}

interface ChampDateProps extends Omit<Commun, 'exemple'> {
  /** « 2026-12-26 », ou vide. */
  valeur: string
  changer: (valeur: string) => void
  title?: string
}

/** Date du document ; vide, elle ne se montre pas sur un document émis. */
export function ChampDate({ valeur, changer, requis, ...champ }: Readonly<ChampDateProps>) {
  const { lecture } = useCadre()
  if (lecture && valeur === '') return null
  // Quatre chiffres d'année au plus : sans borne, le navigateur en accepte six.
  return <Champ {...champ} type="date" max="9999-12-31" required={requis} value={valeur} onChange={(e) => changer(e.target.value)} />
}
