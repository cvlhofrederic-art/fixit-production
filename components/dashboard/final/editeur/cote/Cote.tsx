import { Apercu } from './Apercu'
import { Conformite } from './Conformite'
import { Rentabilite } from './Rentabilite'
import { Resume } from './Resume'

/** Colonne de droite de l'éditeur : résumé, conformité, rentabilité et aperçu. */
export function Cote({ ouvrirLePdf }: Readonly<{ ouvrirLePdf: () => void }>) {
  return (
    <>
      <Resume />
      <Conformite />
      <Rentabilite />
      <Apercu ouvrirLePdf={ouvrirLePdf} />
    </>
  )
}
