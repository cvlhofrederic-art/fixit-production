'use client'

import {
  Fragment, isValidElement, useLayoutEffect, useRef, useState,
  type ComponentPropsWithoutRef, type KeyboardEvent, type MouseEvent, type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import { ChevronDown } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { classes } from './classes'
import { ABSENT, accorder } from './formats'
import { LARGEUR_TELEPHONE } from './largeurs'
import { animer, entrerLigne, glisser } from './mouvement'
import { ZoneQuiDefile } from './ZoneQuiDefile'

/** Au téléphone, chaque ligne du tableau devient une fiche. Place d'une colonne dans la fiche, large de six cases. */
const PLACES = {
  /** Case à cocher, dans le coin. */
  case: 'tc-k',
  reference: 'tc-r',
  /** À droite de la référence ou du titre. */
  statut: 'tc-e',
  titre: 'tc-tt',
  /** Titre qui laisse le statut à côté de lui. */
  titreEtStatut: 'tc-t',
  moitie: 'tc-m',
  tiers: 'tc-q',
  ligne: 'tc-f',
  actions: 'tc-a',
  /** Un seul bouton, sur une demi-ligne. */
  action: 'tc-b',
  masquee: 'tc-x',
} as const

type Place = keyof typeof PLACES

/** Ici, le titre de la colonne s'écrit au-dessus de la valeur. */
const PLACES_AVEC_TITRE: ReadonlySet<Place> = new Set(['moitie', 'tiers', 'ligne'])

/** Boutons réduits à leur icône, boutons sur deux rangs, vue résumée. */
const FORMES = { icones: 'en-i', deuxRangs: 'en-r', resume: 'en-b' } as const

/** Ce que devient une colonne quand la place manque : elle passe sous une autre, disparaît ou change de forme. */
interface Etroit {
  /**
   * Dès que la place manque, les marges se resserrent et l'étape 0 s'applique ; puis 1, 2, 3… une à une, tant que le
   * tableau ne tient pas.
   */
  etape: number
  /** Colonne toujours affichée qui accueille la valeur. Ni `sous` ni `forme` : la colonne disparaît, la ligne le dit déjà ailleurs. */
  sous?: string
  /** Mot qui remplace le titre de la colonne, avant ou après la valeur : « début 01/02 ». */
  avant?: string
  apres?: string
  /** La colonne reste en place, avec une autre présentation. */
  forme?: keyof typeof FORMES
}

export interface Colonne<L> {
  id: string
  titre: ReactNode
  /** Ce que la colonne compte, montré au survol de son titre. */
  aide?: string
  /**
   * Contenu de la cellule. `rangees` : les colonnes passées sous celle-ci, qu'elle peut placer elle-même dans son texte
   * (`.c2`, `.pills`) ; sinon, elles vont à la fin.
   */
  cellule: (ligne: L, rangees: ReactNode) => ReactNode
  /** Classe de la colonne, titre compris : `num`, `r`, `ck`. */
  classe?: string
  /** Classe des cellules seules. */
  classeCellule?: string | ((ligne: L) => string | undefined)
  /** Colonne jamais montrée, gardée parce que la feuille de style compte les colonnes. */
  cachee?: true
  /** Valeur dans la ligne de total. */
  total?: ReactNode
  etroit?: Etroit
  /** Place et ordre dans la fiche du téléphone ; une demi-ligne par défaut. */
  telephone?: readonly [place: Place, ordre?: number]
}

/** Attributs d'une ligne `<tr>`, `data-…` compris. */
type AttributsLigne = ComponentPropsWithoutRef<'tr'> & { [donnee: `data-${string}`]: string | undefined }

interface TableauAdaptatifProps<L> extends Omit<ComponentPropsWithoutRef<'table'>, 'children'> {
  /** Nom du tableau, pour un lecteur d'écran. */
  libelle: string
  colonnes: readonly Colonne<L>[]
  lignes: readonly L[]
  cleDe: (ligne: L) => string | number
  /** Ce qui choisit les lignes (filtre, recherche). S'il change, ou les colonnes, le tableau repart de sa forme large et de dix fiches. */
  filtre?: string
  /** Au téléphone, la liste va au moins jusqu'à cette ligne : celle qu'un autre écran demande de montrer. */
  jusqua?: string | number
  attributsLigne?: (ligne: L) => AttributsLigne
  /** La ligne s'ouvre au clic, hors de ses boutons, liens et champs, et au clavier avec Entrée ou Espace. */
  onOuvrir?: (ligne: L) => void
  /**
   * Ligne de détail sous une ligne : ses attributs, son contenu dans `children`. Rien si la ligne n'en a pas. C'est le
   * bouton qui l'ouvre qui porte `aria-expanded` : dans un tableau, une ligne n'y a pas droit.
   */
  ligneDepliee?: (ligne: L) => AttributsLigne | null | undefined
  /** Titre de la ligne de total, avant la première colonne qui a un `total`. */
  libelleTotal?: ReactNode
  /** Message à la place des lignes quand il n'y en a aucune. */
  vide?: ReactNode
  /** Prévenu quand le tableau passe à sa vue résumée, ou en sort. */
  surResume?: (resume: boolean) => void
}

/** En dessous, la colonne principale ne se lit plus. */
const LARGEUR_PRINCIPALE = 206
/** Largeur que rend, au plus, une barre de défilement qui disparaît. */
const BARRE_DE_DEFILEMENT = 20
/** Avant l'étape 0 : toutes les colonnes à leur place. */
const LARGE = -1

/** Au téléphone : dix fiches, puis quinze de plus à chaque demande. */
const PREMIERES = 10
const SUITE = 15

/** Une valeur absente ou un montant nul ne se range sous aucune autre ; une cellule grisée (`z`) non plus. */
const estVide = (texte: string): boolean => texte === '' || texte === ABSENT || /^0\s*€$/.test(texte)

interface ValeurRangee {
  id: string
  /** Mots écrits avant et après la valeur. */
  avant: string
  apres: string
  contenu: ReactNode
}

/**
 * Dernière touche aux valeurs rangées dans une cellule, d'après ce qu'elles affichent, à chaque rendu. Une valeur vide se
 * cache. Un point sépare deux textes voisins ; une étiquette se détache déjà par sa couleur. Dans une cellule qui commence
 * par une icône ou une photo, elles s'alignent sur le texte.
 */
const presenter = (rangees: HTMLElement | null, valeurs: readonly ValeurRangee[]) => {
  if (!rangees) return
  let texteAvant = false
  const cachees = valeurs.filter(({ avant, apres }, i) => {
    const valeur = rangees.children[i] as HTMLElement
    const ecrit = valeur.textContent
    valeur.hidden = estVide(ecrit.slice(avant.length, ecrit.length - apres.length).trim())
    // Une valeur cachée ne coupe pas le point entre ses deux voisines.
    if (!valeur.hidden) texteAvant = !valeur.querySelector(':scope>:is(.papel,.bdg,.etq,.st,.btn)')
    valeur.classList.toggle('en-t', texteAvant)
    return valeur.hidden
  })
  rangees.hidden = cachees.length === valeurs.length
  rangees.classList.toggle('en-av', rangees.matches('td>.who~*,td>.c-ic~*'))
}

/** Vrai si ce contenu montre déjà cet élément, à n'importe quelle profondeur. */
const contient = (contenu: ReactNode, element: ReactNode): boolean => contenu === element
  || (Array.isArray(contenu) && contenu.some((partie) => contient(partie, element)))
  || (isValidElement<Record<string, ReactNode>>(contenu) && Object.values(contenu.props).some((partie) => contient(partie, element)))

/** Le texte d'un bouton réduit à son icône passe dans sa bulle, tant qu'il est réduit. */
const nommerIcones = (cellule: HTMLElement | null) => {
  const boutons = Array.from(cellule?.querySelectorAll<HTMLElement>('.btn:not([title])') ?? [])
  boutons.forEach((bouton) => { bouton.title = bouton.textContent.trim() })
  return () => { boutons.forEach((bouton) => { bouton.removeAttribute('title') }) }
}

/** Attributs d'une ligne, ou d'une carte, qui s'ouvre au clic et au clavier. */
export const ouverture = (ouvrir: () => void) => ({
  tabIndex: 0,
  onClick: (e: MouseEvent<HTMLElement>) => {
    // Une fenêtre ouverte depuis la ligne est ailleurs dans la page, mais React fait remonter ses clics jusqu'ici.
    if (!(e.target instanceof Element) || !e.currentTarget.contains(e.target)) return
    // Second clic d'un double clic : il ouvrirait deux fois, ou la ligne découverte par la fenêtre que le premier a fermée.
    if (e.detail > 1) return
    if (!e.target.closest('a,button,input,select,textarea,label')) ouvrir()
  },
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
    e.preventDefault()
    if (!e.repeat) ouvrir()
  },
})

