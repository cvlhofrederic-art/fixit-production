'use client'

import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'
import { classes } from './classes'
import type { TeinteTuile } from './Etiquettes'
import { nombre } from './formats'
import { animer } from './mouvement'
import { glisserPastille } from './pastille'

interface BarreOutilsProps {
  /** `bo-tb` : champs à libellé, alignés par le bas. `mk-f` : listes à choix, serrées à gauche. `pg-esc` : va d'un bord à l'autre au téléphone. */
  classe?: 'bo-tb' | 'mk-f' | 'pg-esc'
  children: ReactNode
}

/** Barre au-dessus d'une liste : la recherche, les filtres, puis le bouton principal à droite. */
export function BarreOutils({ classe, children }: Readonly<BarreOutilsProps>) {
  return <div className={classe ? `toolbar ${classe}` : 'toolbar'}>{children}</div>
}

interface RechercheProps {
  /** Nom du champ, lu par un lecteur d'écran : « Rechercher un chantier ». */
  libelle: string
  /** Texte d'invite, visible tant que le champ est vide. */
  invite: string
  valeur: string
  onChanger: (valeur: string) => void
  /** `oc-q` : champ long, seul sur sa ligne au téléphone. `mk-q` : champ court d'un en-tête d'écran. */
  classe?: 'oc-q' | 'mk-q'
  /** Nom du bouton qui vide le champ. Sans lui, seule la croix du navigateur, que Firefox et Android n'ont pas. */
  effacer?: string
}

/** Dans une fenêtre, Entrée enverrait le formulaire de quelqu'un qui cherche encore. */
const retenirEntree = (e: KeyboardEvent) => { if (e.key === 'Enter') e.preventDefault() }

/** Champ de recherche, dans une barre d'outils ou seul au-dessus d'une liste. */
export function Recherche({ libelle, invite, valeur, onChanger, classe, effacer }: Readonly<RechercheProps>) {
  const champ = useRef<HTMLInputElement>(null)
  // `text` avec notre croix : `search` ajouterait celle du navigateur à côté.
  const nature = effacer ? { type: 'text', role: 'searchbox' } : { type: 'search' }
  const vider = () => {
    onChanger('')
    champ.current?.focus()
  }
  return (
    <label className={classe ? `fsearch ${classe}` : 'fsearch'}>
      <Search className="i" aria-hidden="true" />
      <input
        {...nature} aria-label={libelle} ref={champ} placeholder={invite} autoComplete="off" value={valeur}
        onChange={(e) => onChanger(e.target.value)} onKeyDown={retenirEntree}
      />
      {effacer && valeur && <button type="button" className="oc-ib" title={effacer} aria-label={effacer} onClick={vider}><X className="i" aria-hidden="true" /></button>}
    </label>
  )
}

/** Fondu à droite tant qu'il reste des filtres à voir, à quelques pixels d'arrondi près. */
function ajusterFondu(rangee: HTMLElement): void {
  rangee.classList.toggle('ax-scr', rangee.scrollLeft < rangee.scrollWidth - rangee.clientWidth - 6)
}

/** Met un filtre au milieu de la rangée, ses voisins visibles des deux côtés. */
function centrer(rangee: HTMLElement, filtre: HTMLElement): void {
  const place = filtre.offsetLeft - (filtre.offsetParent === rangee ? 0 : rangee.offsetLeft)
  rangee.scrollLeft = place - (rangee.clientWidth - filtre.offsetWidth) / 2
}

