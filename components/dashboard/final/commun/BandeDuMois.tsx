'use client'

import { Percent, Receipt, ShoppingCart, TrendingUp, type LucideIcon } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { classes } from './classes'
import { ABSENT, euros, moisEtAnnee, pourcent } from './formats'
import type { TonIndicateur } from './Indicateurs'
import { estManque, phraseDuManque, type Manque } from './manque'
import { margeSur } from './marge'

interface BandeDuMoisProps {
  mois: Date
  /** Facturé et dépensé ce mois-ci, hors taxes. */
  facture: number | Manque
  depenses: number | Manque
}

/** Barre de la bande, en % : ce que les dépenses ont pris du facturé, et ce qu'il en reste. */
function partsDeLaBarre(facture: number | Manque, depenses: number | Manque): readonly [depensee: number, gardee: number] {
  if (estManque(facture) || estManque(depenses)) return [0, 0]
  if (facture <= 0) return [depenses > 0 ? 100 : 0, 0]
  const depensee = Math.min(100, Math.max(0, (depenses / facture) * 100))
  return [depensee, 100 - depensee]
}

interface ChiffreProps {
  icone: LucideIcon
  ton: TonIndicateur
  libelle: string
  valeur: number | Manque | null
  ecrire?: (valeur: number) => string
  aide?: string
}

function Chiffre({ icone: Icone, ton, libelle, valeur, ecrire = euros, aide }: Readonly<ChiffreProps>) {
  const isPt = useLocale() === 'pt'
  const absent = valeur === null || estManque(valeur)
  return (
    <div className="mb-v" title={estManque(valeur) ? phraseDuManque(valeur, isPt) : aide}>
      <span className={`kpi-ic k-${absent ? 'n' : ton}`}><Icone className="i" aria-hidden="true" /></span>
      <span className="l">{libelle}</span>
      <b>{absent ? ABSENT : ecrire(valeur)}</b>
    </div>
  )
}

/** « Mois en cours » : facturé, dépensé, ce qu'il en reste et la marge, avec leur part l'un de l'autre. */
export function BandeDuMois({ mois, facture, depenses }: Readonly<BandeDuMoisProps>) {
  const isPt = useLocale() === 'pt'
  const titre = moisEtAnnee(mois, isPt)
  const { montant: net, part: marge, ton: tonDeLaMarge } = margeSur(facture, depenses)
  const perte = !estManque(net) && net < 0
  const [depensee, gardee] = partsDeLaBarre(facture, depenses)
  const enPoche = isPt ? 'Líquido no bolso' : 'Net en poche'
  return (
    <section className="card mes-band mb2" aria-label={titre}>
      <h2 className="oc-h">{titre}</h2><span className="cap oc-act">{isPt ? 'Mês em curso' : 'Mois en cours'}</span>
      <div className="mb-g">
        <Chiffre icone={Receipt} ton="y" libelle={isPt ? 'VN faturado' : 'CA facturé'} valeur={facture} />
        <Chiffre icone={ShoppingCart} ton="y" libelle={isPt ? 'Despesas totais' : 'Dépenses totales'} valeur={depenses} />
        <Chiffre
          icone={TrendingUp} ton={perte ? 'bad' : 'ok'} libelle={enPoche} valeur={net}
          aide={isPt ? 'Faturado s/ IVA menos as despesas das obras, antes de salários, encargos fixos e impostos.'
            : 'Facturé HT moins les dépenses des chantiers, avant salaires, charges fixes et impôts.'}
        />
        <Chiffre icone={Percent} ton={tonDeLaMarge} libelle={isPt ? 'Margem' : 'Marge'} valeur={marge} ecrire={pourcent} />
      </div>
      <div className={classes('mb-bar', perte && 'neg')} aria-hidden="true">
        <i className="d" style={{ width: `${depensee}%` }} /><i className="n" style={{ width: `${gardee}%` }} />
      </div>
      <div className="mb-leg"><span className="d">{isPt ? 'Despesas' : 'Dépenses'}</span><span className="n">{enPoche}</span></div>
    </section>
  )
}