/**
 * Étape où le tableau tient dans sa place, avec une colonne principale lisible. Un contenu plus long range une colonne de
 * plus ; une colonne rangée ne ressort qu'à une reprise (place élargie, police chargée, autre filtre, détail fermé), qui
 * repart du tableau large.
 */
function useEtape<L>({ colonnes, lignes, ligneDepliee }: Pick<TableauAdaptatifProps<L>, 'colonnes' | 'lignes' | 'ligneDepliee'>) {
  const table = useRef<HTMLTableElement>(null)
  // Un objet neuf à chaque reprise : même si l'on était déjà au large, le contrôle est refait.
  const [mesure, setMesure] = useState({ etape: LARGE })
  const derniere = Math.max(LARGE, ...colonnes.map(({ etroit }) => etroit?.etape ?? LARGE))

  useLayoutEffect(() => {
    const zone = table.current?.parentElement
    if (!zone?.clientWidth || window.innerWidth <= LARGEUR_TELEPHONE || mesure.etape >= derniere) return
    const principale = zone.querySelector<HTMLElement>('tbody :is(.tc-tt,.tc-t)')
    const deborde = zone.scrollWidth > zone.clientWidth + 1
    if (deborde || (principale && principale.offsetWidth < LARGEUR_PRINCIPALE)) setMesure({ etape: mesure.etape + 1 })
  }, [mesure, derniere, colonnes, lignes, ligneDepliee])

  const seResserre = derniere > LARGE
  useLayoutEffect(() => {
    const zone = table.current?.parentElement
    if (!zone || !seResserre) return
    let fenetre = window.innerWidth
    let mesuree = zone.clientWidth
    let vue = mesuree
    let policeChargee = false
    let minuteur: ReturnType<typeof setTimeout> | undefined
    const reprendre = () => {
      clearTimeout(minuteur)
      minuteur = setTimeout(() => {
        // Place plus étroite : les colonnes déjà rangées le restent, et un bouton rangé garde le focus.
        const seulementPlusEtroit = !policeChargee && zone.clientWidth < mesuree && window.innerWidth > LARGEUR_TELEPHONE
        fenetre = window.innerWidth
        mesuree = zone.clientWidth
        policeChargee = false
        setMesure(({ etape }) => ({ etape: seulementPlusEtroit ? etape : LARGE }))
      }, 90)
    }
    // Un tableau resserré change de hauteur, et l'écran peut y perdre sa barre de défilement. Repartir pour les quelques
    // pixels qu'elle rend le ferait osciller entre deux étapes : à fenêtre égale, un petit gain ne compte pas.
    const observateur = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      const largeur = zone.clientWidth
      if (window.innerWidth !== fenetre || largeur < vue || largeur > mesuree + BARRE_DE_DEFILEMENT) reprendre()
      vue = largeur
    }) : null
    observateur?.observe(zone)
    const polices = document.fonts as FontFaceSet | undefined
    const surPolice = () => { policeChargee = true; reprendre() }
    polices?.addEventListener('loadingdone', surPolice)
    return () => {
      clearTimeout(minuteur)
      observateur?.disconnect()
      polices?.removeEventListener('loadingdone', surPolice)
    }
  }, [seResserre])

  return { table, etape: mesure.etape, remesurer: () => setMesure({ etape: LARGE }) }
}

