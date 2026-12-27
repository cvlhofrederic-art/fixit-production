'use client'

import type { ReactNode } from 'react'
import type { ConcursoLu } from '@/lib/btp/concursos'
import { useLocale } from '@/lib/i18n/context'
import { COUPER, couperUnMotLong } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { ABSENT, euros, INSECABLE, nombre } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import { ZoneQuiDefile } from '../commun/ZoneQuiDefile'

/** Au téléphone, la feuille garde 22 px au numéro d'un lot : « 2.1.10 » passerait sous l'icône. Sans effet sur ordinateur. */
const NUMERO_LONG = { gridTemplateColumns: 'fit-content(72px) minmax(0, 1fr) auto' } as const

interface TableauDesLotsProps {
  concurso: ConcursoLu
  taxe: { taux: number; nom: string }
  totalTaxeComprise: number
  /** Ligne de saisie du prochain lot. */
  children: ReactNode
}

/** Les lots d'un métré et ses deux totaux. La feuille en fait des fiches au téléphone, sans autre HTML. */
export function TableauDesLots({ concurso: { lots, total }, taxe, totalTaxeComprise, children }: Readonly<TableauDesLotsProps>) {
  const isPt = useLocale() === 'pt'
  const libelle = isPt ? 'Lotes' : 'Lots'
  const taux = nombre(taxe.taux * 100)
  const taxeComprise = isPt ? `TOTAL c/ IVA (${taxe.nom} ${taux}%)` : `TOTAL TTC (${taxe.nom} ${taux}${INSECABLE}%)`
  return (
    <article className="card tcard">
      <ZoneQuiDefile libelle={libelle} classe="tbl-wrap">
        <table className="tbl co-tbl" aria-label={libelle}>
          <thead>
            <tr>
              <th scope="col">{isPt ? 'N.º Lote' : 'N° de lot'}</th>
              <th scope="col">{isPt ? 'Designação' : 'Désignation'}</th>
              <th scope="col" className="num">{isPt ? 'Montante s/ IVA €' : 'Montant HT €'}</th>
            </tr>
          </thead>
          <tbody>
            {lots.map(({ numero, designation, montantHT }, rang) => {
              const { icone, teinte } = metierDe(designation)
              return (
                // Un lot n'a pas d'identifiant, et son numéro peut être celui d'un autre : seule sa place le distingue.
                <tr key={`lot-${rang + 1}`} style={numero.length > 2 ? NUMERO_LONG : undefined}>
                  <td style={couperUnMotLong(numero)}><b>{numero || ABSENT}</b></td>
                  <td><span className="c-ic" style={COUPER}><Tuile icone={icone} teinte={teinte} />{designation || ABSENT}</span></td>
                  <td className="num">{euros(montantHT)}</td>
                </tr>
              )
            })}
            {lots.length === 0 && <tr><td colSpan={3} className="vazio">{isPt ? 'Ainda sem lotes' : 'Pas encore de lots'}</td></tr>}
            {children}
          </tbody>
          <tfoot>
            <tr><th scope="row" colSpan={2}>{isPt ? 'TOTAL s/ IVA' : 'TOTAL HT'}</th><th className="num">{euros(total)}</th></tr>
            <tr><th scope="row" colSpan={2}>{taxeComprise}</th><th className="num">{euros(totalTaxeComprise)}</th></tr>
          </tfoot>
        </table>
      </ZoneQuiDefile>
    </article>
  )
}
