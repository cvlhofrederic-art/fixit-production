'use client'

import { useState } from 'react'
import { Recherche } from '../commun/BarreOutils'
import { enMots, metierDe } from '../commun/metiers'
import type { Lot } from './lignes'

interface LotsDuJourProps {
  /** Nom du jour, pour un lecteur d'écran. */
  jour: string
  /** Lots actifs, puis ceux qui restent cochés sans l'être. */
  lots: readonly Lot[]
  coches: readonly string[]
  basculer: (lot: string) => void
  modifiable: boolean
  isPt: boolean
}

/** Au-delà, la liste se replie sur ses premiers lots et sur ceux qui sont cochés. */
const LISTE_COURTE = 12
const PREMIERS = 8

/** Lots que les clients peuvent demander un jour donné ; sans case cochée, tous. */
export default function LotsDuJour({ jour, lots, coches, basculer, modifiable, isPt }: Readonly<LotsDuJourProps>) {
  const [depliee, setDepliee] = useState(false)
  const [recherche, setRecherche] = useState('')
  /** Un lot décoché dans la liste repliée y reste, pour pouvoir le recocher. */
  const [gardes, setGardes] = useState<readonly string[]>([])
  const longue = lots.length > LISTE_COURTE
  const cherche = enMots(recherche).trim()
  const estMontre = ({ id, nom }: Lot, rang: number): boolean => {
    if (!longue) return true
    if (depliee) return enMots(nom).includes(cherche)
    return rang < PREMIERS || coches.includes(id) || gardes.includes(id)
  }
  const montres = lots.filter((lot, rang) => estMontre(lot, rang))
  const nomDuGroupe = isPt ? 'Lotes disponíveis' : 'Lots disponibles'
  const replier = isPt ? 'Mostrar menos' : 'Voir moins'
  const deplier = isPt ? `Ver os ${lots.length} lotes` : `Voir les ${lots.length} lots`
  const basculerListe = () => {
    setDepliee(!depliee)
    setRecherche('')
  }
  return (
    <div className="hr-lt">
      <span className="lbl">{nomDuGroupe}</span>
      <div className="hr-ck" role="group" aria-label={`${nomDuGroupe}, ${jour}`}>
        {longue && depliee && (
          <Recherche libelle={`${isPt ? 'Procurar um lote' : 'Rechercher un lot'}, ${jour}`} invite={isPt ? 'Procurar um lote' : 'Rechercher un lot'} valeur={recherche} onChanger={setRecherche} />
        )}
        {montres.map(({ id, nom }) => {
          const { icone: Icone, teinte } = metierDe(nom)
          return (
            <label key={id} className={`chip tom tom-${teinte} hr-lote`}>
              <input
                type="checkbox" checked={coches.includes(id)} disabled={!modifiable}
                onChange={() => {
                  setGardes((avant) => [...avant, id])
                  basculer(id)
                }}
              />
              <Icone className="i" aria-hidden="true" />
              <span><b>{nom}</b></span>
            </label>
          )
        })}
        {montres.length === 0 && <span className="cap" role="status">{isPt ? 'Nenhum resultado.' : 'Aucun résultat.'}</span>}
        {longue && (
          <button type="button" className="chip" aria-expanded={depliee} onClick={basculerListe}>
            {depliee ? replier : deplier}
          </button>
        )}
      </div>
      <small className="cap">{isPt ? 'Nenhum lote selecionado = todos disponíveis' : 'Aucun lot sélectionné = tous disponibles'}</small>
    </div>
  )
}
