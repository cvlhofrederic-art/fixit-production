'use client'

import {
  useEffect, useId, useLayoutEffect, useRef,
  type CSSProperties, type HTMLAttributes, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject,
} from 'react'
import { classes } from './classes'
import { animer, RESSORT, SYMETRIQUE } from './mouvement'
import { useSurvol } from './survol'
import { COULEURS, courbeMonotone, ETEINT, type PointDeCourbe } from './traces'
import { useEntree } from './useEntree'

/** Teinte d'un mini graphique : jaune, vert, orange, rouge, bleu ou gris. */
export type Teinte = 'y' | 'g' | 'a' | 'r' | 'b' | 'd'

interface Repere {
  /** Classe de couleur de la feuille, sans son préfixe : `y`, `g`, `a`, `r`, `b`, `n`, `yx`, `k0`… */
  couleur?: string
  /** Couleur qui vient des données (couleur d'un agenda, d'une équipe) : elle remplace la classe. */
  teinte?: string
  /** Infobulle au survol ou au toucher. */
  bulle: ReactNode
  /** Nom lu par un lecteur d'écran, et signe que la case s'ouvre au clic. */
  ouvre?: string
}

/**
 * Mini graphique d'un indicateur, toujours calculé sur les données de l'écran :
 * - barres : une valeur par mois, `enCours` met une barre en avant, ou plusieurs (les mois d'un trimestre) ; sans elle,
 *   toutes ont la couleur pleine. `couleurs` donne la sienne à chacune (une famille de matériaux) ;
 * - courbe : un total qui s'accumule ;
 * - graduations : un pourcentage de 0 à `maximum`, avec un repère d'objectif facultatif ;
 * - pastilles : une personne, un chantier ou un document chacune ;
 * - parts : la répartition d'un total ;
 * - cases : des jours ou des heures.
 */
export type DonneesMiniGraphique = { ton?: Teinte } & (
  | { type: 'barres'; valeurs: readonly number[]; enCours?: number | readonly number[]; couleurs?: readonly string[]; bulle: (rang: number) => ReactNode }
  | { type: 'courbe'; valeurs: readonly number[]; minimum?: number; bulle: (rang: number) => ReactNode }
  | { type: 'graduations'; pourcentage: number; maximum?: number; objectif?: number; couleur: keyof typeof COULEURS; bulle: ReactNode }
  | { type: 'pastilles'; elements: readonly Repere[] }
  | { type: 'parts'; elements: readonly (Repere & { valeur: number })[] }
  | { type: 'cases'; elements: readonly (Repere & { texte?: string })[] }
)

const NOMBRE_DE_GRADUATIONS = 40

/** Rien à dessiner : moins de deux mois, aucune pastille, un total nul. */
export function miniGraphiqueVide(donnees: DonneesMiniGraphique): boolean {
  switch (donnees.type) {
    case 'barres':
    case 'courbe':
      return donnees.valeurs.length < 2
    case 'pastilles':
    case 'cases':
      return donnees.elements.length === 0
    case 'parts':
      return !donnees.elements.some(({ valeur }) => valeur > 0)
    case 'graduations':
      return false
  }
}

// ── Survol et infobulle ──────────────────────────────────────────────────────

/** Rang de l'élément le plus proche du pointeur ; `enLargeur` : seule la distance horizontale compte. */
function plusProche(elements: readonly Element[], x: number, y: number, enLargeur: boolean): number {
  let rang = -1
  let distance = Infinity
  elements.forEach((element, i) => {
    const r = element.getBoundingClientRect()
    const dx = Math.max(r.left - x, 0, x - r.right)
    const dy = enLargeur ? 0 : Math.max(r.top - y, 0, y - r.bottom)
    const d = dx * dx + dy * dy
    if (d < distance) { distance = d; rang = i }
  })
  return rang
}

/** Place l'infobulle au-dessus de `x`, sans dépasser la carte de plus de 8 px ni sortir de l'écran. */
function placerInfobulle(graphique: HTMLElement, infobulle: HTMLElement, x: number): void {
  const largeur = graphique.clientWidth
  const demi = infobulle.offsetWidth / 2
  const gauche = graphique.getBoundingClientRect().left
  const zone = (graphique.closest('.v5-ct') ?? document.documentElement).getBoundingClientRect()
  const voulu = demi * 2 > largeur + 16 ? largeur / 2 : Math.min(largeur + 8 - demi, Math.max(demi - 8, x))
  const depuis = Math.max(0, zone.left) - gauche + 8 + demi
  const jusque = Math.min(window.innerWidth, zone.right) - gauche - 8 - demi
  infobulle.style.left = `${Math.max(depuis, Math.min(jusque, voulu))}px`
}

