'use client'

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLocale } from '@/lib/i18n/context'
import { classes, COUPER } from './classes'
import { jourCourt, jourMois, nomDuMois } from './formats'
import { enStyle, estUnWeekEnd, jourDecale, numeroDeSemaine, placeDans, type Echelle, type PeriodeChomee } from './echelle'
import { ZoneQuiDefile } from './ZoneQuiDefile'

/** Couleur d'un élément de la frise, dans la variable que lit la feuille. */
export const couleur = (valeur: string): CSSProperties & { '--c': string } => ({ '--c': valeur })

/** Écart entre l'infobulle et l'élément qu'elle décrit. */
const ECART = 10
/** Entre l'infobulle et le bord de l'écran. */
const MARGE = 8
/** Au clavier, l'infobulle vise le milieu de ce début de barre : celui d'une longue barre serait loin de son nom. */
const DEBUT_DE_BARRE = 80

interface FriseProps {
  /** Nom de la frise, lu quand le clavier entre dedans pour la faire défiler. */
  libelle: string
  /** `um` : un seul sujet, lignes plus hautes. Avec elle, `dd` : jours nommés ; `s2`, `s4` : une semaine sur deux ou quatre. */
  classe?: string
  /** Titre de la colonne des noms. */
  colonne: string
  enTete: ReactNode
  /** Derrière les lignes : séparations et jours chômés. */
  fond: ReactNode
  /** Trait rouge « Aujourd'hui », en pourcentage de la frise ; absent si la période ne contient pas ce jour. */
  maintenant?: number
  /** Infobulle d'une barre, d'après sa `cle`. */
  bulleDe: (cle: string) => ReactNode
  /** Sous les lignes, dans la zone qui défile. */
  suite?: ReactNode
  /** Des `LigneDeFrise`. */
  children: ReactNode
}

interface Survol { ancre: HTMLElement; cle: string; x?: number }

/** Planning en frise : les noms à gauche, qui restent en place, et les barres sur l'échelle du temps. */
export function Frise({ libelle, classe, colonne, enTete, fond, maintenant, bulleDe, suite, children }: Readonly<FriseProps>) {
  const isPt = useLocale() === 'pt'
  const [survol, setSurvol] = useState<Survol>()
  const cacher = () => setSurvol(undefined)
  const montrer = (e: SyntheticEvent, x?: number) => {
    const ancre = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-pg]') : null
    setSurvol(ancre ? { ancre, cle: ancre.dataset.pg ?? '', x } : undefined)
  }
  const contenu = survol && bulleDe(survol.cle)
  return (
    <ZoneQuiDefile classe="pg-sc" libelle={libelle}>
      <div
        className={classes('pg', classe)} role="presentation"
        onMouseOver={(e: MouseEvent) => montrer(e, e.clientX)} onMouseLeave={cacher} onFocus={(e) => montrer(e)} onBlur={cacher}
      >
        <div className="pg-r pg-h"><div className="pg-l">{colonne}</div><div className="pg-t"><div className="pg-mh">{enTete}</div></div></div>
        <div className="pg-ov bk" aria-hidden="true">{fond}</div>
        {children}
        {maintenant !== undefined && (
          <div className="pg-ov fr" aria-hidden="true">
            <span className="pg-now" style={{ left: enStyle(maintenant) }}><em>{isPt ? 'Hoje' : "Aujourd'hui"}</em></span>
          </div>
        )}
      </div>
      {suite}
      {survol && contenu && <InfobulleDeFrise ancre={survol.ancre} x={survol.x} cacher={cacher}>{contenu}</InfobulleDeFrise>}
    </ZoneQuiDefile>
  )
}

/** Au-dessus de la barre, sous le pointeur ; en dessous si la place manque, et jamais hors de l'écran. */
function InfobulleDeFrise({ ancre, x, cacher, children }: Readonly<Omit<Survol, 'cle'> & { cacher: () => void; children: ReactNode }>) {
  const bulle = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = bulle.current
    if (!element) return
    const { left, top, bottom, width } = ancre.getBoundingClientRect()
    const milieu = x ?? left + Math.min(width, DEBUT_DE_BARRE) / 2
    const gauche = Math.min(window.innerWidth - element.offsetWidth - MARGE, milieu - element.offsetWidth / 2)
    const auDessus = top - element.offsetHeight - ECART
    element.style.left = `${Math.round(Math.max(MARGE, gauche))}px`
    element.style.top = `${Math.round(auDessus < MARGE ? bottom + ECART : auDessus)}px`
  })
  // La barre se déplace sous l'infobulle : elle ne décrirait plus rien.
  useEffect(() => {
    document.addEventListener('scroll', cacher, true)
    return () => document.removeEventListener('scroll', cacher, true)
  })
  return createPortal(<div className="vfx"><div className="pg-tip" role="tooltip" ref={bulle} style={COUPER}>{children}</div></div>, document.body)
}

