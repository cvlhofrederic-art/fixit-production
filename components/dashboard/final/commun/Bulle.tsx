'use client'

import { useEffectEvent, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, MapPin, Phone, X, type LucideIcon } from 'lucide-react'
import { estAffichee, garderLeFocusDans } from '@/components/dashboard/nouveau/garder-le-focus'
import { useFermetureParEchap } from '@/hooks/useFermetureParEchap'
import { lienAppel, normaliserTelephone } from '@/lib/crm/telephone'
import { useLocale } from '@/lib/i18n/context'
import { rendreLeFocus } from './focus'
import { INSECABLE, nombre } from './formats'
import { adoucir, animer, compter, derouler, RESSORT, surgir } from './mouvement'
import { mouvementReduit } from './pastille'

interface Information {
  libelle: string
  /** Sans valeur, la ligne ne s'affiche pas. */
  valeur: ReactNode
}

/** Ce que la bulle dit d'un rendez-vous, d'un chantier ou d'une absence. */
export interface FicheBulle {
  /** Identifiant de ce qu'elle décrit, unique dans la bulle : la fiche montrée reste la bonne quand la liste change. */
  cle: string
  icone: LucideIcon
  /** Couleur de l'icône : celle de l'agenda, ou de l'urgence d'un chantier. */
  couleur: string
  titre: ReactNode
  /** Sous le titre : référence et état, ou type et agenda. */
  detail?: ReactNode
  /** Jour, heures et durée ; un `Statut` ou une `Echeance` se range à droite. */
  quand?: ReactNode
  /** Client, téléphone, adresse, chacun avec son bouton rond (`Appeler`, `VoirSurLaCarte`). */
  lignes?: readonly (Information & { action?: ReactNode })[]
  /** De 0 à 100. */
  avancement?: number
  informations?: readonly Information[]
  /** Boutons du bas ; chacun ferme la bulle après son travail. */
  actions?: ReactNode
}

/** Une fiche, ou plusieurs que l'on feuillette sous le nom de leur liste. */
export type ContenuBulle =
  | { fiches: readonly [FicheBulle]; titre?: undefined }
  | { fiches: readonly FicheBulle[]; titre: string }

// ── Place à l'écran ──────────────────────────────────────────────────────────

/** Espace entre la bulle et son ancre, et entre la bulle et le bord de l'écran. */
const ECART = 12
/** Sur un écran trop court, la bulle garde au moins cette hauteur et son contenu défile. */
const HAUTEUR_MINIMALE = 260
/** Ce qu'on voit encore de l'ancre et de ses voisins quand l'écran a glissé pour faire de la place. */
const RESTE_DE_L_ECRAN = 44

const borner = (valeur: number, minimum: number, maximum: number): number => Math.max(minimum, Math.min(maximum, valeur))

/** Hauteur de la bulle entière, même quand son contenu défile ou pendant qu'elle change de hauteur. */
const hauteurEntiere = (bulle: HTMLElement): number =>
  Array.from(bulle.querySelectorAll<HTMLElement>(':scope>div')).reduce((total, bloc) => total + Math.max(bloc.offsetHeight, bloc.scrollHeight), 0)

function glisserLEcran(zone: HTMLElement, distance: number, bulle: HTMLElement): void {
  const depart = zone.scrollTop
  const avancer = (part: number) => { zone.scrollTop = depart + distance * part }
  if (mouvementReduit()) avancer(1)
  else derouler(340, (part) => avancer(adoucir(part)), () => bulle.isConnected && !bulle.inert)
}

/** Place d'un côté de l'ancre, en hauteur. */
interface Cote {
  libre: number
  /** Une fois l'écran glissé au mieux. */
  auMieux: number
}

/** Dessous si la bulle y tient, sinon dessus ; si elle ne tient nulle part, du côté le plus grand. */
function choisirLeCote(entiere: number, dessous: Cote, dessus: Cote): 'b' | 't' {
  if (dessous.libre >= entiere) return 'b'
  if (dessus.libre >= entiere) return 't'
  // L'écran peut glisser d'un côté comme de l'autre : le moins possible.
  const place = Math.min(dessous.auMieux, dessus.auMieux) >= entiere ? 'libre' : 'auMieux'
  return dessous[place] > dessus[place] ? 'b' : 't'
}