interface InfobulleProps {
  graphique: RefObject<HTMLElement | null>
  /** Abscisse montrée, en pixels dans le graphique. */
  abscisse: () => number
  visible: boolean
  cacher: () => void
  children: ReactNode
}

/** Bulle posée au-dessus d'un point d'un graphique, dans un cadre en `position: relative`. */
export function Infobulle({ graphique, abscisse, visible, cacher, children }: Readonly<InfobulleProps>) {
  const infobulle = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (visible && graphique.current && infobulle.current) placerInfobulle(graphique.current, infobulle.current, abscisse())
  })
  // Téléphone tourné : sa place n'est plus la bonne, et peut être hors de l'écran.
  useEffect(() => {
    if (!visible) return
    window.addEventListener('resize', cacher)
    return () => window.removeEventListener('resize', cacher)
  }, [visible, cacher])
  return <span className={visible ? 'kx-tip on' : 'kx-tip'} ref={infobulle}>{children}</span>
}

// ── Barres, pastilles, parts et cases ────────────────────────────────────────

interface Ouverture {
  /** Case cliquée ou activée au clavier ; elle sert d'ancre à la bulle. */
  onOuvrir?: (rang: number, ancre: HTMLElement) => void
  /** Case dont la bulle est ouverte. */
  ouverte?: number
}

interface RangeeProps extends Ouverture {
  classe: string
  /** Seule la distance horizontale compte pour trouver la case survolée. */
  enLargeur: boolean
  /** Nom des cases qui s'ouvrent ; vide ailleurs. */
  ouvrables: readonly (string | undefined)[]
  bulle: (rang: number) => ReactNode
  entree: (elements: HTMLElement[], retard: number) => void
  /** Distance entre le bord gauche d'une case et la pointe de son infobulle ; le milieu de la case par défaut. */
  pointe?: number
  rendre: (rang: number, attributs: HTMLAttributes<HTMLElement>, survolee: boolean) => ReactNode
  nombre: number
  apres?: ReactNode
  /** Une autre case est survolée : les parts s'estompent. */
  estompe?: boolean
}

const casesDe = (graphique: HTMLElement): HTMLElement[] => Array.from(graphique.querySelectorAll<HTMLElement>(':scope>.b,:scope>i'))

function Rangee({ classe, enLargeur, ouvrables, bulle, entree, pointe, rendre, nombre, apres, estompe, onOuvrir, ouverte }: Readonly<RangeeProps>) {
  const graphique = useRef<HTMLSpanElement>(null)
  const auDoigt = useRef(false)
  const { rang, visible, cacher, gestes } = useSurvol(nombre, (e) => plusProche(casesDe(e.currentTarget), e.clientX, e.clientY, enLargeur))
  useEntree(graphique, (element, retard) => entree(casesDe(element), retard))

  const seOuvre = (i: number) => !!onOuvrir && !!ouvrables[i]
  const interactif = !!onOuvrir && ouvrables.some(Boolean)
  const ouvrir = (i: number, cases: HTMLElement[]) => {
    const ancre = cases[i]
    if (!ancre) return
    cacher()
    onOuvrir?.(i, ancre)
  }
  // Les cases sont fines : un clic à côté prend la case remplie la plus proche.
  const auClic = (e: MouseEvent<HTMLElement>) => {
    const cases = casesDe(e.currentTarget)
    const touchee = cases.indexOf(e.target as HTMLElement)
    if (seOuvre(touchee)) { ouvrir(touchee, cases); return }
    const remplies = cases.filter((_, i) => seOuvre(i))
    const proche = remplies[plusProche(remplies, e.clientX, e.clientY, true)]
    if (!proche) return
    const r = proche.getBoundingClientRect()
    if (Math.max(r.left - e.clientX, 0, e.clientX - r.right) < (auDoigt.current ? 15 : 3)) ouvrir(cases.indexOf(proche), cases)
  }
  const auClavier = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const cases = casesDe(e.currentTarget)
    const i = cases.indexOf(e.target as HTMLElement)
    if (i < 0 || !seOuvre(i)) return
    e.preventDefault()
    ouvrir(i, cases)
  }
  const attributsDe = (i: number): HTMLAttributes<HTMLElement> => {
    if (!seOuvre(i)) return {}
    return {
      className: ouverte === i ? 'tem ax-bo' : 'tem', tabIndex: 0, role: 'button',
      'aria-haspopup': 'dialog', 'aria-expanded': ouverte === i, 'aria-label': ouvrables[i],
    }
  }
  const abscisse = () => {
    const element = graphique.current ? casesDe(graphique.current)[rang] : undefined
    return element ? element.offsetLeft + (pointe ?? element.offsetWidth / 2) : 0
  }

  return (
    <span
      ref={graphique}
      className={`kx ${classe}${interactif ? ' kx-pop' : ''}${estompe && visible ? ' hov' : ''}`}
      aria-hidden={interactif ? undefined : true}
      {...gestes}
      {...(interactif && {
        onPointerDown: (e: PointerEvent<HTMLElement>) => { auDoigt.current = e.pointerType === 'touch'; gestes.onPointerDown(e) },
        onClick: auClic, onKeyDown: auClavier,
      })}
    >
      {Array.from({ length: nombre }, (_, i) => rendre(i, attributsDe(i), visible && rang === i))}
      {apres}
      <Infobulle graphique={graphique} abscisse={abscisse} visible={visible} cacher={cacher}>{rang >= 0 && rang < nombre ? bulle(rang) : null}</Infobulle>
    </span>
  )
}

