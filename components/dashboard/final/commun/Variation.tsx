'use client'

import { Minus, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { ecartSigne, INSECABLE, moisDansUnePhrase } from './formats'

const TENDANCES: Readonly<Record<string, readonly [classe: string, icone: LucideIcon]>> = {
  '+': ['up', TrendingUp], '\u2212': ['down', TrendingDown], 0: ['eq', Minus],
}

interface VariationProps {
  /** Écart avec le mois d'avant ; absent s'il n'y a rien à comparer. */
  ecart: number | null
  /** L'écart entre deux pourcentages se compte en points. */
  enPoints?: boolean
  /** Le mois en cours. */
  mois: Date
}

/** À côté de la valeur d'un indicateur : son écart avec le mois d'avant. */
export function Variation({ ecart, enPoints = false, mois }: Readonly<VariationProps>) {
  const isPt = useLocale() === 'pt'
  if (ecart === null || !Number.isFinite(ecart)) return null
  const texte = ecartSigne(ecart)
  const [classe, Tendance] = TENDANCES[texte[0]] ?? TENDANCES[0]
  const points = isPt ? 'p.p.' : 'pts'
  const avant = new Date(mois.getFullYear(), mois.getMonth() - 1, 1)
  return (
    <span className="kpi-dw">
      <span className={`kpi-d ${classe}`}>
        <Tendance className="i" aria-hidden="true" />
        <b>{`${texte}${INSECABLE}${enPoints ? points : '%'}`}</b>
        <span className="vs">vs</span><span>{moisDansUnePhrase(avant, isPt)}</span>
      </span>
    </span>
  )
}
