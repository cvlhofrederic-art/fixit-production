'use client'

import { Percent, Receipt, ShoppingCart, TrendingUp, type LucideIcon } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { classes } from './classes'
import { ABSENT, euros, moisEtAnnee, pourcent } from './formats'
import type { TonIndicateur } from './Indicateurs'
import { estManque, phraseDuManque, type Manque } from './manque'

/** Marge à partir de laquelle un pourcentage passe au vert. */
export const BONNE_MARGE = 25

interface BandeDuMoisProps {
  mois: Date
  /** Facturé et dépensé ce mois-ci, hors taxes. */
  facture: number | Manque
  depenses: number | Manque
}

/** « Mois en cours » : facturé, dépensé, ce qu'il en reste et la marge, avec leur part l'un de l'autre. */
export function BandeDuMois({ mois, facture, depenses }: Readonly<BandeDuMoisProps>) {
  const isPt = useLocale() === 'pt'
  const manque = [facture, depenses].find(estManque)
  const [recu, depense] = [facture, depenses].map((montant) => (estManque(montant) ? 0 : montant))
  const net = manque ?? recu - depense
  const marge = manque ?? (recu > 0 ? ((recu - depense) / recu) * 100 : null)
  const partDepensee = recu > 0 ? Math.min(100, Math.max(0, (depense / recu) * 100)) : Number(depense > 0) * 100
  const partGardee = recu > 0 ? 100 - partDepensee : 0
  const perte = !manque && recu < depense
  const titre = moisEtAnnee(mois, isPt)

  const tonDuNet: TonIndicateur = perte ? 'bad' : 'ok'
  const tonDeLaMarge: TonIndicateur = typeof marge === 'number' && marge >= BONNE_MARGE ? 'ok' : 'warn'
  const lignes: readonly [icone: LucideIcon, ton: TonIndicateur, libelle: string, valeur: string | Manque | null, aide?: string][] = [
    [Receipt, 'y', isPt ? 'VN faturado' : 'CA facturé', estManque(facture) ? facture : euros(facture)],
    [ShoppingCart, 'y', isPt ? 'Despesas totais' : 'Dépenses totales', estManque(depenses) ? depenses : euros(depenses)],
    [
      TrendingUp, tonDuNet, isPt ? 'Líquido no bolso' : 'Net en poche', estManque(net) ? net : euros(net),
      isPt ? 'Faturado s/ IVA menos as despesas das obras, antes de salários, encargos fixos e impostos.'
        : 'Facturé HT moins les dépenses des chantiers, avant salaires, charges fixes et impôts.',
    ],
    [Percent, tonDeLaMarge, isPt ? 'Margem' : 'Marge', typeof marge === 'number' ? pourcent(marge) : marge],
  ]
  return (
    <section className="card mes-band mb2" aria-label={titre}>
      <h2 className="oc-h">{titre}</h2><span className="cap oc-act">{isPt ? 'Mês em curso' : 'Mois en cours'}</span>
      <div className="mb-g">
        {lignes.map(([Icone, ton, libelle, valeur, aide]) => {
          const absente = valeur === null || estManque(valeur)
          return (
            <div key={libelle} className="mb-v" title={estManque(valeur) ? phraseDuManque(valeur, isPt) : aide}>
              <span className={`kpi-ic k-${absente ? 'n' : ton}`}><Icone className="i" aria-hidden="true" /></span>
              <span className="l">{libelle}</span>
              <b>{absente ? ABSENT : valeur}</b>
            </div>
          )
        })}
      </div>
      <div className={classes('mb-bar', perte && 'neg')} aria-hidden="true">
        <i className="d" style={{ width: `${manque ? 0 : partDepensee}%` }} /><i className="n" style={{ width: `${manque ? 0 : partGardee}%` }} />
      </div>
      <div className="mb-leg"><span className="d">{isPt ? 'Despesas' : 'Dépenses'}</span><span className="n">{isPt ? 'Líquido no bolso' : 'Net en poche'}</span></div>
    </section>
  )
}
