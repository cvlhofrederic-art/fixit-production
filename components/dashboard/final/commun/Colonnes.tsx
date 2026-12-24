'use client'

import { useRef, type FocusEvent, type HTMLAttributes, type ReactNode } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { classes } from './classes'
import { ecartSigne, euros, evolution, INSECABLE, moisEtAnnee, nomDuMois } from './formats'
import { useInfobulleACote } from './infobulle'
import { animer, monter } from './mouvement'
import { placeDans } from './pastille'
import { useSurvol } from './survol'
import { useEntree } from './useEntree'

/** Ce que dit l'infobulle d'une colonne : ses montants, puis une dernière ligne, verte ou rouge. */
export interface DetailDeColonne {
  titre: string
  lignes: readonly { couleur: string; libelle: string; valeur: string }[]
  bilan?: { libelle: string; valeur: string; bon: boolean } | null
}

interface ColonnesProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  nombre: number
  detail: (rang: number) => DetailDeColonne
  /** Distance de l'infobulle au haut du graphique. */
  haut?: number
  /** Dessine les colonnes ; `classeDe` donne à chacune ses classes, à ajouter aux siennes. */
  children: (classeDe: (rang: number) => string | undefined) => ReactNode
}

const DEBORD = { gauche: 14, droite: 6 }
const colonnesDe = (graphique: HTMLElement): HTMLElement[] => Array.from(graphique.querySelectorAll<HTMLElement>('.ax-cc'))

/** Colonne dont le milieu est le plus près du pointeur. */
function plusProche(colonnes: readonly HTMLElement[], x: number): number {
  const distances = colonnes.map((colonne) => {
    const { left, right } = colonne.getBoundingClientRect()
    return Math.abs((left + right) / 2 - x)
  })
  return distances.indexOf(Math.min(...distances))
}

/** Les barres montent l'une après l'autre, puis le montant du mois en cours apparaît. */
function entrer(graphique: HTMLElement, retard: number): void {
  const colonnes = colonnesDe(graphique)
  const pas = Math.min(65, 620 / colonnes.length)
  colonnes.forEach((colonne, i) => colonne.querySelectorAll('.bar,.rn-bars i').forEach((barre, j) => monter(barre, retard + i * pas + j * 60)))
  animer(graphique.querySelector('.colm.cur .bar em'), [{ opacity: 0 }, { opacity: 1 }], { delay: retard + colonnes.length * pas + 420, duration: 320 })
}

/** Graphique en colonnes : celle que montrent la souris, le doigt ou le clavier se détache, avec son infobulle. */
export function Colonnes({ nombre, detail, haut = 0, className, children, ...zone }: Readonly<ColonnesProps>) {
  const graphique = useRef<HTMLDivElement>(null)
  const { rang, visible, montrer, cacher, auClavier, gestes } = useSurvol(nombre, (e) => plusProche(colonnesDe(e.currentTarget), e.clientX))
  useEntree(graphique, entrer)
  const infobulle = useInfobulleACote({
    visible, debord: DEBORD, haut,
    mesurer: () => {
      const element = graphique.current
      const colonne = element ? colonnesDe(element)[rang] : undefined
      if (!element || !colonne) return null
      const { left, width } = placeDans(element, colonne)
      return { gauche: left, droite: left + width, largeur: element.clientWidth }
    },
  })
  const auFocus = (e: FocusEvent<HTMLElement>) => {
    const choisie = colonnesDe(e.currentTarget).findIndex((colonne) => colonne === e.target)
    if (choisie >= 0) montrer(choisie)
  }
  const montre = rang >= 0 && rang < nombre ? detail(rang) : null
  return (
    <div
      {...zone} {...gestes} onFocus={auFocus} onBlur={cacher} onKeyDown={auClavier}
      className={classes(className, 'ax-cg', visible && 'hov')} ref={graphique}
    >
      {children((i) => classes('ax-cc', visible && rang === i && 'ax-h'))}
      <div className={classes('ax-tip', visible && 'on')} role="status" ref={infobulle}>
        {montre && (
          <>
            <b className="m">{montre.titre}</b>
            {montre.lignes.map(({ couleur, libelle, valeur }) => (
              <p key={libelle}><i className="ax-sw" style={{ background: couleur }} /><span>{libelle}</span><b>{valeur}</b></p>
            ))}
            {montre.bilan && <p className={montre.bilan.bon ? 'd up' : 'd dn'}><span>{montre.bilan.libelle}</span><b>{montre.bilan.valeur}</b></p>}
          </>
        )}
      </div>
    </div>
  )
}

/** Une valeur par mois : un nom, une couleur. */
interface Serie {
  mois: readonly Date[]
  valeurs: readonly number[]
  libelle: string
  couleur: string
}

/** Montant du mois et son écart avec le mois d'avant. */
export function detailDuMois({ mois, valeurs, libelle, couleur }: Serie, rang: number, isPt: boolean): DetailDeColonne {
  const ecart = rang > 0 ? evolution(valeurs[rang], valeurs[rang - 1]) : null
  return {
    titre: moisEtAnnee(mois[rang], isPt),
    lignes: [{ couleur, libelle, valeur: euros(valeurs[rang]) }],
    bilan: ecart === null ? null : { libelle: isPt ? 'face ao mês anterior' : 'vs mois précédent', valeur: `${ecartSigne(ecart)}${INSECABLE}%`, bon: ecart >= 0 },
  }
}

/** Les mêmes chiffres, pour un lecteur d'écran. */
export function TableauDesMois({ titre, mois, valeurs, libelle }: Readonly<Omit<Serie, 'couleur'> & { titre: string }>) {
  const isPt = useLocale() === 'pt'
  return (
    <div className="ax-sr">
      <table>
        <caption>{titre}</caption>
        <thead><tr><th>{isPt ? 'Mês' : 'Mois'}</th><th>{libelle}</th></tr></thead>
        <tbody>{mois.map((m, i) => <tr key={m.getTime()}><td>{nomDuMois(m, isPt)} {m.getFullYear()}</td><td>{euros(valeurs[i])}</td></tr>)}</tbody>
      </table>
    </div>
  )
}
