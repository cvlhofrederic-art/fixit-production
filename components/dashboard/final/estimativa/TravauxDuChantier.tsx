'use client'

import { PackagePlus, Pencil, RotateCcw, X } from 'lucide-react'
import type { ProjectItem } from '@/lib/btp/estimation-materiaux'
import { useLocale } from '@/lib/i18n/context'
import { COUPER, couperUnMotLong } from '../commun/classes'
import { Compteur, Tuile } from '../commun/Etiquettes'
import { accorder, nombre } from '../commun/formats'
import { materiauxDe, nomDeLOuvrage, type Recettes } from './calcul'
import { dimensionsEcrites } from './dimensions'
import { reperesDuMetier } from './metiers'
import { dire, MATERIAUX, RECOMMENCER } from './textes'

/** Gestes sur un ouvrage déjà dans le chantier. */
export interface GestesDOuvrage {
  modifier: (ouvrage: ProjectItem) => void
  retirer: (ouvrage: ProjectItem) => void
}

interface TravauxDuChantierProps extends GestesDOuvrage {
  ouvrages: readonly ProjectItem[]
  recettes: Recettes
  /** Nombre de matériaux du calcul affiché, « à calculer » sinon. */
  total: string
  recommencer: () => void
}

/** Ouvrages ajoutés au chantier. La barre et le nombre de chacun : ses matériaux à commander, connus avant le calcul. */
export function TravauxDuChantier({ ouvrages, recettes, total, recommencer, ...gestes }: Readonly<TravauxDuChantierProps>) {
  const isPt = useLocale() === 'pt'
  const nombres = ouvrages.map(({ recipeId }) => materiauxDe(recettes.get(recipeId)))
  const maximum = Math.max(...nombres, 1)
  return (
    <article className="card es-ob">
      <div className="card-h"><h2 className="card-t">{isPt ? 'Trabalhos da obra' : 'Travaux du chantier'}</h2><Compteur>{ouvrages.length}</Compteur></div>
      {ouvrages.length === 0 && (
        <div className="es-vz">
          <Tuile icone={PackagePlus} teinte="y" grande />
          <p>{isPt ? 'Escolha um trabalho e indique as dimensões.' : 'Choisissez un ouvrage et indiquez les dimensions.'}</p>
        </div>
      )}
      {ouvrages.length > 0 && (
        <>
          <ul className="es-it">
            {ouvrages.map((ouvrage, i) => <Ligne key={ouvrage.uid} ouvrage={ouvrage} recettes={recettes} materiaux={nombres[i]} part={nombres[i] / maximum} gestes={gestes} />)}
          </ul>
          <div className="es-tt"><span>{isPt ? 'Total dos materiais' : 'Total des matériaux'}</span><b>{total}</b></div>
          <button type="button" className="btn btn-sm" onClick={recommencer}><RotateCcw className="i" aria-hidden="true" />{dire(RECOMMENCER, isPt)}</button>
        </>
      )}
    </article>
  )
}

interface LigneProps {
  ouvrage: ProjectItem
  recettes: Recettes
  materiaux: number
  part: number
  gestes: GestesDOuvrage
}

function Ligne({ ouvrage, recettes, materiaux, part, gestes }: Readonly<LigneProps>) {
  const isPt = useLocale() === 'pt'
  const { icone, teinte } = reperesDuMetier(ouvrage.recipeTrade)
  const nom = nomDeLOuvrage(ouvrage.recipeName, ouvrage.label)
  const [un, plusieurs] = MATERIAUX[isPt ? 'pt' : 'fr']
  return (
    <li>
      <Tuile icone={icone} teinte={teinte} />
      <div>
        <b style={couperUnMotLong(nom)}>{nom}</b>
        <small>{dimensionsEcrites(recettes.get(ouvrage.recipeId), ouvrage.geometry, isPt)}</small>
        <span className={`es-sh tom-${teinte}`}><i style={{ width: `${(part * 100).toFixed(1)}%` }} /></span>
      </div>
      <strong>{nombre(materiaux)}<span className="ax-sr"> {accorder(materiaux, un, plusieurs, isPt)}</span></strong>
      <BoutonsDOuvrage ouvrage={ouvrage} {...gestes} />
    </li>
  )
}

/** Modifier et retirer, avec le nom de l'ouvrage pour un lecteur d'écran. */
export function BoutonsDOuvrage({ ouvrage, modifier, retirer }: Readonly<GestesDOuvrage & { ouvrage: ProjectItem }>) {
  const isPt = useLocale() === 'pt'
  const nom = nomDeLOuvrage(ouvrage.recipeName, ouvrage.label)
  const [modification, retrait] = isPt ? ['Modificar', 'Retirar'] : ['Modifier', 'Retirer']
  return (
    <>
      <button type="button" className="icon-btn sm" title={modification} aria-label={`${modification} ${nom}`} onClick={() => modifier(ouvrage)}><Pencil className="i" aria-hidden="true" /></button>
      <button type="button" className="icon-btn sm tf-x" title={retrait} aria-label={`${retrait} ${nom}`} onClick={() => retirer(ouvrage)}><X className="i" aria-hidden="true" /></button>
    </>
  )
}

/** Ouvrages trouvés par l'analyse d'une description, sur deux colonnes. */
export function OuvragesTrouves({ ouvrages, recettes, ...gestes }: Readonly<GestesDOuvrage & { ouvrages: readonly ProjectItem[]; recettes: Recettes }>) {
  const isPt = useLocale() === 'pt'
  return (
    <div className="es-ach">
      {ouvrages.map((ouvrage) => {
        const { icone, teinte } = reperesDuMetier(ouvrage.recipeTrade)
        return (
          <span key={ouvrage.uid} className="es-ac">
            <Tuile icone={icone} teinte={teinte} />
            {/* Le texte prend la place libre : les boutons restent alignés à droite. */}
            <span style={{ ...COUPER, flex: 1, minWidth: 0 }}>
              <b>{nomDeLOuvrage(ouvrage.recipeName, ouvrage.label)}</b>
              <small>{dimensionsEcrites(recettes.get(ouvrage.recipeId), ouvrage.geometry, isPt)}</small>
            </span>
            <BoutonsDOuvrage ouvrage={ouvrage} {...gestes} />
          </span>
        )
      })}
    </div>
  )
}