/** En pixels entiers : la bulle ne change pas de hauteur pour une fraction de pixel. */
interface Place {
  height: string
  top: string
}

/**
 * Place la bulle sous son ancre, ou au-dessus s'il n'y a pas la place, sans jamais sortir de l'écran ; elle garde ensuite
 * son côté. `arrivee` : elle s'ouvre ou change de fiche, et l'écran glisse juste ce qu'il faut pour qu'elle se voie
 * entière, boutons compris. Rend sa place, ou null si l'ancre n'est plus visible.
 */
function placer(bulle: HTMLElement, ancre: HTMLElement, pointe: number | undefined, arrivee: boolean): Place | null {
  const zone = ancre.closest<HTMLElement>('.v5-ct') ?? document.documentElement
  const bords = zone.getBoundingClientRect()
  // La semaine de l'agenda défile aussi de côté.
  const grille = (ancre.closest('.agg-sc') ?? zone).getBoundingClientRect()
  const r = ancre.getBoundingClientRect()
  const gauche = Math.max(r.left, bords.left, grille.left)
  const droite = Math.min(r.right, bords.right, grille.right)
  const haut = Math.max(r.top, bords.top)
  const bas = Math.min(r.bottom, bords.bottom)
  if (!ancre.isConnected || !estAffichee(ancre) || droite < gauche || bas < haut) return null

  const ecran = window.innerHeight
  const entiere = hauteurEntiere(bulle)
  const sous = ecran - bas - 2 * ECART
  const sur = haut - 2 * ECART
  const resteADefiler = zone.scrollHeight - zone.clientHeight - zone.scrollTop
  const dessous = { libre: sous, auMieux: Math.min(sous + resteADefiler, ecran - bords.top - 2 * ECART - RESTE_DE_L_ECRAN) }
  const dessus = { libre: sur, auMieux: Math.min(sur + zone.scrollTop, ecran - 2 * ECART - RESTE_DE_L_ECRAN) }
  bulle.dataset.l ??= choisirLeCote(entiere, dessous, dessus)

  const enBas = bulle.dataset.l === 'b'
  const { libre, auMieux } = enBas ? dessous : dessus
  const hauteurMaximale = Math.min(ecran - 2 * ECART, Math.max(libre, HAUTEUR_MINIMALE))
  const hauteur = Math.min(entiere, hauteurMaximale)
  const largeur = bulle.offsetWidth
  const vise = pointe === undefined ? (gauche + droite) / 2 : borner(r.left + pointe, gauche + 8, droite - 8)
  const x = borner(vise - largeur / 2, bords.left + ECART, Math.min(window.innerWidth, bords.right) - largeur - ECART)
  const y = borner(enBas ? bas + ECART : haut - ECART - hauteur, ECART, ecran - hauteur - ECART)
  // La flèche ne va pas jusqu'aux coins arrondis.
  const fleche = borner(vise - x, 22, largeur - 22)
  Object.assign(bulle.style, {
    left: `${x.toFixed(1)}px`, top: `${y.toFixed(1)}px`, maxHeight: `${hauteurMaximale}px`,
    transformOrigin: `${fleche}px ${enBas ? -8 : hauteur + 8}px`,
  })
  bulle.style.setProperty('--sx', `${fleche.toFixed(1)}px`)
  // Une bulle qui couvre son ancre n'a plus rien à montrer du doigt : pas de flèche.
  bulle.classList.toggle('sem-s', enBas ? y < bas + 4 : y + hauteur > haut - 4)

  const manque = Math.min(entiere, auMieux) - libre
  if (arrivee && manque > 3) glisserLEcran(zone, enBas ? manque : -manque, bulle)
  return { height: `${Math.round(hauteur)}px`, top: `${Math.round(y)}px` }
}

// ── Mouvement ────────────────────────────────────────────────────────────────