/** Ligne de détail : elle arrive et se déroule vers le bas, puis ses éléments suivent l'un après l'autre. */
function LigneDepliee({ colSpan, children, ...attributs }: Readonly<AttributsLigne & { colSpan: number }>) {
  const rangee = useRef<HTMLTableRowElement>(null)
  const ouverte = !attributs.hidden
  useLayoutEffect(() => {
    const detail = rangee.current?.cells[0]?.firstElementChild
    if (!ouverte || !rangee.current || !detail) return
    entrerLigne(rangee.current, 0)
    animer(detail, [{ opacity: 0, clipPath: 'inset(0 0 100% 0)' }, { opacity: 1, clipPath: 'inset(0 0 0% 0)' }], { duration: 520 })
    Array.from(detail.querySelectorAll('li,.cl-h,dl>div')).slice(0, 14).forEach((element, i) => glisser(element, 120 + i * 35, -8, 360))
  }, [ouverte])
  return <tr {...attributs} ref={rangee}><td colSpan={colSpan}>{children}</td></tr>
}

/**
 * Tableau du design final, un seul HTML pour trois présentations. Large : toutes les colonnes. Étroit : les colonnes
 * secondaires passent une à une sous une autre (`etroit`) jusqu'à ce que tout tienne. Téléphone : une fiche par ligne
 * (`telephone`), dix d'abord. Les autres attributs (`className`, `data-filter`) vont sur la table.
 */
