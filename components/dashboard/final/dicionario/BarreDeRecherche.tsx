'use client'

import { useRef } from 'react'
import { normaliser } from '@/lib/dictionnaire-materiaux'
import { Recherche } from '../commun/BarreOutils'
import { classes } from '../commun/classes'
import { useDefilement } from '../commun/ZoneQuiDefile'
import { useDicionario } from './contexte'
import { EXEMPLES } from './textes'

/** Champ de recherche et mots à essayer ; toucher de nouveau un mot choisi efface la recherche. */
export function BarreDeRecherche({ saisie, onChercher }: Readonly<{ saisie: string; onChercher: (saisie: string) => void }>) {
  const { isPt, libelles } = useDicionario()
  const exemples = useRef<HTMLDivElement>(null)
  // Au téléphone, les mots tiennent sur une ligne qui défile.
  const fondu = useDefilement(exemples) === 'suite'
  const cherchee = normaliser(saisie.trim())
  return (
    <article className="card dm-bar">
      <Recherche
        libelle={libelles.rechercheLabel} invite={isPt ? 'Ex.: infiltração fachada, silicone…' : 'Ex. : infiltration façade, silicone…'}
        valeur={saisie} onChanger={onChercher} effacer={libelles.effacer}
      />
      <div className={classes('dm-fq', fondu && 'ax-scr')} ref={exemples}>
        <span className="cap">{isPt ? 'Exemplos' : 'Exemples'}</span>
        {EXEMPLES.map(({ teinte, pt, fr }) => {
          const mot = isPt ? pt : fr
          const choisi = normaliser(mot) === cherchee
          return (
            <button key={mot} type="button" className={classes(`chip tom tom-${teinte}`, choisi && 'on')} aria-pressed={choisi} onClick={() => onChercher(choisi ? '' : mot)}>{mot}</button>
          )
        })}
      </div>
    </article>
  )
}
