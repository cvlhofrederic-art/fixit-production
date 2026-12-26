'use client'

import { CalendarClock, Euro, ListChecks, Scale } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { partChiffree, referenceDuConcurso, type ConcursoLu, type LotDuMetre } from '@/lib/btp/concursos'
import { useLocale } from '@/lib/i18n/context'
import { dixJours } from '../commun/dixJours'
import { ABSENT, euros, INSECABLE, jourMois, nombre, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { metierDe } from '../commun/metiers'
import { dansNJours } from './remise'
import { statutDe } from './statuts'

interface IndicateursDuMetreProps {
  concurso: ConcursoLu
  /** Total taxe comprise, au taux du pays de la société. */
  totalTaxeComprise: number
}

/** Un métré : son total, son budget, ses lots et sa remise. */
export function IndicateursDuMetre({ concurso, totalTaxeComprise }: Readonly<IndicateursDuMetreProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={Euro} libelle={isPt ? 'Total orçamentado' : 'Total chiffré HT'} valeur={euros(concurso.total)}
        legende={`${euros(totalTaxeComprise)} ${isPt ? 'com IVA' : 'TTC'}`} graphique={barresDuTotal(concurso)}
      />
      <Indicateur icone={Scale} ton="info" libelle={isPt ? 'Valor estimado' : 'Budget estimé'} {...budget(concurso, isPt)} />
      <Indicateur icone={ListChecks} ton="ok" libelle={isPt ? 'Lotes' : 'Lots'} {...lesLots(concurso, isPt)} />
      <Indicateur icone={CalendarClock} libelle={isPt ? 'Entrega' : 'Remise'} {...remise(concurso, isPt)} />
    </RangeeIndicateurs>
  )
}

const bulleDuLot = ({ designation, montantHT }: LotDuMetre) => <><b>{designation || ABSENT}</b>{POINT}<span>{euros(montantHT)}</span></>

/** Un lot par barre ; à un seul lot, son montant à côté du budget. */
function barresDuTotal({ lots, total, montantEstime }: ConcursoLu): Chiffres['graphique'] {
  if (lots.length > 1) return { type: 'barres', valeurs: lots.map(({ montantHT }) => montantHT), bulle: (i) => bulleDuLot(lots[i]) }
  const montants = [total, montantEstime || total]
  return { type: 'barres', valeurs: montants, bulle: (i) => euros(montants[i]) }
}

function budget(concurso: ConcursoLu, isPt: boolean): Chiffres {
  const part = partChiffree(concurso)
  if (part === null) return { valeur: ABSENT, absent: true }
  return {
    valeur: euros(concurso.montantEstime), legende: `${nombre(part)}${INSECABLE}% ${isPt ? 'já orçamentado' : 'déjà chiffré'}`,
    graphique: { type: 'graduations', pourcentage: part, couleur: 'b', bulle: <><b>{pourcent(part)}</b> {isPt ? 'do valor estimado' : 'du budget estimé'}</> },
  }
}

function lesLots({ lots, total }: ConcursoLu, isPt: boolean): Chiffres {
  const [enMoyenne, aucun] = isPt ? ['em média', 'ainda sem lotes'] : ['en moyenne', 'aucun lot']
  return {
    valeur: lots.length, legende: lots.length > 0 ? `${euros(total / lots.length)} ${enMoyenne}` : aucun,
    graphique: { type: 'parts', elements: lots.map((lot) => ({ valeur: lot.montantHT, couleur: `${metierDe(lot.designation).teinte}x`, bulle: bulleDuLot(lot) })) },
  }
}

function remise(concurso: ConcursoLu, isPt: boolean): Chiffres {
  const { jours, dateRemise, statut } = concurso
  const aPreparer = statut === 'en_cours'
  const graphique = dixJours(aPreparer ? [{ jour: dateRemise, nom: referenceDuConcurso(concurso.id) }] : [], isPt)
  if (jours === null) return { valeur: ABSENT, absent: true, graphique }
  return {
    ton: aPreparer ? 'warn' : 'n', valeur: jourMois(dateDeCle(dateRemise)),
    legende: aPreparer && jours >= 0 ? dansNJours(jours, isPt) : <span>{statutDe(concurso, isPt).nom}</span>, graphique,
  }
}
