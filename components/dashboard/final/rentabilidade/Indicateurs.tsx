'use client'

import { CircleCheck, Percent, Receipt, TrendingUp } from 'lucide-react'
import type { BeneficeDuChantier } from '@/lib/rentabilite/benefice-chantier'
import { ABSENT, compte, ecartSigne, euros, INSECABLE, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent } from '../commun/manque'
import type { LigneRentabilite, Rang, Totaux } from './lignes'
import { NOTES } from './mots'

interface IndicateursProps {
  totaux: Totaux
  nombre: number
  objectif: number | null
  isPt: boolean
}

/** Échelle du mini graphique des marges : au-delà de 40 %, il est plein. */
const MARGE_PLEINE = 40

/** Infobulle : « CH-001 · 1 234 € ». */
const bulle = ({ chantier: { numero, titre } }: LigneRentabilite, valeur: string) => <><b>{numero ?? titre}</b>{POINT}<span>{valeur}</span></>
const barres = (rangs: readonly Rang[]): Chiffres['graphique'] =>
  ({ type: 'barres', valeurs: rangs.map(({ valeur }) => valeur), bulle: (i) => rangs[i] && bulle(rangs[i].ligne, euros(rangs[i].valeur)) })

/** Ce que tous les chantiers rapportent ensemble. */
export default function Indicateurs({ totaux, nombre, objectif, isPt }: Readonly<IndicateursProps>) {
  const { ca, benefice, notes, marge } = totaux
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={Receipt} libelle={isPt ? 'Faturação total' : "Chiffre d'affaires total"}
        {...(estManque(ca) ? indicateurAbsent(ca, isPt) : {
          valeur: euros(ca.total), legende: compte(nombre, isPt ? 'obra' : 'chantier', isPt ? 'obras' : 'chantiers', isPt), graphique: barres(ca.rangs),
        })}
      />
      <Indicateur
        icone={TrendingUp} ton="ok" libelle={isPt ? 'Lucro Líquido' : 'Bénéfice net'}
        {...(estManque(benefice) ? indicateurAbsent(benefice, isPt) : beneficeTotal(benefice, isPt))}
      />
      <Indicateur
        icone={CircleCheck} ton="ok" libelle={isPt ? 'Rentáveis' : 'Rentables'}
        {...(estManque(notes) ? indicateurAbsent(notes, isPt) : notees(notes, isPt))}
      />
      <Indicateur
        icone={Percent} ton="warn" libelle={isPt ? 'Margem média' : 'Marge moyenne'}
        {...(estManque(marge) ? indicateurAbsent(marge, isPt) : margeMoyenne(marge, objectif, isPt))}
      />
    </RangeeIndicateurs>
  )
}

function beneficeTotal({ total, part, rangs }: Exclude<Totaux['benefice'], string>, isPt: boolean): Chiffres {
  const enFrancais = (pourcentage: string) => `${pourcentage.replace('%', `${INSECABLE}%`)} du CA`
  return {
    ton: total < 0 ? 'bad' : 'ok', valeur: euros(total), graphique: barres(rangs),
    legende: part !== null && (isPt ? `${pourcent(part)} da faturação` : enFrancais(pourcent(part))),
  }
}

function notees({ rangs, rentables, aRisque }: Exclude<Totaux['notes'], string>, isPt: boolean): Chiffres {
  const aucun = isPt ? 'nenhuma' : 'aucun'
  const nombreARisque = aRisque === 0 ? aucun : aRisque
  return {
    valeur: `${rentables}/${rangs.length}`,
    legende: <>{isPt ? 'obras com nota 7 ou mais' : 'chantiers notés 7 ou plus'}<span className="ax-sr">{`, ${nombreARisque} ${isPt ? 'em risco' : 'à risque'}`}</span></>,
    graphique: {
      type: 'pastilles',
      elements: rangs.map(({ ligne, valeur }) => ({
        couleur: NOTES[(ligne.resultat as BeneficeDuChantier).badge].pastille, bulle: bulle(ligne, `${noteDite(valeur)}/10`),
      })),
    },
  }
}

/** Une note s'écrit avec une décimale au plus. */
export const noteDite = (note: number): string => pourcent(note).replace('%', '')

function margeMoyenne(marge: number | null, objectif: number | null, isPt: boolean): Chiffres {
  if (marge === null) return { valeur: ABSENT, absent: true, legende: isPt ? 'sem faturação' : "sans chiffre d'affaires" }
  const atteint = objectif === null ? marge >= 0 : marge >= objectif
  return {
    ton: atteint ? 'ok' : 'warn', valeur: pourcent(marge), legende: isPt ? 'média das obras' : 'moyenne des chantiers',
    graphique: {
      type: 'graduations', pourcentage: Math.max(0, marge), maximum: MARGE_PLEINE, objectif: objectif ?? undefined, couleur: atteint ? 'g' : 'a',
      bulle: objectif === null ? <b>{pourcent(marge)}</b> : objectifDit(marge, objectif, isPt),
    },
  }
}

/** « Objectif 20 % · écart −3,0 pts » */
function objectifDit(marge: number, objectif: number, isPt: boolean) {
  return (
    <>
      {isPt ? 'Objetivo' : 'Objectif'}{INSECABLE}<b>{pourcent(objectif)}</b>{POINT}
      {isPt ? 'desvio' : 'écart'}{INSECABLE}<b>{ecartSigne(marge - objectif)}{INSECABLE}{isPt ? 'p.p.' : 'pts'}</b>
    </>
  )
}