const AUCUNE_OUVRABLE: readonly undefined[] = []

function Barres({ donnees, teinte }: Readonly<{ donnees: Extract<DonneesMiniGraphique, { type: 'barres' }>; teinte: Teinte }>) {
  const { valeurs, enCours, couleurs, bulle } = donnees
  const enAvant = new Set(typeof enCours === 'number' ? [enCours] : enCours)
  const plusHaute = Math.max(0, ...valeurs)
  const plusBasse = Math.min(0, ...valeurs)
  const etendue = plusHaute - plusBasse || 1
  const zero = (-plusBasse / etendue) * 100
  return (
    <Rangee
      classe={`t-${teinte} kx-bars${enCours === undefined ? ' tudo' : ''}${couleurs ? ' cs' : ''}`} enLargeur ouvrables={AUCUNE_OUVRABLE} bulle={bulle} nombre={valeurs.length}
      entree={(barres, retard) => barres.forEach((barre, i) =>
        animer(barre.querySelector('i'), [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { delay: retard + i * Math.min(45, 420 / barres.length), duration: 700 }))}
      rendre={(i, _, survolee) => {
        const valeur = valeurs[i] ?? 0
        const hauteur = `${Math.max(valeur ? 8 : 4, (Math.abs(valeur) / etendue) * 100).toFixed(1)}%`
        const place: CSSProperties = valeur < 0 ? { top: `${100 - zero}%`, height: hauteur } : { bottom: `${zero}%`, height: hauteur }
        return <span key={i} className={classes('b', enAvant.has(i) && 'on', valeur < 0 && 'neg', survolee && 'ax-h')}><i style={{ ...place, background: couleurs?.[i] }} /></span>
      }}
      apres={plusBasse < 0 && <em style={{ bottom: `${zero}%` }} />}
    />
  )
}

function Pastilles({ donnees, teinte, ...ouverture }: Readonly<{ donnees: Extract<DonneesMiniGraphique, { type: 'pastilles' }>; teinte: Teinte } & Ouverture>) {
  const { elements } = donnees
  return (
    <Rangee
      {...ouverture} classe={`t-${teinte} kx-dots`} enLargeur={false} ouvrables={elements.map((e) => e.ouvre)} pointe={7}
      bulle={(i) => elements[i]?.bulle} nombre={elements.length}
      entree={(pastilles, retard) => pastilles.forEach((pastille, i) =>
        animer(pastille, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { delay: retard + i * Math.min(45, 500 / pastilles.length), duration: 460, easing: RESSORT }))}
      rendre={(i, { className, ...attributs }, survolee) => (
        <i key={i} {...attributs} className={classes(`c-${elements[i]?.couleur ?? 'y'}`, className, survolee && 'ax-h')} style={{ background: elements[i]?.teinte }} />
      )}
    />
  )
}

/** De la couleur de la carte vers la plus claire, quand les parts n'ont pas de couleur à elles. */
const DEGRADE = ['k0', 'k1', 'k2', 'k3', 'k4', 'k5']

function Parts({ donnees, teinte }: Readonly<{ donnees: Extract<DonneesMiniGraphique, { type: 'parts' }>; teinte: Teinte }>) {
  const parts = donnees.elements.filter(({ valeur }) => valeur > 0)
  return (
    <Rangee
      classe={`t-${teinte} kx-segs`} enLargeur estompe ouvrables={AUCUNE_OUVRABLE} bulle={(i) => parts[i]?.bulle} nombre={parts.length}
      entree={(segments, retard) => segments.forEach((segment, i) =>
        animer(segment, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { delay: retard + i * 70, duration: 560 }))}
      rendre={(i, _, survolee) => (
        <i key={i} className={classes(`c-${parts[i]?.couleur ?? DEGRADE[Math.min(i, 5)]}`, survolee && 'ax-h')} style={{ flexGrow: parts[i]?.valeur, background: parts[i]?.teinte }} />
      )}
    />
  )
}

function Cases({ donnees, teinte, ...ouverture }: Readonly<{ donnees: Extract<DonneesMiniGraphique, { type: 'cases' }>; teinte: Teinte } & Ouverture>) {
  const { elements } = donnees
  return (
    <Rangee
      {...ouverture} classe={`t-${teinte} kx-cells`} enLargeur ouvrables={elements.map((e) => e.ouvre)} bulle={(i) => elements[i]?.bulle} nombre={elements.length}
      entree={(cases, retard) => cases.forEach((element, i) => {
        const delay = retard + i * 40
        if (elements[i]?.couleur) animer(element, [{ transform: 'scale(.4)', opacity: 0 }, { transform: 'none', opacity: 1 }], { delay, duration: 420, easing: RESSORT })
        else animer(element, [{ opacity: 0 }, { opacity: 1 }], { delay, duration: 420 })
      })}
      rendre={(i, { className, ...attributs }, survolee) => (
        <i key={i} {...attributs} className={classes(!!elements[i]?.couleur && `c-${elements[i].couleur}`, className, survolee && 'ax-h')}>{elements[i]?.texte}</i>
      )}
    />
  )
}

// ── Courbe et graduations ────────────────────────────────────────────────────

function Courbe({ donnees, teinte }: Readonly<{ donnees: Extract<DonneesMiniGraphique, { type: 'courbe' }>; teinte: Teinte }>) {
  const { valeurs, minimum, bulle } = donnees
  const dernier = valeurs.length - 1
  const degrade = useId()
  const graphique = useRef<HTMLSpanElement>(null)
  const points = useRef<PointDeCourbe[]>([])
  const { rang, visible, cacher, gestes } = useSurvol(valeurs.length, (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    return Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * dernier)
  })

  // Le tracé dépend de la largeur réelle : il s'écrit dans le SVG après le rendu, puis à chaque changement de taille.
  const tracer = () => {
    const element = graphique.current
    const [surface, ligne] = element?.querySelectorAll('path') ?? []
    if (!element || !surface || !ligne) return
    const largeur = element.clientWidth - 6
    const hauteur = element.clientHeight
    if (largeur < 10) return
    const haut = Math.max(...valeurs)
    const bas = minimum ?? Math.min(...valeurs) * 0.6
    points.current = valeurs.map((v, i) => [(i / dernier) * largeur, hauteur - 3 - ((v - bas) / (haut - bas || 1)) * (hauteur - 8)])
    const trace = courbeMonotone(points.current)
    ligne.setAttribute('d', trace)
    surface.setAttribute('d', `${trace}L${largeur},${hauteur}L0,${hauteur}Z`)
    const point = element.querySelector<HTMLElement>('.ax-dot')
    const place = points.current[visible ? rang : dernier]
    if (point && place) { point.style.left = `${place[0]}px`; point.style.top = `${place[1]}px` }
  }
  const dernierTrace = useRef(tracer)
  useLayoutEffect(() => { dernierTrace.current = tracer; tracer() })
  useEffect(() => {
    if (!graphique.current || typeof ResizeObserver !== 'function') return
    const observateur = new ResizeObserver(() => dernierTrace.current())
    observateur.observe(graphique.current)
    return () => observateur.disconnect()
  }, [])

  useEntree(graphique, (element, retard) => {
    const [surface, ligne] = element.querySelectorAll('path')
    const longueur = ligne?.getTotalLength?.() ?? 0
    animer(ligne, [{ strokeDasharray: `${longueur} ${longueur}`, strokeDashoffset: longueur }, { strokeDasharray: `${longueur} ${longueur}`, strokeDashoffset: 0 }], { delay: retard, duration: 1100, easing: SYMETRIQUE })
    animer(surface, [{ opacity: 0 }, { opacity: 1 }], { delay: retard + 700, duration: 700 })
    animer(element.querySelector('.ax-dot'), [{ opacity: 0, transform: 'scale(0)' }, { opacity: 1, transform: 'scale(1)' }], { delay: retard + 1000, duration: 420, easing: RESSORT })
  })

  return (
    <span ref={graphique} className={`kx t-${teinte} kx-sp`} aria-hidden="true" {...gestes}>
      <svg>
        <defs>
          <linearGradient id={degrade} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--k0)' }} stopOpacity=".5" />
            <stop offset="1" style={{ stopColor: 'var(--k0)' }} stopOpacity=".04" />
          </linearGradient>
        </defs>
        <path className="a" fill={`url(#${degrade})`} />
        <path className="l" fill="none" style={{ stroke: 'var(--kl)' }} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <i className="ax-dot last" />
      <Infobulle graphique={graphique} abscisse={() => points.current[rang]?.[0] ?? 0} visible={visible} cacher={cacher}>{rang >= 0 && rang <= dernier ? bulle(rang) : null}</Infobulle>
    </span>
  )
}

