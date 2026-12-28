'use client'

import { useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { classes } from './classes'
import { ecartSigne, euros, evolution, INSECABLE, moisEtAnnee, nomDuMois } from './formats'
import { useInfobulleACote } from './infobulle'
import { animer, monter } from './mouvement'
import { placeDans } from './pastille'
import { useSurvol } from './survol'
import { useEntree } from './useEntree'

/** Ce que dit l'infobulle d'une colonne : ses montants, puis une dernière ligne : un écart, vert ou rouge, ou un total (`bon` absent). */
export interface DetailDeColonne {
  titre: string
  lignes: readonly { couleur: string; libelle: string; valeur: string }[]
  bilan?: { libelle: string; valeur: string; bon?: boolean } | null
}

interface ColonnesProps {
  /** Ce que montre le graphique, dit par un lecteur d'écran. */
  libelle: string
  nombre: number
  /** Rang du mois en cours, lu tant qu'aucune colonne n'est montrée. */
  enCours: number
  detail: (rang: number) => DetailDeColonne
  /** Ouvre la fiche d'une colonne : un clic sur son nom (`.ax-abre`), ou Entrée quand le clavier la montre. */
  onOuvrir?: (rang: number, ancre: HTMLElement) => void
  /** Choisit une colonne (un mois) : un clic, ou Entrée quand le clavier la montre. */
  onChoisir?: (rang: number) => void
  /** Distance de l'infobulle au haut du graphique. */
  haut?: number
  className: string
  /** Dessine les colonnes ; `classeDe` donne à chacune ses classes, à ajouter aux siennes. */
  children: (classeDe: (rang: number) => string | undefined) => ReactNode
}

const TONS_DU_BILAN = new Map<boolean | undefined, string>([[true, 'up'], [false, 'dn']])
const DEBORD = { gauche: 14, droite: 6 }
const colonnesDe = (graphique: HTMLElement): HTMLElement[] => Array.from(graphique.querySelectorAll<HTMLElement>('.ax-cc'))

/** Le détail d'une colonne en une phrase : « Décembre 2026, Encaissé 7 000 €, vs mois précédent +75,0 % ». */
const enPhrase = ({ titre, lignes, bilan }: DetailDeColonne): string =>
  [titre, ...[...lignes, ...(bilan ? [bilan] : [])].map(({ libelle, valeur }) => `${libelle} ${valeur}`)].join(', ')

/** Colonne dont le milieu est le plus près du pointeur. */
function plusProche(colonnes: readonly HTMLElement[], x: number): number {
  const distances = colonnes.map((colonne) => {
    const { left, right } = colonne.getBoundingClientRect()
    return Math.abs((left + right) / 2 - x)
  })
  return distances.indexOf(Math.min(...distances))
}

/** L'écran glisse juste assez pour montrer le nom, sous des barres parfois plus hautes que lui : la fiche s'y accroche. */
function montrerLeNom(nom: HTMLElement): void {
  const zone = nom.closest('.v5-ct')
  if (!zone) return
  const cache = nom.getBoundingClientRect().bottom - zone.getBoundingClientRect().bottom
  if (cache > 0) zone.scrollTop += cache + 8
}

/** Les barres montent l'une après l'autre, puis le montant du mois en cours apparaît. */
function entrer(graphique: HTMLElement, retard: number): void {
  const colonnes = colonnesDe(graphique)
  const pas = Math.min(65, 620 / colonnes.length)
  colonnes.forEach((colonne, i) => colonne.querySelectorAll('.bar,.rn-bars i').forEach((barre, j) => monter(barre, retard + i * pas + j * 60)))
  animer(graphique.querySelector('.colm.cur .bar em'), [{ opacity: 0 }, { opacity: 1 }], { delay: retard + colonnes.length * pas + 420, duration: 320 })
}

/**
 * Graphique en colonnes : celle que montrent la souris, le doigt ou le clavier se détache, avec son infobulle. Pour un
 * lecteur d'écran, c'est un curseur qui va d'une colonne à l'autre.
 */
export function Colonnes({ libelle, nombre, enCours, detail, onOuvrir, onChoisir, haut = 0, className, children }: Readonly<ColonnesProps>) {
  const graphique = useRef<HTMLDivElement>(null)
  const { rang, visible, cacher, auClavier, gestes } = useSurvol(nombre, (e) => plusProche(colonnesDe(e.currentTarget), e.clientX))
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
  const ouvrir = (choisi: number) => {
    const nom = graphique.current && colonnesDe(graphique.current)[choisi]?.querySelector<HTMLElement>('.ax-abre')
    if (!nom || !onOuvrir) return
    montrerLeNom(nom)
    onOuvrir(choisi, nom)
  }
  const auClic = (e: MouseEvent<HTMLElement>) => {
    if (onChoisir) { onChoisir(plusProche(colonnesDe(e.currentTarget), e.clientX)); return }
    const nom = e.target instanceof Element ? e.target.closest('.ax-abre') : null
    if (nom) ouvrir(colonnesDe(e.currentTarget).findIndex((colonne) => colonne.contains(nom)))
  }
  const surTouche = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' && visible && !e.repeat) (onChoisir ?? ouvrir)(rang)
    auClavier(e)
  }
  const montre = rang >= 0 && rang < nombre ? detail(rang) : null
  return (
    <div
      className={classes(className, 'ax-cg', visible && 'hov')} tabIndex={0} role="slider" aria-label={libelle} ref={graphique}
      aria-valuemin={1} aria-valuemax={nombre} aria-valuenow={(montre ? rang : enCours) + 1} aria-valuetext={enPhrase(montre ?? detail(enCours))}
      {...gestes} onBlur={cacher} onClick={onChoisir || onOuvrir ? auClic : undefined} onKeyDown={surTouche}
    >
      {children((i) => classes('ax-cc', visible && rang === i && 'ax-h'))}
      <div className={classes('ax-tip', visible && 'on')} aria-hidden="true" ref={infobulle}>
        {montre && (
          <>
            <b className="m">{montre.titre}</b>
            {montre.lignes.map(({ couleur, libelle, valeur }) => (
              <p key={libelle}><i className="ax-sw" style={{ background: couleur }} /><span>{libelle}</span><b>{valeur}</b></p>
            ))}
            {montre.bilan && <p className={classes('d', TONS_DU_BILAN.get(montre.bilan.bon))}><span>{montre.bilan.libelle}</span><b>{montre.bilan.valeur}</b></p>}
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