/** Le contenu arrive bloc par bloc, puis l'état et les boutons ronds surgissent et l'avancement se remplit. */
function entrerContenu(contenu: Element, retard: number): void {
  contenu.querySelectorAll('.bl-h>div,.bl-q,.bl-l,.bl-p,dl,.bl-f').forEach((bloc, i) =>
    animer(bloc, [{ opacity: 0, transform: 'translate(0,8px)' }, { opacity: 1, transform: 'none' }], { delay: retard + i * 36, duration: 340 }))
  surgir(contenu.querySelector('.bl-q .st,.bl-q .due b'), retard + 170, 0.6)
  contenu.querySelectorAll('.bl-a').forEach((action, i) => surgir(action, retard + 200 + i * 55, 0.4))
  const barre = contenu.querySelector<HTMLElement>('.bl-p .meter i')
  if (!barre) return
  animer(barre, [{ width: '0%' }, { width: barre.style.width }], { delay: retard + 180, duration: 1050 })
  compter(contenu.querySelector('.bl-p>b'), retard + 180, 900)
}

/** La bulle sort de son ancre, qui s'entoure d'une onde. */
function entrer(bulle: HTMLElement, ancre: HTMLElement): void {
  const depuis = bulle.dataset.l === 't' ? 10 : -10
  animer(bulle, [
    { opacity: 0, transform: `translateY(${depuis}px) scale(.6)` }, { opacity: 1, offset: 0.45 }, { opacity: 1, transform: 'none' },
  ], { duration: 420, easing: 'cubic-bezier(.3,1.32,.5,1)' })
  animer(bulle.querySelector('.bl-ic'), [{ transform: 'scale(0) rotate(-40deg)' }, { transform: 'none' }], { delay: 130, duration: 560, easing: RESSORT })
  entrerContenu(bulle, 90)
  // Une ligne de liste touche ses voisines : pas d'onde.
  if (ancre.closest('li')) return
  animer(ancre, [{ boxShadow: '0 0 0 2px rgba(13,13,13,.9)' }, { boxShadow: '0 0 0 9px rgba(13,13,13,0)' }], { duration: 480, fill: 'none' })
}

/** D'une fiche à l'autre, le contenu vient du côté où l'on va et la bulle prend sa nouvelle hauteur. */
function changerDeFiche(bulle: HTMLElement, sens: number, avant: Place, apres: Place): void {
  const contenu = bulle.querySelector('.bl-c')
  if (!contenu) return
  animer(contenu, [{ opacity: 0, transform: `translateX(${sens * 26}px)` }, { opacity: 1, transform: 'none' }], { duration: 300 })
  entrerContenu(contenu, 0)
  if (avant.height !== apres.height) animer(bulle, [{ ...avant }, { ...apres }], { duration: 260 })
}

