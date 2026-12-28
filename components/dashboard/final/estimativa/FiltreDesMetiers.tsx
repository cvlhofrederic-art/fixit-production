'use client'

import { useRef } from 'react'
import type { Trade } from '@/lib/btp/estimation-materiaux'
import { useLocale } from '@/lib/i18n/context'
import { classes } from '../commun/classes'
import { useDefilement } from '../commun/ZoneQuiDefile'
import { nomDuMetier, reperesDuMetier } from './metiers'

interface FiltreDesMetiersProps {
  metiers: readonly Trade[]
  choisis: readonly Trade[]
  basculer: (metier: Trade) => void
  toutEffacer: () => void
}

/** Corps d'état de la société, plusieurs à la fois. Aucun choisi : tous comptent. */
export function FiltreDesMetiers({ metiers, choisis, basculer, toutEffacer }: Readonly<FiltreDesMetiersProps>) {
  const isPt = useLocale() === 'pt'
  const rangee = useRef<HTMLDivElement>(null)
  const suite = useDefilement(rangee) === 'suite'
  const aucun = choisis.length === 0
  const tous = isPt ? 'Todas' : 'Toutes'
  const effacer = isPt ? 'Limpar' : 'Tout effacer'
  return (
    <div className={classes('chips es-fs', suite && 'ax-scr')} role="group" aria-label={isPt ? 'Filtrar por especialidade' : "Filtrer par corps d'état"} ref={rangee}>
      <button type="button" className={classes('chip', aucun && 'on')} aria-pressed={aucun} onClick={toutEffacer}><b>{aucun ? tous : effacer}</b></button>
      {metiers.map((metier) => {
        const { icone: Icone, teinte } = reperesDuMetier(metier)
        const choisi = choisis.includes(metier)
        return (
          <button key={metier} type="button" className={classes(`chip tom tom-${teinte}`, choisi && 'on')} aria-pressed={choisi} onClick={() => basculer(metier)}>
            <Icone className="i" aria-hidden="true" /><b>{nomDuMetier(metier, isPt)}</b>
          </button>
        )
      })}
    </div>
  )
}
