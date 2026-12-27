'use client'

import { useEffect, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode, type SyntheticEvent } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useBulle, type ContenuBulle, type FicheBulle } from './Bulle'
import { classes } from './classes'
import { LienEcran, type Aller } from './EcranFinal'
import { LARGEUR_TELEPHONE } from './largeurs'
import MiniGraphique, { type DonneesMiniGraphique, type Teinte } from './MiniGraphique'
import { mesurerAvecTexteFinal } from './mouvement'

/** Couleur de la pastille ronde : jaune, bon, à surveiller, mauvais, information, neutre. */
export type TonIndicateur = 'y' | 'ok' | 'warn' | 'bad' | 'info' | 'n'

/** Barre de 0 à 100 % : verte, orange ou rouge selon le ton de l'indicateur. */
const COULEURS_DES_JAUGES: Readonly<Partial<Record<TonIndicateur, string>>> = { ok: 'av-g', warn: 'av-o', bad: 'av-r' }

/** Le mini graphique prend la couleur de la pastille de sa carte. */
const TEINTES: Readonly<Record<TonIndicateur, Teinte>> = { y: 'y', ok: 'g', warn: 'a', bad: 'r', info: 'b', n: 'y' }

type IndicateurProps = {
  icone: LucideIcon
  ton?: TonIndicateur
  libelle: string
  valeur: ReactNode
  /** Donnée absente : valeur grisée, pastille neutre. */
  absent?: boolean
  /** À droite de la valeur : écart avec le mois d'avant, étiquette, « /12 ». */
  complement?: ReactNode
  legende?: ReactNode
  graphique?: DonneesMiniGraphique | null
  /** Barre remplie de ce pourcentage, à la place d'un mini graphique. */
  jauge?: number
} & (
  /** La carte entière ouvre un écran : elle ne contient pas d'autre bouton. */
  | { lien: { vers: string; aller: Aller }; fiches?: undefined; contenuDe?: undefined }
  | {
    lien?: undefined
    /** Ce que l'indicateur compte (rendez-vous, chantiers…) : la pastille et la valeur l'ouvrent dans une bulle, fiche après fiche. */
    fiches?: readonly FicheBulle[]
    /** Bulle d'un élément du mini graphique, s'il a un nom (`ouvre`). */
    contenuDe?: (rang: number) => ContenuBulle | undefined
  }
)

/** Ce que montre un indicateur, sans son nom ni son icône : chaque écran le calcule. */
export type Chiffres = Pick<IndicateurProps, 'ton' | 'valeur' | 'absent' | 'complement' | 'legende' | 'graphique' | 'jauge'>

/** Un indicateur : pastille, libellé, valeur, légende et mini graphique. */
export function Indicateur({
  icone: Icone, ton = 'y', libelle, valeur, absent = false, complement, legende, graphique, jauge, lien, fiches, contenuDe,
}: Readonly<IndicateurProps>) {
  const { ouverte, ouvrir, bulle } = useBulle<number | 'pastille' | 'valeur'>((partie) => {
    if (typeof partie === 'number') return contenuDe?.(partie)
    return fiches && { fiches, titre: libelle }
  })
  const couleur = absent ? 'n' : ton
  const attributsDe = (partie: 'pastille' | 'valeur', classe?: string): HTMLAttributes<HTMLElement> => {
    if (!fiches?.length) return { className: classe }
    const montrer = (e: SyntheticEvent<HTMLElement>) => ouvrir(partie, e.currentTarget)
    return {
      className: classes(classe, 'ax-abre', ouverte === partie && 'ax-bo'),
      role: 'button', tabIndex: 0, 'aria-haspopup': 'dialog', 'aria-expanded': ouverte === partie,
      'aria-label': partie === 'pastille' ? libelle : undefined,
      onClick: montrer,
      onKeyDown: (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        montrer(e)
      },
    }
  }
  const contenu = (
    <>
      <span {...attributsDe('pastille', `kpi-ic k-${couleur}`)}><Icone className="i" aria-hidden="true" /></span>
      <span className="kpi-l">{libelle}</span>
      <span className="kpi-v"><b {...attributsDe('valeur', absent ? 'muted' : undefined)}>{valeur}</b>{complement}</span>
      {legende && <span className="cap">{legende}</span>}
      {jauge !== undefined && (
        <div className={classes('kpi-bar', COULEURS_DES_JAUGES[couleur])}><div className="meter-w"><div className="meter"><i style={{ width: `${Math.min(100, Math.max(0, jauge))}%` }} /></div></div></div>
      )}
      {graphique && (
        <MiniGraphique
          donnees={graphique} teinte={TEINTES[couleur]} ouverte={typeof ouverte === 'number' ? ouverte : undefined}
          onOuvrir={contenuDe && ouvrir}
        />
      )}
    </>
  )
  if (lien) return <LienEcran className="card kpi ax" vers={lien.vers} aller={lien.aller}>{contenu}</LienEcran>
  return <><article className="card kpi ax">{contenu}</article>{bulle}</>
}