/** Quand React l'a retirée, la bulle revient s'effacer à sa place, derrière celle qui s'ouvre peut-être au même moment. */
function sortir(bulle: HTMLElement): void {
  // Jamais placée, son ancre n'étant pas visible : personne ne l'a vue.
  if (!bulle.dataset.l) return
  const calque = bulle.parentElement
  const contenu = bulle.querySelector('.bl-c')
  const defilement = contenu?.scrollTop ?? 0
  queueMicrotask(() => {
    // Toujours dans la page : c'est l'effet que le mode strict rejoue, rien ne se ferme.
    if (!calque || !contenu || bulle.isConnected || mouvementReduit()) return
    bulle.inert = true
    document.body.prepend(calque)
    contenu.scrollTop = defilement
    const retirer = () => calque.remove()
    animer(bulle, [
      { opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${bulle.dataset.l === 't' ? 6 : -6}px) scale(.92)` },
    ], { duration: 150, easing: 'ease-in', fill: 'forwards' })?.finished.then(retirer, retirer)
  })
}

// ── Contenu ──────────────────────────────────────────────────────────────────

const renseignees = <T extends Information>(lignes: readonly T[] = []): T[] => lignes.filter(({ valeur }) => !!valeur || valeur === 0)

interface FicheProps {
  fiche: FicheBulle
  idDuTitre: string
  onFermer: () => void
}

function Fiche({ fiche, idDuTitre, onFermer }: Readonly<FicheProps>) {
  const isPt = useLocale() === 'pt'
  const { icone: Icone, couleur, titre, detail, quand, avancement, actions } = fiche
  const lignes = renseignees(fiche.lignes)
  const informations = renseignees(fiche.informations)
  const style: CSSProperties & { '--c': string } = { '--c': couleur }
  return (
    <>
      <div className="bl-c">
        <div className="bl-h">
          <span className="bl-ic" style={style}><Icone className="i" aria-hidden="true" /></span>
          <div>
            <b className="bl-t" id={idDuTitre}>{titre}</b>
            {detail && <p>{detail}</p>}
          </div>
          <button type="button" className="bl-x" aria-label={isPt ? 'Fechar' : 'Fermer'} onClick={onFermer}><X className="i" aria-hidden="true" /></button>
        </div>
        {quand && <div className="bl-q">{quand}</div>}
        {lignes.length > 0 && (
          <div className="bl-k">
            {lignes.map(({ libelle, valeur, action }, i) => (
              <div className="bl-l" key={`${i} ${libelle}`}><span><small>{libelle}</small><b>{valeur}</b></span>{action}</div>
            ))}
          </div>
        )}
        {avancement !== undefined && (
          <div className="bl-p">
            <span>{isPt ? 'Avanço' : 'Avancement'}</span>
            <div className="meter"><i style={{ width: `${avancement}%` }} /></div>
            <b>{`${nombre(avancement)}${INSECABLE}%`}</b>
          </div>
        )}
        {informations.length > 0 && (
          <dl>{informations.map(({ libelle, valeur }, i) => <div key={`${i} ${libelle}`}><dt>{libelle}</dt><dd>{valeur}</dd></div>)}</dl>
        )}
      </div>
      {actions && <div className="bl-f">{actions}</div>}
    </>
  )
}

/** Lien d'appel du premier numéro écrit : « 900 000 000 / 900 000 001 », « 900 000 000 (bureau 2) ». */
function lienDuPremierNumero(saisie: string): string | null {
  const premier = saisie.split(/[^\d\s+().-]+/).find((morceau) => /\d/.test(morceau))
  if (!premier) return null
  return lienAppel(normaliserTelephone(premier)) ?? `tel:${premier.replace(/[^\d+]/g, '')}`
}

/** Appelle le numéro : bouton jaune d'une ligne « Téléphone », absent si elle n'en contient pas. */
export function Appeler({ numero }: Readonly<{ numero: string }>) {
  const isPt = useLocale() === 'pt'
  const lien = lienDuPremierNumero(numero)
  if (!lien) return null
  return (
    <a className="bl-a y" href={lien} aria-label={`${isPt ? 'Ligar para' : 'Appeler le'} ${numero}`}>
      <Phone className="i" aria-hidden="true" />
    </a>
  )
}

/** Montre l'adresse dans Google Maps, dans un autre onglet : bouton d'une ligne « Adresse ». */
export function VoirSurLaCarte({ adresse }: Readonly<{ adresse: string }>) {
  const isPt = useLocale() === 'pt'
  return (
    <a
      className="bl-a" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adresse)}`} target="_blank" rel="noopener noreferrer"
      aria-label={isPt ? 'Ver a morada no mapa' : "Voir l'adresse sur la carte"}
    >
      <MapPin className="i" aria-hidden="true" />
    </a>
  )
}

// ── Bulle ────────────────────────────────────────────────────────────────────

interface Page {
  /** Clé de la fiche montrée. */
  fiche: string
  /** 1 vers la fiche suivante, -1 vers la précédente, 0 à l'ouverture. */
  sens: number
  /** Place de la bulle juste avant de changer de fiche ; absente à l'ouverture. */
  avant?: Place
}

interface BulleProps {
  /** Élément cliqué : la bulle s'y accroche, le suit quand l'écran défile et lui rend le focus. */
  ancre: HTMLElement
  contenu: ContenuBulle
  page: Page
  rang: number
  pointe?: number
  onPage: (page: Page) => void
  onFermer: () => void
}

/**
 * La bulle, accrochée à l'élément cliqué. Elle se ferme par Échap, sa croix, un bouton de la fiche, un clic ailleurs, ou
 * quand son ancre n'est plus visible.
 */
function Bulle({ ancre, contenu, page, rang, pointe, onPage, onFermer }: Readonly<BulleProps>) {
  const isPt = useLocale() === 'pt'
  const idDuTitre = useId()
  const boite = useRef<HTMLDivElement>(null)
  const pagePlacee = useRef<Page>(null)
  const fermer = useEffectEvent(onFermer)
  const { fiches, titre } = contenu
  useFermetureParEchap(true, onFermer)

  // À chaque rendu : la fiche, ou l'écran derrière elle, a pu changer.
  useLayoutEffect(() => {
    const bulle = boite.current
    if (!bulle) return
    const arrivee = pagePlacee.current !== page
    pagePlacee.current = page
    const place = placer(bulle, ancre, pointe, arrivee)
    if (!place) onFermer()
    else if (arrivee && page.avant) changerDeFiche(bulle, page.sens, page.avant, place)
    else if (arrivee) entrer(bulle, ancre)
  })

  useLayoutEffect(() => {
    const bulle = boite.current
    if (!bulle) return
    bulle.focus({ preventScroll: true })
    const zone = ancre.closest('.v5-ct')
    const suivre = () => { if (!placer(bulle, ancre, pointe, false)) fermer() }
    const defiler = (e: Event) => { if (!(e.target instanceof Node && bulle.contains(e.target))) suivre() }
    let largeur = window.innerWidth
    const redimensionner = () => {
      // Au téléphone, la barre d'adresse ne change que la hauteur : la bulle ne saute pas de l'autre côté.
      if (window.innerWidth !== largeur) delete bulle.dataset.l
      largeur = window.innerWidth
      suivre()
    }
    let attente: ReturnType<typeof setTimeout> | undefined
    const cliquer = (e: MouseEvent) => {
      // Juste après le clic : s'il vise l'ancre, elle trouve la bulle ouverte et la referme, au lieu de la rouvrir.
      if (e.target instanceof Node && !bulle.contains(e.target)) attente = setTimeout(() => fermer())
    }
    const ecoutes = new AbortController()
    const { signal } = ecoutes
    document.addEventListener('scroll', defiler, { capture: true, signal })
    document.addEventListener('click', cliquer, { capture: true, signal })
    window.addEventListener('resize', redimensionner, { signal })
    // L'écran finit de changer de largeur après `resize` : le menu et la barre du haut ont leurs transitions.
    const observateur = typeof ResizeObserver === 'function' ? new ResizeObserver(suivre) : null
    if (zone) observateur?.observe(zone)
    // Sur iPhone, toucher une zone vide n'envoie de clic que si un élément placé sous `body` l'écoute.
    zone?.addEventListener('click', () => {}, { signal })
    return () => {
      clearTimeout(attente)
      ecoutes.abort()
      observateur?.disconnect()
      // Fermée au clavier ou par un de ses boutons ; après un clic ailleurs, le focus est déjà parti.
      if (bulle.contains(document.activeElement)) rendreLeFocus(ancre, { preventScroll: true })
      sortir(bulle)
    }
  }, [ancre, pointe])

  // Ouverte depuis une fenêtre, la bulle répond seule à ces deux touches : la fenêtre ne reprend pas le focus et reste là.
  const presser = (e: KeyboardEvent<HTMLElement>) => {
    garderLeFocusDans(e)
    if (e.key === 'Tab') e.stopPropagation()
    if (e.key !== 'Escape') return
    e.preventDefault()
    onFermer()
  }

  const tourner = (sens: number) => {
    const { offsetHeight = 0, offsetTop = 0 } = boite.current ?? {}
    const suivante = fiches[(rang + sens + fiches.length) % fiches.length]
    if (suivante) onPage({ fiche: suivante.cle, sens, avant: { height: `${offsetHeight}px`, top: `${offsetTop}px` } })
  }

  const fiche = fiches[rang]
  return createPortal(
    <div
      className="vfx" role="presentation" onKeyDown={presser}
      // Un bouton de la fiche (écrire au client, accepter, voir le chantier) ferme la bulle ; un lien la laisse ouverte.
      onClick={(e) => { if (e.target instanceof Element && e.target.closest('.bl-l button,.bl-f button')) onFermer() }}
    >
      <div className="ag-pop bl" ref={boite} role="dialog" aria-labelledby={idDuTitre} tabIndex={-1}>
        <i className="bl-s" aria-hidden="true" />
        {fiches.length > 1 && (
          <div className="bl-pg">
            <span>{titre}</span>
            <button type="button" aria-label={isPt ? 'Anterior' : 'Précédent'} onClick={() => tourner(-1)}><ChevronLeft className="i" aria-hidden="true" /></button>
            <b aria-live="polite">{`${rang + 1}/${fiches.length}`}</b>
            <button type="button" aria-label={isPt ? 'Seguinte' : 'Suivant'} onClick={() => tourner(1)}><ChevronRight className="i" aria-hidden="true" /></button>
          </div>
        )}
        {/* key : ce qu'un bouton retient (« Confirmer ? ») ne passe pas à la fiche suivante. */}
        <Fiche key={fiche.cle} fiche={fiche} idDuTitre={idDuTitre} onFermer={onFermer} />
      </div>
    </div>,
    document.body,
  )
}

interface Ouverture<Cle> {
  /** Une bulle neuve à chaque ouverture, même pour le même élément. */
  numero: number
  cle: Cle
  ancre: HTMLElement
  pointe?: number
  page: Page
}

interface OptionsOuverture {
  /** Rang de la fiche à montrer, la première par défaut. */
  depart?: number
  /** Endroit du clic dans une ancre large (ligne d'une liste), en pixels depuis son bord gauche ; le milieu par défaut. */
  pointe?: number
}

/**
 * Bulle d'une famille d'éléments (pastilles d'un indicateur, rendez-vous d'un calendrier), chacun avec sa clé :
 * - `contenuDe` dit ce que montre un élément. La bulle suit les données de l'écran, et se retire si l'élément ou la fiche
 *   montrée disparaît (demande acceptée sur un autre appareil) ;
 * - `ouvrir` se branche sur le clic. Un second clic sur le même élément referme la bulle, sauf s'il demande une autre fiche
 *   (`depart` : les lignes d'un même jour du calendrier) ;
 * - `ouverte` est la clé de l'élément qui porte la classe `ax-bo` et `aria-expanded` ;
 * - `bulle` se rend à la fin de l'écran, hors de tout élément cliquable.
 */
export function useBulle<Cle extends string | number>(contenuDe: (cle: Cle) => ContenuBulle | undefined) {
  const [ouverture, setOuverture] = useState<Ouverture<Cle> | null>(null)
  const contenu = ouverture ? contenuDe(ouverture.cle) : undefined
  const rang = contenu?.fiches.findIndex(({ cle }) => cle === ouverture?.page.fiche) ?? -1
  // Plus rien à montrer : fermée pour de bon, elle ne reviendra pas d'elle-même.
  if (ouverture && rang === -1) setOuverture(null)
  const ouverte = ouverture?.cle
  const ouvrir = (cle: Cle, ancre: HTMLElement, { depart, pointe }: OptionsOuverture = {}) => {
    const demande = Math.max(0, depart ?? 0)
    const fiche = contenuDe(cle)?.fiches[demande]
    const deja = cle === ouverte && (depart === undefined || demande === rang)
    if (!fiche || deja) setOuverture(null)
    else setOuverture({ numero: (ouverture?.numero ?? 0) + 1, cle, ancre, pointe, page: { fiche: fiche.cle, sens: 0 } })
  }
  return {
    ouverte,
    ouvrir,
    bulle: ouverture && contenu && rang !== -1 && (
      <Bulle
        key={ouverture.numero} ancre={ouverture.ancre} contenu={contenu} page={ouverture.page} rang={rang} pointe={ouverture.pointe}
        onPage={(page) => setOuverture({ ...ouverture, page })} onFermer={() => setOuverture(null)}
      />
    ),
  }
}

/**
 * Vrai pendant le clic qui va refermer une bulle. Comme dans la maquette, un créneau vide de l'agenda n'ouvre alors pas son
 * formulaire ; les boutons et les liens, eux, répondent au même clic.
 */
export const fermeUneBulle = (): boolean => document.querySelector('.ag-pop:not([inert])') !== null
