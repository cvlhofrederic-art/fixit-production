import { useId, type ReactNode } from 'react'
import { Euro } from 'lucide-react'
import { Champ } from '../commun/Champ'

interface ChampPrimeProps {
  valeur: string
  changer: (valeur: string) => void
  enErreur: boolean
  isPt: boolean
  /** Champ à mettre à côté de la prime. */
  children?: ReactNode
}

/** Prime d'une assurance. Zéro et vide ne veulent pas dire la même chose : la ligne du dessous le dit. */
export function ChampPrime({ valeur, changer, enErreur, isPt, children }: Readonly<ChampPrimeProps>) {
  const idAide = useId()
  const champ = (
    <Champ
      libelle={isPt ? 'Prémio (€)' : 'Prime (€)'} icone={Euro} couleur="g" inputMode="decimal" autoComplete="off" enErreur={enErreur} aria-describedby={idAide}
      value={valeur} onChange={(e) => changer(e.target.value)}
    />
  )
  return (
    <>
      {children ? <div className="duo2">{champ}{children}</div> : champ}
      <p className="cap" id={idAide}>
        {isPt ? 'Prémio: 0 = incluído noutra apólice; vazio = desconhecido.' : 'Prime : 0 = comprise dans une autre police ; vide = non connue.'}
      </p>
    </>
  )
}