/** Au téléphone, le choix vient au milieu de la rangée, qui y glisse comme la pastille. Rend les glissements lancés. */
function amener(rangee: HTMLElement, choisi: HTMLElement, ancien: HTMLElement | null, enCours: readonly (Animation | null)[]): (Animation | null)[] {
  // Deux choix rapprochés : la rangée repart d'où on la voit, et la pastille se mesure une fois le glissement d'avant arrêté.
  const avant = choisi.getBoundingClientRect().left
  enCours.forEach((glissement) => glissement?.cancel())
  centrer(rangee, choisi)
  // À l'ouverture de l'écran, ou si l'ancien choix a quitté la liste, rien ne glisse.
  if (!ancien?.isConnected) return []
  const chemin = avant - choisi.getBoundingClientRect().left
  glisserPastille(rangee, ancien, choisi)
  if (!chemin) return []
  const glissements = Array.from(rangee.querySelectorAll('.chip'), (filtre) =>
    animer(filtre, [{ transform: `translateX(${chemin}px)` }, { transform: 'none' }], { duration: 460 }))
  // En route, la rangée paraît plus longue qu'elle ne l'est : le fondu se règle à l'arrivée.
  glissements[0]?.addEventListener('finish', () => ajusterFondu(rangee))
  return glissements
}

export interface Filtre<T extends string> {
  id: T
  libelle: ReactNode
  /** Nombre d'éléments que ce filtre laisse voir. */
  nombre?: number
  /** Couleur d'un corps d'état. */
  teinte?: Exclude<TeinteTuile, 'r'>
  /** Nom complet, quand le libellé est coupé. */
  titre?: string
  desactive?: boolean
}

interface FiltresProps<T extends string> {
  /** Nom du groupe, lu par un lecteur d'écran : « Filtrer les chantiers ». */
  libelle: string
  choix: readonly Filtre<T>[]
  actif: T
  onChoisir: (id: T) => void
  /** Rangée propre à un écran. Au téléphone, `pg-cs` (planning) et `es-fs` (estimation) défilent sur une seule ligne. */
  classe?: 'pg-cs' | 'es-fs' | 'lotes' | 'fo-chips' | 'pf-zm'
}

/** Filtres d'une liste, un seul choisi à la fois : la pastille jaune glisse de l'un à l'autre. */
export function Filtres<T extends string>({ libelle, choix, actif, onChoisir, classe }: Readonly<FiltresProps<T>>) {
  const rangee = useRef<HTMLDivElement>(null)
  const precedent = useRef<HTMLElement>(null)
  const glissements = useRef<(Animation | null)[]>([])

  // Après chaque rendu : un nombre qui change élargit la rangée.
  useLayoutEffect(() => {
    const groupe = rangee.current
    if (!groupe) return
    const choisi = groupe.querySelector<HTMLElement>(':scope>.on')
    if (choisi && choisi !== precedent.current) {
      glissements.current = amener(groupe, choisi, precedent.current, glissements.current)
      precedent.current = choisi
    }
    ajusterFondu(groupe)
  })

  // La police arrive, ou la place change (fenêtre, menu, téléphone tourné) : dans ce cas, le choix revient au milieu.
  useEffect(() => {
    const groupe = rangee.current
    if (!groupe || typeof ResizeObserver !== 'function') return
    let largeur = groupe.clientWidth
    const observateur = new ResizeObserver(() => {
      if (groupe.clientWidth !== largeur && precedent.current?.isConnected) centrer(groupe, precedent.current)
      largeur = groupe.clientWidth
      ajusterFondu(groupe)
    })
    for (const element of [groupe, ...groupe.children]) observateur.observe(element)
    return () => observateur.disconnect()
  }, [choix.length])

  return (
    <div
      className={classe ? `chips ${classe}` : 'chips'} role="group" aria-label={libelle} ref={rangee} onScroll={(e) => ajusterFondu(e.currentTarget)}
      // Dans la feuille, la taille du point de couleur des photos dépend de cet attribut.
      data-fo-f={classe === 'fo-chips' ? '' : undefined}
    >
      {choix.map(({ id, libelle: nom, nombre: combien, teinte, titre, desactive }) => (
        <button
          key={id} type="button" className={classes('chip', teinte && `tom tom-${teinte}`, id === actif && 'on')}
          aria-pressed={id === actif} title={titre} disabled={desactive} onClick={() => onChoisir(id)}
        >
          {nom} {combien !== undefined && <span>{nombre(combien)}</span>}
        </button>
      ))}
    </div>
  )
}
