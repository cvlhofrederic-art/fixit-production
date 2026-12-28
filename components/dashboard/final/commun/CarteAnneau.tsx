'use client'

import { useRef } from 'react'
import { Carte } from './Carte'
import { classes } from './classes'
import { INSECABLE, nombre } from './formats'
import { animer, compter, glisser, SYMETRIQUE } from './mouvement'
import { useEntree } from './useEntree'
import { useMiseEnAvant } from './useMiseEnAvant'

export interface PartDAnneau {
  cle: string
  libelle: string
  /** La valeur en toutes lettres : « 1 234 € », « 3 prestations ». */
  texte: string
  couleur: string
  valeur: number
}

interface CarteAnneauProps {
  titre: string
  /** Titre simple, à côté d'autres cartes sans sous-titre. */
  simple?: boolean
  parts: readonly PartDAnneau[]
  /** Au centre, d'un seul tenant : il compte à l'arrivée. */
  total: string
  legende: string
}

const TOUR = 2 * Math.PI * 46
/** Vide entre deux segments. */
const ECART = 2.4

/** Longueur et départ de chaque segment, dans l'ordre des aiguilles d'une montre. */
function segments(parts: readonly PartDAnneau[], total: number): { trait: string; depart: string }[] {
  const ecart = parts.length > 1 ? ECART : 0
  let parcouru = 0
  return parts.map(({ valeur }) => {
    const longueur = (valeur / total) * TOUR
    const depart = -parcouru
    parcouru += longueur
    return { trait: `${Math.max(0.6, longueur - ecart).toFixed(2)} ${TOUR.toFixed(2)}`, depart: depart.toFixed(2) }
  })
}

function entrer(anneau: HTMLElement, retard: number): void {
  anneau.querySelectorAll('.sg').forEach((segment, i) => {
    const trait = segment.getAttribute('stroke-dasharray') ?? ''
    animer(segment, [{ strokeDasharray: `0 ${TOUR.toFixed(2)}` }, { strokeDasharray: trait }], { delay: retard + i * 90, duration: 800, easing: SYMETRIQUE })
  })
  compter(anneau.querySelector('.anel-c b'), retard, 1000)
  anneau.querySelectorAll('li').forEach((ligne, i) => glisser(ligne, retard + 160 + i * 60, 10))
}

/** Carte d'une répartition : un anneau, son total au centre et sa légende. */
export function CarteAnneau({ titre, simple = false, parts, total, legende }: Readonly<CarteAnneauProps>) {
  const anneau = useRef<HTMLDivElement>(null)
  useEntree(anneau, entrer)
  const { cible, gestes } = useMiseEnAvant()
  const ensemble = parts.reduce((s, { valeur }) => s + valeur, 0) || 1
  const traits = segments(parts, ensemble)
  const enAvant = (cle: string) => cible === cle && 'ax-h'
  return (
    <Carte titre={titre} {...(!simple && { fort: true, sousTitre: '' })} className={classes('es-an', cible !== null && 'hov')}>
      <div className="anel" ref={anneau}>
        <div className="anel-g">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle className="bg" cx="60" cy="60" r="46" />
            <g transform="rotate(-90 60 60)">
              {parts.map(({ cle, couleur }, i) => (
                <circle
                  key={cle} className={classes('sg', enAvant(cle))} data-k={i} {...gestes(cle)}
                  cx="60" cy="60" r="46" stroke={couleur} strokeDasharray={traits[i].trait} strokeDashoffset={traits[i].depart}
                />
              ))}
            </g>
          </svg>
          <div className="anel-c"><b>{total}</b><small>{legende}</small></div>
        </div>
        <ul>
          {parts.map(({ cle, libelle, texte, couleur, valeur }, i) => (
            <li key={cle} className={classes(enAvant(cle))} data-k={i} {...gestes(cle)}>
              <i style={{ background: couleur }} />
              <span>{libelle}</span><b>{texte}</b><em>{nombre((valeur / ensemble) * 100)}{INSECABLE}%</em>
            </li>
          ))}
        </ul>
      </div>
    </Carte>
  )
}
