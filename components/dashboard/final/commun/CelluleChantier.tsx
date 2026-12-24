import { nomCourt } from './formats'

/** Un chantier dans un tableau : son nom, puis ce qui le précise (son numéro, sa ville). */
export function CelluleChantier({ nom, precisions }: Readonly<{ nom: string; precisions: readonly (string | false | undefined)[] }>) {
  const detail = precisions.filter(Boolean).join(' · ')
  return <span className="c2"><b>{nomCourt(nom)}</b>{detail && <small>{detail}</small>}</span>
}