function Graduations({ donnees, teinte }: Readonly<{ donnees: Extract<DonneesMiniGraphique, { type: 'graduations' }>; teinte: Teinte }>) {
  const { pourcentage, maximum = 100, objectif, couleur, bulle } = donnees
  const graphique = useRef<HTMLSpanElement>(null)
  const { rang, visible, cacher, gestes } = useSurvol(1, () => 0)
  const teintees = Math.min(NOMBRE_DE_GRADUATIONS, Math.max(0, Math.round((pourcentage / maximum) * NOMBRE_DE_GRADUATIONS)))
  const pleine = COULEURS[couleur]
  const style: CSSProperties & { '--on': string } = { '--on': pleine }

  useEntree(graphique, (element, retard) => {
    element.querySelectorAll('i.on').forEach((trait, i) => animer(trait, [
      { background: ETEINT, transform: 'scaleY(.5)' }, { background: pleine, transform: 'scaleY(1.25)', offset: 0.6 }, { background: pleine, transform: 'none' },
    ], { delay: retard + i * 26, duration: 340 }))
    animer(element.querySelector('.kx-goal'), [{ opacity: 0, transform: 'scaleY(0)' }, { opacity: 1, transform: 'none' }], { delay: retard + teintees * 26, duration: 420, easing: RESSORT })
  })
  const abscisse = () => (graphique.current?.clientWidth ?? 0) * (objectif === undefined ? Math.max(teintees, 4) / NOMBRE_DE_GRADUATIONS : objectif / maximum)

  return (
    <span ref={graphique} className={`kx t-${teinte} kx-ticks`} style={style} aria-hidden="true" {...gestes}>
      {Array.from({ length: NOMBRE_DE_GRADUATIONS }, (_, i) => <i key={i} className={i < teintees ? 'on' : ''} />)}
      {objectif !== undefined && <span className="kx-goal" style={{ left: `${(objectif / maximum) * 100}%` }} />}
      <Infobulle graphique={graphique} abscisse={abscisse} visible={visible} cacher={cacher}>{rang >= 0 ? bulle : null}</Infobulle>
    </span>
  )
}

interface MiniGraphiqueProps extends Ouverture {
  donnees: DonneesMiniGraphique
  /** Teinte de la carte, sauf si les données en imposent une. */
  teinte: Teinte
}

export default function MiniGraphique({ donnees, teinte: teinteDeLaCarte, onOuvrir, ouverte }: Readonly<MiniGraphiqueProps>) {
  if (miniGraphiqueVide(donnees)) return null
  const teinte = donnees.ton ?? teinteDeLaCarte
  switch (donnees.type) {
    case 'barres': return <Barres donnees={donnees} teinte={teinte} />
    case 'courbe': return <Courbe donnees={donnees} teinte={teinte} />
    case 'graduations': return <Graduations donnees={donnees} teinte={teinte} />
    case 'pastilles': return <Pastilles donnees={donnees} teinte={teinte} onOuvrir={onOuvrir} ouverte={ouverte} />
    case 'parts': return <Parts donnees={donnees} teinte={teinte} />
    case 'cases': return <Cases donnees={donnees} teinte={teinte} onOuvrir={onOuvrir} ouverte={ouverte} />
  }
}
