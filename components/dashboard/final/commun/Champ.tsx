'use client'

import { useId, useLayoutEffect, useReducer, useState, type ComponentProps, type ElementType, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { CASE_ANCREE, classes, LIBELLE_ANCRE } from './classes'
import type { TeinteTuile } from './Etiquettes'

/**
 * Fond et trait d'une tuile. Une couleur dit toujours la même chose : violet personnes et catégories, rose lieux et
 * photos, bleu dates, heures et liens, vert argent, jaune chantiers et pourcentages, orange textes et articles,
 * turquoise contact et assurance, gris identifiants, rouge suppression.
 */
const COULEURS: Readonly<Record<TeinteTuile, readonly [fond: string, trait: string]>> = {
  v: ['#F1EBFD', '#6D28D9'],
  p: ['#FCE8F1', '#BE185D'],
  b: ['#E8EFFD', '#1D4ED8'],
  g: ['#E6F4EA', '#15803D'],
  y: ['#FFF4C2', '#6B5200'],
  a: ['#FFF0DE', '#B45309'],
  t: ['#E1F3F0', '#0F766E'],
  m: ['#F1F1EE', '#4D4D4A'],
  r: ['#FDECEA', '#B42318'],
}

/** Sous cette largeur, la tuile prendrait la place du texte. */
const LARGEUR_AVEC_TUILE = 132
/** Une zone de texte grandit jusqu'ici, puis défile. */
const HAUTEUR_MAXIMALE = 460

/** Dessin des icônes déjà rencontrées : le contenu de leur `<svg>`. Lu au rendu, donc un champ s'affiche côté navigateur seulement. */
const DESSINS = new Map<LucideIcon, string>()

function imageDeTuile(dessin: string, couleur: TeinteTuile): string {
  const [fond, trait] = COULEURS[couleur]
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">'
    + `<rect width="30" height="30" rx="9" fill="${fond}"/>`
    + `<g transform="translate(7 7) scale(.667)" fill="none" stroke="${trait}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${dessin}</g></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

/** Donne à une zone de texte affichée la hauteur de son contenu, pour qu'aucune ligne ne soit coupée. */
function ajusterHauteur(zone: HTMLTextAreaElement): void {
  zone.style.height = ''
  if (zone.scrollHeight <= zone.clientHeight + 2) return
  zone.style.height = `${Math.min(HAUTEUR_MAXIMALE, zone.scrollHeight + zone.offsetHeight - zone.clientHeight)}px`
}

const BALISES: Readonly<Record<'ligne' | 'liste' | 'texte', ElementType>> = { ligne: 'input', liste: 'select', texte: 'textarea' }

/** Sans `autoFocus` : la fenêtre choisit le champ qui a le focus à l'ouverture, et sait à qui le rendre. */
type Attributs<B extends 'input' | 'select' | 'textarea'> = Omit<ComponentProps<B>, 'autoFocus'>

export type SaisieProps = (
  | ({ genre?: 'ligne' } & Attributs<'input'>)
  | ({ genre: 'liste' } & Attributs<'select'>)
  | ({ genre: 'texte' } & Attributs<'textarea'>)
) & {
  icone: LucideIcon
  couleur: TeinteTuile
  /** Valeur à corriger : bord rouge. */
  enErreur?: boolean
}

/**
 * Zone de saisie avec sa petite tuile de couleur, sans étiquette : seulement pour un cadre particulier (deux saisies
 * sous une même étiquette). Partout ailleurs, `Champ`. Ses `<option>` sont les choix d'une liste, ou les propositions
 * d'une ligne à remplir librement. L'`id`, s'il est donné, est unique dans la page.
 */
export function Saisie({ genre = 'ligne', icone: Icone, couleur, enErreur = false, className, style, children, ...attributs }: Readonly<SaisieProps>) {
  const Balise = BALISES[genre]
  const idAuto = useId()
  const { id = idAuto, value } = attributs
  const propositions = genre === 'ligne' && children ? `${id}-propositions` : undefined
  const [largeur, setLargeur] = useState(0)
  const etroite = largeur > 0 && largeur < LARGEUR_AVEC_TUILE
  const [, relire] = useReducer((n: number) => n + 1, 0)
  // Nombre ou date à moitié tapés, signalés par la fenêtre à l'envoi.
  const [incomplet, setIncomplet] = useState(false)
  const rouge = enErreur || incomplet
  const dessin = DESSINS.get(Icone)
  const chevron = genre === 'liste' ? ',var(--chv)' : ''
  const tuile = dessin && !etroite ? imageDeTuile(dessin, couleur) + chevron : undefined

  // L'élément est retrouvé par son id : sa `ref` reste à l'écran qui l'utilise.
  useLayoutEffect(() => {
    const champ = document.getElementById(id)
    if (!champ) return
    const mesurer = () => setLargeur(champ.offsetWidth)
    mesurer()
    if (typeof ResizeObserver !== 'function') return
    const observateur = new ResizeObserver(mesurer)
    observateur.observe(champ)
    return () => observateur.disconnect()
  }, [id, genre])

  // `largeur` : une zone d'abord cachée (section repliée), ou plus étroite, se remesure.
  useLayoutEffect(() => {
    const zone = document.getElementById(id)
    if (!(zone instanceof HTMLTextAreaElement)) return
    const grandir = () => ajusterHauteur(zone)
    grandir()
    if (document.fonts?.status === 'loading') void document.fonts.ready.then(grandir)
    zone.addEventListener('input', grandir)
    return () => zone.removeEventListener('input', grandir)
  }, [id, genre, value, largeur])

  return (
    <>
      <Balise
        list={propositions} {...attributs} id={id} aria-invalid={rouge || undefined} onInvalid={() => setIncomplet(true)} onInput={() => setIncomplet(false)}
        className={classes(!etroite && 'fi', rouge && 'err', className)}
        style={{ ...style, backgroundImage: tuile }}
      >
        {genre === 'ligne' ? undefined : children}
      </Balise>
      {propositions && <datalist id={propositions}>{children}</datalist>}
      {/* Première rencontre de l'icône : affichée cachée, lue, puis retirée avant que le navigateur ne dessine. */}
      {dessin === undefined && (
        <span hidden>
          <Icone ref={(svg) => {
            if (!svg) return
            DESSINS.set(Icone, svg.innerHTML)
            relire()
          }} />
        </span>
      )}
    </>
  )
}

export type ChampProps = SaisieProps & {
  libelle: ReactNode
  /** Phrase courte sous le champ. */
  aide?: ReactNode
}

/**
 * Champ de formulaire : étiquette, zone de saisie et aide. `required` ajoute l'étoile rouge ; les autres attributs
 * habituels (`value`, `onChange`, `type`, `placeholder`, `ref`…) vont tels quels à la zone de saisie.
 */
export function Champ({ libelle, aide, ...saisie }: Readonly<ChampProps>) {
  const idAuto = useId()
  const { id = idAuto, required } = saisie
  const idAide = aide ? `${id}-aide` : undefined
  return (
    <div className="fld">
      <label htmlFor={id}>{libelle}{required && <>{' '}<span className="req" aria-hidden="true">*</span></>}</label>
      <Saisie aria-describedby={idAide} {...saisie} id={id} />
      {idAide && <small className="cap" id={idAide}>{aide}</small>}
    </div>
  )
}

interface InterrupteurProps extends Omit<ComponentProps<'input'>, 'type' | 'children'> {
  /** État ou réglage écrit en toutes lettres : la couleur ne le dit jamais seule. */
  libelle: ReactNode
  aide?: ReactNode
}

/** En ligne, l'aide d'un interrupteur se colle au dernier mot de son libellé. */
const SUR_SA_LIGNE = { display: 'block' } as const

/** Interrupteur : vert allumé, rouge éteint. `className` et `title` vont à l'ensemble, le reste à la case à cocher. */
export function Interrupteur({ libelle, aide, className, title, ...attributs }: Readonly<InterrupteurProps>) {
  const texte = <b>{libelle}</b>
  return (
    <label className={className ? `${className} bo-sw` : 'bo-sw'} title={title} style={LIBELLE_ANCRE}>
      <input {...attributs} type="checkbox" role="switch" style={CASE_ANCREE} />
      <span className="sw" />
      {aide ? <span>{texte}<small className="cap" style={SUR_SA_LIGNE}>{aide}</small></span> : texte}
    </label>
  )
}