export function TableauAdaptatif<L>({
  libelle, colonnes, lignes, cleDe, filtre, jusqua, attributsLigne, onOuvrir, ligneDepliee, libelleTotal, vide, surResume, className = '', ...attributs
}: Readonly<TableauAdaptatifProps<L>>) {
  const isPt = useLocale() === 'pt'
  const perdue = colonnes.find(({ etroit }) => etroit?.sous && !colonnes.some(({ id, etroit: accueil }) => id === etroit.sous && (!accueil || accueil.forme)))
  if (perdue && process.env.NODE_ENV !== 'production') {
    throw new Error(`Tableau « ${libelle} » : la colonne « ${perdue.id} » se range sous une colonne qui n'existe pas, ou qui se range aussi.`)
  }
  const { table, etape, remesurer } = useEtape({ colonnes, lignes, ligneDepliee })
  const [demandees, setDemandees] = useState(PREMIERES)
  const limite = Math.max(demandees, jusqua === undefined ? 0 : lignes.findIndex((ligne) => cleDe(ligne) === jusqua) + 1)
  const details = lignes.map((ligne) => ligneDepliee?.(ligne))
  // Une autre liste, ou un autre tableau rendu à la même place (onglets), ne garde rien du précédent.
  const liste = [filtre, ...colonnes.map(({ id }) => id)].join('|')
  const ouvertes = lignes.filter((_, rang) => details[rang] && !details[rang].hidden).map(cleDe).join('|')
  const [vu, setVu] = useState({ liste, ouvertes })
  if (vu.liste !== liste || vu.ouvertes !== ouvertes) {
    setVu({ liste, ouvertes })
    if (vu.liste !== liste) setDemandees(PREMIERES)
    remesurer()
  }

  // Seules les colonnes dont le tour est venu gardent leur consigne.
  const actuelles = colonnes.map((colonne) => (colonne.etroit && colonne.etroit.etape > etape ? { ...colonne, etroit: undefined } : colonne))
  const enResume = actuelles.some(({ etroit }) => etroit?.forme === 'resume')
  useLayoutEffect(() => { surResume?.(enResume) }, [surResume, enResume])
  const estRangee = ({ etroit }: Colonne<L>) => etroit !== undefined && !etroit.forme
  const visibles = actuelles.filter((colonne) => !estRangee(colonne))
  const rangees = actuelles.filter(estRangee).sort((a, b) => (a.etroit?.etape ?? 0) - (b.etroit?.etape ?? 0))

  const classeDe = ({ classeCellule }: Colonne<L>, ligne: L) => (typeof classeCellule === 'function' ? classeCellule(ligne) : classeCellule)

  const rangeesSous = (accueil: Colonne<L>, ligne: L): ReactNode => {
    const valeurs = rangees.filter((colonne) => colonne.etroit?.sous === accueil.id && !classeDe(colonne, ligne)?.split(' ').includes('z'))
      .map(({ id, cellule, etroit }): ValeurRangee => ({ id, avant: etroit?.avant ?? '', apres: etroit?.apres ?? '', contenu: cellule(ligne, null) }))
      .filter(({ contenu }) => contenu === 0 || (contenu && !(typeof contenu === 'string' && estVide(contenu))))
    return valeurs.length > 0 && (
      <span className="en-c" ref={(rangement) => { presenter(rangement, valeurs) }}>
        {valeurs.map(({ id, avant, apres, contenu }) => (
          <span key={id} className="en-p">{avant && <i>{avant}</i>}{contenu}{apres && <i>{apres}</i>}</span>
        ))}
      </span>
    )
  }

  const celluleDe = (colonne: Colonne<L>, ligne: L) => {
    const { id, titre, cellule, classe, cachee, etroit, telephone } = colonne
    const place = telephone?.[0] ?? 'moitie'
    const ordre = telephone?.[1]
    const accueillies = rangeesSous(colonne, ligne)
    const contenu = estRangee(colonne) ? null : cellule(ligne, accueillies)
    const sansAction = contenu === ABSENT && (place === 'actions' || place === 'action')
    return (
      <td
        key={id} hidden={cachee} style={ordre ? { order: ordre } : undefined}
        // Fonction neuve à chaque rendu : React la rappelle, et la bulle suit le texte du bouton.
        ref={etroit?.forme === 'icones' ? (e) => nommerIcones(e) : undefined}
        className={classes(
          classe, classeDe(colonne, ligne), PLACES[place], sansAction && PLACES.masquee, estRangee(colonne) && 'en-x',
        )}
        data-l={typeof titre === 'string' && PLACES_AVEC_TITRE.has(place) ? titre : undefined}
      >
        {contenu}{accueillies && !contient(contenu, accueillies) && accueillies}
      </td>
    )
  }

  const reste = lignes.length - limite
  const suite = Math.min(SUITE, reste)
  const montrerLaSuite = () => {
    const ajoutees = Array.from(table.current?.querySelectorAll<HTMLElement>('.tc-mais:not(.tc-l)') ?? []).slice(0, 8)
    flushSync(() => setDemandees(limite + SUITE))
    ajoutees.forEach((fiche, i) => {
      animer(fiche, [{ opacity: 0, transform: 'translate(0,14px)' }, { opacity: 1, transform: 'none' }], { delay: i * 45, duration: 520 })
      if (i > 0) return
      // La lecture reprend à la première fiche ajoutée : le bouton est passé plus bas, ou il a disparu.
      if (!onOuvrir) fiche.tabIndex = -1
      fiche.focus({ preventScroll: true })
    })
  }

  const premierTotal = visibles.findIndex(({ total }) => total !== undefined)
  const colonnesDuTitre = premierTotal < 0 ? visibles.length : premierTotal
  return (
    <>
      <ZoneQuiDefile libelle={libelle} classe={className.split(' ').includes('tbl') ? 'tbl-wrap' : 'tbl'}>
        <table
          {...attributs} aria-label={libelle} ref={table}
          className={classes(className, 'tc', etape > LARGE && 'en', ...actuelles.map(({ etroit }) => etroit?.forme && FORMES[etroit.forme]))}
        >
          <thead>
            <tr>
              {actuelles.map((colonne) => (
                <th key={colonne.id} scope="col" title={colonne.aide} hidden={colonne.cachee} className={classes(colonne.classe, estRangee(colonne) && 'en-x')}>{colonne.titre}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lignes.map((ligne, rang) => {
              const plusLoin = rang >= limite && 'tc-mais'
              const autres = attributsLigne?.(ligne)
              const detail = details[rang]
              return (
                <Fragment key={cleDe(ligne)}>
                  <tr {...autres} {...(onOuvrir && ouverture(() => onOuvrir(ligne)))} className={classes(autres?.className, plusLoin)}>
                    {actuelles.map((colonne) => celluleDe(colonne, ligne))}
                  </tr>
                  {detail && <LigneDepliee {...detail} className={classes(detail.className, 'tc-l', plusLoin)} colSpan={visibles.length} />}
                </Fragment>
              )
            })}
            {vide && lignes.length === 0 && <tr className="tc-l"><td className="vazio" colSpan={visibles.length}>{vide}</td></tr>}
          </tbody>
          {libelleTotal && (
            <tfoot>
              <tr>
                <th scope="row" colSpan={colonnesDuTitre}>{libelleTotal}</th>
                {visibles.slice(colonnesDuTitre).map(({ id, classe, total }) => <th key={id} className={classe}>{total}</th>)}
              </tr>
            </tfoot>
          )}
        </table>
      </ZoneQuiDefile>
      {reste > 0 && (
        <button type="button" className="btn tc-bt" onClick={montrerLaSuite}>
          <ChevronDown className="i" aria-hidden="true" />
          <span>{isPt ? `Mostrar mais ${suite}` : `Afficher ${suite} de plus`}</span>{' '}
          <small>{isPt ? accorder(reste, 'falta', 'faltam', isPt) : 'encore'} {reste}</small>
        </button>
      )}
    </>
  )
}
