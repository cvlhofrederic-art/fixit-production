'use client'

import { useRef, useState } from 'react'
import { firstDTU, type Trade } from '@/lib/btp/estimation-materiaux'
import type { Country } from '@/lib/config/companyTypes'
import type { Recipe } from '@/lib/estimation-materiaux'
import type { EstimationMateriaux } from '@/hooks/dashboard/useEstimationMateriaux'
import { Recherche } from '../commun/BarreOutils'
import { classes, couperUnMotLong } from '../commun/classes'
import { Compteur, Tuile } from '../commun/Etiquettes'
import { ABSENT } from '../commun/formats'
import { FiltreDesMetiers } from './FiltreDesMetiers'
import { reperesDuMetier } from './metiers'

/** Exemples à taper : les ouvrages d'un pays sont écrits dans sa langue, quelle que soit celle de l'écran. */
const EXEMPLES: Readonly<Record<Country, string>> = { FR: 'dalle, mur, carrelage…', PT: 'laje, parede, azulejo…' }

/** Ouvrages montrés d'abord, et ajoutés par « Afficher plus ». */
const PAR_PAGE = 12

interface ChoixOuvrageProps {
  estimation: EstimationMateriaux
  metiers: readonly Trade[]
  choisir: (recette: Recipe) => void
}

/** Catalogue des ouvrages du pays, dans les corps d'état de la société. */
export function ChoixOuvrage({ estimation, metiers, choisir }: Readonly<ChoixOuvrageProps>) {
  const { isPt, country, query, setQuery, recettesTrouvees: trouvees, selectedTrades, toggleTrade, clearTrades, selectedRecipe, editingItem } = estimation
  const liste = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState({ filtre: '', montres: PAR_PAGE })
  // Une autre recherche repart du début de la liste.
  const filtre = [query, ...selectedTrades].join('|')
  const montres = page.filtre === filtre ? page.montres : PAR_PAGE
  const reste = trouvees.length - montres
  const montrerPlus = () => {
    setPage({ filtre, montres: montres + PAR_PAGE })
    // Le bouton disparaît avec la dernière page : le clavier continue dans la liste, sur le premier ouvrage ajouté.
    requestAnimationFrame(() => liste.current?.querySelectorAll('button')[montres]?.focus())
  }
  return (
    <article className="card es-cat">
      <div className="card-h">
        <h2 className="card-t">{isPt ? 'Escolha um trabalho' : 'Choisissez un ouvrage'}</h2>
        <Compteur>{trouvees.length}</Compteur>
      </div>
      <Recherche
        libelle={isPt ? 'Pesquisar um trabalho' : 'Rechercher un ouvrage'} invite={`${isPt ? 'Pesquisar:' : 'Rechercher :'} ${EXEMPLES[country]}`}
        valeur={query} onChanger={setQuery}
      />
      <FiltreDesMetiers metiers={metiers} choisis={selectedTrades} basculer={toggleTrade} toutEffacer={clearTrades} />
      <div className="es-lt" id="es-lt" ref={liste}>
        {trouvees.slice(0, montres).map((recette) => (
          <Ouvrage key={recette.id} recette={recette} pays={country} choisi={!editingItem && selectedRecipe?.id === recette.id} choisir={() => choisir(recette)} />
        ))}
        {trouvees.length === 0 && <p className="vazio" role="status">{isPt ? 'Nenhum trabalho encontrado.' : 'Aucun ouvrage trouvé.'}</p>}
      </div>
      {reste > 0 && <button type="button" className="btn btn-sm" onClick={montrerPlus}>{isPt ? `Mostrar mais (${reste})` : `Afficher plus (${reste})`}</button>}
    </article>
  )
}

function Ouvrage({ recette, pays, choisi, choisir }: Readonly<{ recette: Recipe; pays: Country; choisi: boolean; choisir: () => void }>) {
  const { name, description, dtuReferences, trade } = recette
  const { icone, teinte } = reperesDuMetier(trade)
  const norme = firstDTU(dtuReferences.map(({ code }) => code), pays)
  return (
    <button type="button" className={classes(`es-tb tom-${teinte}`, choisi && 'on')} aria-pressed={choisi} onClick={choisir}>
      <Tuile icone={icone} />
      <span className="es-tx">
        <b style={couperUnMotLong(name)}>{name}</b>
        <small>{[norme !== ABSENT && norme, description].filter(Boolean).join(' · ')}</small>
      </span>
    </button>
  )
}
