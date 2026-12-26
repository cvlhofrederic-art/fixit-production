import type { ReactNode } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { INSECABLE, moisDansUnePhrase, nomDuMois, POINT } from './formats'

interface BulleProps {
  mois: Date
  /** Montant ou nombre, en gras. */
  valeur: string
  children?: ReactNode
}

/** Infobulle d'un mini graphique, pour ce qui s'est passé pendant un mois : « Mai · 1 234 € ». */
export function BulleDuMois({ mois, valeur, children }: Readonly<BulleProps>) {
  const isPt = useLocale() === 'pt'
  return <>{nomDuMois(mois, isPt)}{POINT}<b>{valeur}</b>{children}</>
}

/** La même, pour un total ou un compte à la fin d'un mois : « Fin mai · 1 234 € ». */
export function BulleDeFinDeMois({ mois, valeur, children }: Readonly<BulleProps>) {
  const isPt = useLocale() === 'pt'
  return <>{isPt ? `Fim${INSECABLE}de` : 'Fin'}{INSECABLE}{moisDansUnePhrase(mois, isPt)}{POINT}<b>{valeur}</b>{children}</>
}