/** Libellés sur une ou deux lignes : dans une même rangée à l'écran, les valeurs restent alignées. */
function alignerLibelles(rangee: HTMLElement): void {
  const cartes = Array.from(rangee.querySelectorAll<HTMLElement>(':scope>.kpi'))
  const libelles = cartes.map((carte) => carte.querySelector<HTMLElement>('.kpi-l'))
  libelles.forEach((libelle) => { if (libelle) libelle.style.minHeight = '' })
  const parRangee = new Map<number, HTMLElement[]>()
  cartes.forEach((carte, i) => {
    const libelle = libelles[i]
    // `offsetTop` ignore le décalage d'une carte qui entre ou que l'on survole.
    if (libelle) parRangee.set(carte.offsetTop, [...(parRangee.get(carte.offsetTop) ?? []), libelle])
  })
  // Au téléphone, la valeur passe sous la pastille ronde.
  const plancher = window.innerWidth <= LARGEUR_TELEPHONE ? 32 : 0
  for (const groupe of parRangee.values()) {
    const hauteur = Math.max(plancher, ...groupe.map((libelle) => libelle.offsetHeight))
    groupe.forEach((libelle) => { libelle.style.minHeight = `${hauteur}px` })
  }
}

/** Une même taille pour toutes les valeurs, réduite si la plus longue ne tient pas dans sa carte. */
function ajusterValeurs(rangee: HTMLElement): void {
  const valeurs = Array.from(rangee.querySelectorAll<HTMLElement>('.kpi-v>b'))
  valeurs.forEach((valeur) => { valeur.style.fontSize = '' })
  const place = Math.min(1, ...valeurs.map((valeur) => mesurerAvecTexteFinal(valeur, () => {
    const largeur = valeur.scrollWidth || valeur.offsetWidth
    return largeur ? (valeur.parentElement?.clientWidth ?? largeur) / largeur : 1
  })))
  if (place >= 1) return
  const tailles = valeurs.map((valeur) => Number.parseFloat(getComputedStyle(valeur).fontSize))
  valeurs.forEach((valeur, i) => { valeur.style.fontSize = `${Math.max(17, Math.floor(tailles[i] * place * 2) / 2)}px` })
}

function mettreEnPage(rangee: HTMLElement): void {
  if (!rangee.isConnected) return
  alignerLibelles(rangee)
  ajusterValeurs(rangee)
}

interface RangeeIndicateursProps {
  libelle: string
  /** `rg` : présentation des écrans de liste, plus basse. `cb-k3` : trois indicateurs, l'un sous l'autre sur un écran étroit. */
  classe?: 'rg' | 'cb-k3'
  children: ReactNode
}

/** Rangée d'indicateurs : quatre par ligne, deux sur un écran étroit et au téléphone. */
export function RangeeIndicateurs({ libelle, classe, children }: Readonly<RangeeIndicateursProps>) {
  const rangee = useRef<HTMLElement>(null)
  useLayoutEffect(() => { if (rangee.current) mettreEnPage(rangee.current) })
  // La police arrive après le premier affichage, ou la largeur change (fenêtre, menu replié) : on reprend les mesures.
  useEffect(() => {
    const element = rangee.current
    if (!element) return
    let minuteur: ReturnType<typeof setTimeout> | undefined
    const reprendre = () => {
      clearTimeout(minuteur)
      minuteur = setTimeout(() => mettreEnPage(element), 90)
    }
    const polices = document.fonts as FontFaceSet | undefined
    void polices?.ready.then(reprendre)
    polices?.addEventListener('loadingdone', reprendre)
    window.addEventListener('resize', reprendre)
    let largeur = element.clientWidth
    const observateur = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      if (element.clientWidth === largeur) return
      largeur = element.clientWidth
      mettreEnPage(element)
    }) : null
    observateur?.observe(element)
    return () => {
      clearTimeout(minuteur)
      polices?.removeEventListener('loadingdone', reprendre)
      window.removeEventListener('resize', reprendre)
      observateur?.disconnect()
    }
  }, [])
  return <section className={classes('kpis', classe)} aria-label={libelle} ref={rangee}>{children}</section>
}
