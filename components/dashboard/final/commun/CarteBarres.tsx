'use client'

import { useRef, type CSSProperties, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Carte } from './Carte'
import { classes, couperUnMotLong } from './classes'
import { Tuile, type TeinteTuile } from './Etiquettes'
import { animer, glisser } from './mouvement'
import { useEntree } from './useEntree'
import { useMiseEnAvant } from './useMiseEnAvant'

export interface BarreDeCarte {
  cle: string
  icone: LucideIcon
  teinte: TeinteTuile
  /** Couleur de la barre quand elle vient des données : celle d'un chantier. */
  couleur?: string
  libelle: string
  precision: ReactNode
  /** À droite du nom : montant, date ou pourcentage. */
  texte: ReactNode
  valeur: number
}

interface CarteBarresProps {
  titre: string
  sousTitre?: string
  /** Ce que comptent les barres, à droite d'un titre simple : la carte est sœur d'autres cartes sans sous-titre. */
  precision?: string
  barres: readonly BarreDeCarte[]
  /** Les valeurs sont des pourcentages : la barre pleine vaut 100. Sinon, elle vaut la plus grande valeur. */
  surCent?: boolean
  /** Pourcentages encore, mais la barre pleine vaut ce nombre : des marges ne vont jamais jusqu'à 100. */
  maximum?: number
}

const enCouleur = (couleur?: string): (CSSProperties & { '--ts': string }) | undefined => (couleur ? { '--ts': couleur } : undefined)

/** Entrée des barres d'une carte `.es-bh`, ligne après ligne. */
export function entrerBarres(liste: HTMLElement, retard: number): void {
  Array.from(liste.children).forEach((ligne, i) => {
    glisser(ligne.querySelector('.bh-t'), retard + i * 60, -10)
    animer(ligne.querySelector('.bh-b i'), [{ transform: 'scaleX(0)' }, { transform: 'none' }], { delay: retard + 80 + i * 60, duration: 850 })
  })
}

/** Carte d'une liste chiffrée : une barre horizontale par élément. */
export function CarteBarres({ titre, sousTitre = '', precision, barres, surCent = false, maximum: fixe }: Readonly<CarteBarresProps>) {
  const liste = useRef<HTMLUListElement>(null)
  useEntree(liste, entrerBarres)
  const { cible, gestes } = useMiseEnAvant()
  const plein = fixe ?? (surCent ? 100 : Math.max(...barres.map(({ valeur }) => valeur), 1))
  const enTete = precision === undefined ? { fort: true, sousTitre } : { droite: <span className="cap">{precision}</span> }
  return (
    <Carte titre={titre} {...enTete} className={classes('es-bh', (surCent || fixe !== undefined) && 'cem', cible !== null && 'hov')}>
      <ul className="bh" ref={liste}>
        {barres.map(({ cle, icone, teinte, couleur, libelle, precision: detail, texte, valeur }) => (
          <li key={cle} className={classes(`tom-${teinte}`, cible === cle && 'ax-h')} style={enCouleur(couleur)} {...gestes(cle)}>
            <div className="bh-t">
              <Tuile icone={icone} teinte={teinte} />
              <span><b style={couperUnMotLong(libelle)}>{libelle}</b><small>{detail}</small></span>
              <strong>{texte}</strong>
            </div>
            <div className="bh-b"><i style={{ width: `${Math.max(1.5, (valeur / plein) * 100).toFixed(1)}%` }} /></div>
          </li>
        ))}
      </ul>
    </Carte>
  )
}