interface LigneDeFriseProps {
  /** `pg-ro` : le sujet (un chantier) ; `pg-rt` : ce qu'il contient (une tâche). */
  classe: string
  nom: ReactNode
  /** Le nom devient un bouton : ce qu'il fait, et le nom que lit un lecteur d'écran. */
  ouvrir?: { libelle: string; onClick: () => void }
  /** Des `Barre` et ce qui les suit. */
  children: ReactNode
}

export function LigneDeFrise({ classe, nom, ouvrir, children }: Readonly<LigneDeFriseProps>) {
  return (
    <div className={`pg-r ${classe}`}>
      {/* data-pg-um : la feuille y lit que le nom s'ouvre. */}
      {ouvrir ? <button type="button" className="pg-l" data-pg-um="" aria-label={ouvrir.libelle} onClick={ouvrir.onClick}>{nom}</button> : <div className="pg-l">{nom}</div>}
      <div className="pg-t">{children}</div>
    </div>
  )
}

interface BarreProps {
  classe: 'pg-bo' | 'pg-bt'
  /** Ce que l'infobulle de la frise décrit. */
  cle: string
  echelle: Echelle
  debut: Date
  /** Dernier jour compris. */
  fin: Date
  teinte: string
  /** Part remplie, en pourcentage ; sans elle, la barre est pleine. */
  part?: number
  /** Ce que montre la barre, pour qui ne la voit pas. */
  libelle: string
}

/** Une période sur la frise. Bouton : au doigt, sans survol, un appui montre l'infobulle ; au clavier, elle suit le focus. */
export function Barre({ classe, cle, echelle, debut, fin, teinte, part, libelle }: Readonly<BarreProps>) {
  const depart = placeDans(echelle, debut)
  const arrivee = placeDans(echelle, jourDecale(fin, 1))
  return (
    <button
      type="button" className={classe} data-pg={cle} aria-label={libelle}
      style={{ left: enStyle(depart), width: enStyle(Math.max(0, arrivee - depart)), ...couleur(teinte) }}
    >
      {part !== undefined && <i style={{ width: enStyle(part) }} />}
    </button>
  )
}

// ── Échelles ─────────────────────────────────────────────────────────────────

const memeMois = (a: Date, b: Date): boolean => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()

/** Les mois, larges de leur nombre de jours ; l'année s'écrit sous le premier, puis à chaque janvier. */
export function EnTeteDesMois({ mois, aujourdhui }: Readonly<{ mois: readonly Date[]; aujourdhui: Date }>) {
  const isPt = useLocale() === 'pt'
  return mois.map((date, i) => (
    <span
      key={date.getTime()} className={memeMois(date, aujourdhui) ? 'cur' : undefined}
      style={{ flexGrow: new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate() }}
    >
      {nomDuMois(date, isPt)}{(i === 0 || date.getMonth() === 0) && <small>{date.getFullYear()}</small>}
    </span>
  ))
}

const SEPT_JOURS = [0, 1, 2, 3, 4, 5, 6]

/** Les semaines : leur numéro, leur lundi et, s'il y a la place, l'initiale de chaque jour. */
export function EnTeteDesSemaines({ semaines, aujourdhui, jours }: Readonly<{ semaines: readonly Date[]; aujourdhui: Date; jours: boolean }>) {
  const isPt = useLocale() === 'pt'
  return semaines.map((lundi) => {
    const enCours = aujourdhui >= lundi && aujourdhui < jourDecale(lundi, SEPT_JOURS.length)
    return (
      <span key={lundi.getTime()} className={enCours ? 'cur' : undefined}>
        <b>{`S${numeroDeSemaine(lundi)}`}</b><small>{jourMois(lundi)}</small>
        {jours && (
          <em aria-hidden="true">
            {SEPT_JOURS.map((i) => jourDecale(lundi, i)).map((jour) => (
              <i key={jour.getTime()} className={estUnWeekEnd(jour) ? 'f' : undefined}>{jourCourt(jour, isPt).charAt(0)}</i>
            ))}
          </em>
        )}
      </span>
    )
  })
}

interface FondDeFriseProps {
  echelle: Echelle
  /** Débuts de mois ou de semaine : un trait devant chacun, sauf le premier. */
  separations: readonly Date[]
  /** Jours chômés, grisés, ou hachurés s'ils sont fériés. */
  chomes?: readonly PeriodeChomee[]
}

export function FondDeFrise({ echelle, separations, chomes = [] }: Readonly<FondDeFriseProps>) {
  return (
    <>
      {separations.slice(1).map((date) => <i key={date.getTime()} style={{ left: enStyle(placeDans(echelle, date)) }} />)}
      {chomes.map(({ debut, jours, ferie }) => (
        <s
          key={debut.getTime()} className={ferie ? 'fe' : undefined}
          style={{ left: enStyle(placeDans(echelle, debut)), width: enStyle((jours / echelle.jours) * 100) }}
        />
      ))}
    </>
  )
}
