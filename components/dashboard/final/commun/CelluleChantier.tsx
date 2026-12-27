import type { ReactNode } from 'react'
import { couperUnMotLong } from './classes'
import { nomCourt } from './formats'

interface CelluleChantierProps {
  nom: string
  precisions: readonly (string | false | undefined)[]
  /** Colonnes que le tableau a rangées sous celle-ci : elles s'alignent sur le nom, pas sur la pastille. */
  rangees?: ReactNode
}

/** Un chantier dans un tableau : son nom, puis ce qui le précise (son numéro, sa ville). */
export function CelluleChantier({ nom, precisions, rangees }: Readonly<CelluleChantierProps>) {
  const detail = precisions.filter(Boolean).join(' · ')
  const court = nomCourt(nom)
  return <span className="c2"><b style={couperUnMotLong(court)}>{court}</b>{detail && <small>{detail}</small>}{rangees}</span>
}
