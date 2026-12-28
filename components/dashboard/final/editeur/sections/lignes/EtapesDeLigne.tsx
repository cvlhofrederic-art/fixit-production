'use client'

import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import type { DevisEtape } from '@/lib/devis-types'
import { passerLeClavier } from '../../passerLeClavier'
import { ZoneDeTexte } from './ZoneDeTexte'

/** Au-delà, le document deviendrait illisible : la limite du formulaire actuel. */
export const ETAPES_MAXIMUM = 15

/** Étape vide à la suite des autres. */
export const avecUneEtape = (etapes: readonly DevisEtape[]): DevisEtape[] => [
  ...etapes, { id: `etape_${Date.now()}_${etapes.length + 1}`, ordre: etapes.length + 1, designation: '' },
]

interface EtapesDeLigneProps {
  etapes: readonly DevisEtape[]
  /** Numéro de la ligne, pour nommer chaque champ. */
  rang: number
  changer: (etapes: DevisEtape[]) => void
}

/** Étapes d'une prestation, une par champ. Entrée passe à la suivante, et l'ajoute après la dernière. */
export function EtapesDeLigne({ etapes, rang, changer }: Readonly<EtapesDeLigneProps>) {
  const isPt = useLocale() === 'pt'
  const liste = useRef<HTMLDivElement>(null)
  const pleine = etapes.length >= ETAPES_MAXIMUM

  // Une étape ajoutée à l'instant prend le clavier ; celles que le catalogue apporte, déjà écrites, le laissent où il est.
  const nombre = etapes.length
  const vide = etapes[nombre - 1]?.designation === ''
  const avant = useRef(nombre)
  useEffect(() => {
    if (nombre === avant.current + 1 && vide) liste.current?.querySelectorAll('textarea')[nombre - 1]?.focus()
    avant.current = nombre
  }, [nombre, vide])

  const suivante = (i: number) => {
    const champs = liste.current?.querySelectorAll('textarea')
    if (i + 1 < etapes.length) champs?.[i + 1]?.focus()
    else if (!pleine) changer(avecUneEtape(etapes))
  }

  return (
    <div ref={liste}>
      {etapes.map((etape, i) => (
        <div key={etape.id} style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <span className="cap" style={{ flex: 'none', minWidth: 16, margin: 0 }}>{i + 1}.</span>
          <ZoneDeTexte
            value={etape.designation} maxLength={200} aria-label={isPt ? `Etapa ${i + 1}, linha ${rang}` : `Étape ${i + 1}, ligne ${rang}`}
            placeholder={isPt ? 'Ex.: Diagnóstico visual' : 'Ex. : Diagnostic visuel'}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              suivante(i)
            }}
            onChange={(e) => changer(etapes.map((autre, j) => (j === i ? { ...autre, designation: e.target.value.replaceAll(/\r?\n/g, ' ') } : autre)))}
          />
          <button
            type="button" className="oc-x" data-oc-etape="" aria-label={isPt ? `Eliminar etapa ${i + 1}` : `Supprimer l'étape ${i + 1}`}
            onClick={(e) => {
              passerLeClavier(e.currentTarget, 'tr', '[data-oc-etape]', '[data-oc-del]')
              changer(etapes.filter((_, j) => j !== i))
            }}
          >
            <X className="i" aria-hidden="true" />
          </button>
        </div>
      ))}
      {pleine && <small className="cap">{isPt ? 'Máximo de 15 etapas por prestação' : 'Maximum 15 étapes par prestation'}</small>}
    </div>
  )
}
