'use client'

import { useEffect, useRef, useState, type ComponentType, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { ConfirmationNomsProvider } from '@/components/administrateur-judiciaire/ia/ConfirmationNoms'
import { useFixy } from '@/components/administrateur-judiciaire/modules/agents-ia/fixy/useFixy'
import { TableauDeBordModule } from '@/components/administrateur-judiciaire/modules/mandat/TableauDeBordModule'
import { REGISTRE_ECRANS, statutEcran } from '@/components/administrateur-judiciaire/modules/registry'
import { BarreRecherche, raccourciPaletteNavigateur } from '@/components/administrateur-judiciaire/shell/BarreRecherche'
import { DemoBanner } from '@/components/administrateur-judiciaire/shell/DemoBanner'
import { FixyLauncher } from '@/components/administrateur-judiciaire/shell/FixyLauncher'
import { useCoproParDefautMemorisee } from '@/components/administrateur-judiciaire/shell/memoire-copro'
import {
  LIBELLES_GROUPES_PALETTE,
  LIBELLES_ROUTES,
  ROUTE_ACCUEIL,
  ROUTE_SOUS_TITRE,
  SECTIONS_NAVIGATION,
  routeRedirigee,
  type EntreeNavigation,
  type SectionNavigation,
} from '@/components/administrateur-judiciaire/shell/nav-config'
import { naviguerVers, routeCourante } from '@/components/administrateur-judiciaire/shell/navigation'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { SelecteurCoproGlobal } from '@/components/administrateur-judiciaire/shell/SelecteurCoproGlobal'
import { SELECTEUR_FOCUSABLES, surActivationClavier } from '@/components/administrateur-judiciaire/ui/clavier'
import { champCoproprieteChoisie, useCoproChoisie } from '@/components/administrateur-judiciaire/ui/copro-choisie'
import { FormModal, type ChampFormModal } from '@/components/administrateur-judiciaire/ui/FormModal'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import { marquerNotificationLiaisonVue, marquerVuParAj } from '@/lib/liaison-copro-aj/stockage'
import LienPanneauAdmin from '@/components/common/LienPanneauAdmin'
import LienVitfixSignal from '@/components/common/LienVitfixSignal'
import {
  useDonneesCadre,
  useNomsCoproprietesSelonMode,
  useNomsPrestatairesSelonMode,
} from '@/lib/administrateur-judiciaire/db/hooks'
import { useIndexRecherche } from '@/lib/administrateur-judiciaire/db/use-index-recherche'
import { fermerSession } from '@/lib/administrateur-judiciaire/deconnexion'
import { NOTIFICATIONS_LUES_INITIALES_DEMO } from '@/lib/administrateur-judiciaire/donnees-selon-mode'
import {
  rechercherDansIndex,
  type EntreeIndexRecherche,
  type SelectionEntreeIndex,
} from '@/lib/administrateur-judiciaire/domain/recherche'
import { ROLES_CABINET, type RoleCabinet } from '@/lib/administrateur-judiciaire/domain/roles-cabinet'
import { AUJOURDHUI, MODE_ACTIF } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Coque de l'application : bandeau de mode, lanceur Fixy, barre latérale (récents, favoris, sections repliables,
 * épingles), barre du haut (fil d'Ariane, statut de l'écran, rôle, date, notifications, nouvelle intervention),
 * zone de contenu routée par l'ancre d'URL et palette de commandes (⌘K / Ctrl+K).
 */

// ── Préférences conservées dans ce navigateur ─────────────────────────────────────────────────────────────────────

const CLE_ROLE = 'vitfix.aj.role'
const CLE_SECTIONS_REPLIEES = 'vitfix.aj.collapsed'
const CLE_FAVORIS = 'vitfix.aj.favorites'
const CLE_RECENTS = 'vitfix.aj.recents'

/** Nombre maximal de favoris : au-delà, l'ajout est ignoré. */
const NB_FAVORIS_MAX = 8
/** Nombre de routes récentes conservées (« logout » exclu). */
const NB_RECENTS_MAX = 5


/** Rôle conservé, sans contrôle de la valeur (comme la maquette) ; « Direction » par défaut. */
function lireRoleStocke(): RoleCabinet {
  try {
    return (localStorage.getItem(CLE_ROLE) || 'Direction') as RoleCabinet
  } catch {
    // localStorage inaccessible (navigation privée, stockage bloqué) : rôle par défaut.
    return 'Direction'
  }
}

/** Valeur JSON conservée ; texteParDefaut est analysé si la clé est absente, repli si la lecture échoue. */
function lireJsonStocke<T>(cle: string, texteParDefaut: string, repli: T): T {
  try {
    return JSON.parse(localStorage.getItem(cle) || texteParDefaut) as T
  } catch {
    // localStorage inaccessible ou valeur illisible : valeur de repli.
    return repli
  }
}

function enregistrerStocke(cle: string, valeur: string): void {
  try {
    localStorage.setItem(cle, valeur)
  } catch {
    // localStorage inaccessible ou plein : la préférence ne sera pas conservée au rechargement.
  }
}

/** Élément qui a le focus ; null s'il n'y en a pas (focus sur le document). */
const elementFocalise = (): HTMLElement | null =>
  document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null

/** Focus rendu après la palette : à cet élément s'il est encore affiché, sinon au contenu principal. */
function rendreFocusApresPalette(element: HTMLElement | null): void {
  const cible = element?.isConnected ? element : document.getElementById('main')
  cible?.focus()
}

const estPresent = <T,>(valeur: T | null | undefined): valeur is T => Boolean(valeur)

/**
 * Registre des écrans sans prototype (correctif, absent de la maquette) : seules ses clés propres désignent un écran,
 * une clé héritée d'Object.prototype (#constructor, #valueOf, #__proto__…) y est absente et traitée comme une ancre
 * inconnue au lieu d'être rendue comme un écran.
 */
const ECRANS_PAR_ANCRE: Record<string, ComponentType | undefined> = Object.assign(Object.create(null), REGISTRE_ECRANS)

// ── Barre latérale ────────────────────────────────────────────────────────────────────────────────────────────────

/** Groupe de la barre latérale : section de la configuration, ou groupe « virtuel » Récents / Favoris (sans épingles). */
export interface GroupeNavigation extends SectionNavigation {
  virtual?: boolean
}

/** Première entrée de navigation portant cette route (sous-titres compris), ou null. */
function trouverEntreeNavigation(route: string): EntreeNavigation | null {
  for (const section of SECTIONS_NAVIGATION) for (const entree of section.items) if (entree[0] === route) return entree
  return null
}

/** Groupes affichés : « Récents » puis « Favoris » (s'ils ont des entrées connues), puis les sections. */
export function construireGroupesNavigation(recents: readonly string[], favoris: readonly string[]): GroupeNavigation[] {
  const groupesVirtuels: GroupeNavigation[] = []
  if (recents.length > 0) {
    const entrees = recents.map((route) => trouverEntreeNavigation(route)).filter(estPresent)
    if (entrees.length)
      groupesVirtuels.push({
        title: 'Récents',
        items: entrees,
        virtual: true,
      })
  }
  if (favoris.length > 0) {
    const entrees = favoris.map((route) => trouverEntreeNavigation(route)).filter(estPresent)
    if (entrees.length)
      groupesVirtuels.push({
        title: 'Favoris',
        items: entrees,
        virtual: true,
      })
  }
  return [...groupesVirtuels, ...SECTIONS_NAVIGATION]
}

// ── Palette de commandes ──────────────────────────────────────────────────────────────────────────────────────────

/** Module proposé par la palette (toute entrée de navigation hors sous-titres, « Déconnexion » comprise). */
export interface ModulePalette {
  id: string
  label: string
  icon?: string
  section: string
}

/**
 * Élément de la palette : module ou entrée de l'index de recherche. _group : groupe d'affichage (« modules »,
 * type d'entrée d'index, « recents », « favorites », « all ») ; _s : score quand une requête est saisie.
 */
export interface ElementPalette extends ModulePalette {
  _group: string
  _s?: number
  route?: string
  selection?: SelectionEntreeIndex
}

interface ElementPaletteIndexe extends ElementPalette {
  /** Position dans la liste complète (focus clavier). */
  _i: number
}

interface GroupePalette {
  id: string
  items: ElementPaletteIndexe[]
}

export const MODULES_PALETTE: ModulePalette[] = SECTIONS_NAVIGATION.flatMap((section) =>
  section.items
    .filter((entree) => entree[0] !== ROUTE_SOUS_TITRE)
    .map((entree) => ({
      id: entree[0],
      label: entree[1],
      icon: entree[2],
      section: section.title,
    })),
)

/**
 * Score d'un module pour une requête déjà en minuscules : libellé identique 1000, préfixe 800, contenu 500, section 300,
 * sous-séquence du libellé 100, sinon 0. Sans suppression des accents (contrairement à l'index de recherche).
 */
export function scorerModule(libelle: string, section: string, requete: string): number {
  if (!requete) return 0
  const libelleMinuscules = libelle.toLowerCase(),
    sectionMinuscules = section.toLowerCase()
  if (libelleMinuscules === requete) return 1e3
  if (libelleMinuscules.startsWith(requete)) return 800
  if (libelleMinuscules.includes(requete)) return 500
  if (sectionMinuscules.includes(requete)) return 300
  let i = 0,
    trouves = 0
  for (; i < libelleMinuscules.length && trouves < requete.length; ) {
    if (libelleMinuscules[i] === requete[trouves]) trouves++
    i++
  }
  return trouves === requete.length ? 100 : 0
}

/** « Déconnexion » passe après tout le reste tant que son libellé n'est pas tapé en entier : « déc » puis Entrée ne ferme pas la session. */
function scoreDansPalette(module: { id: string; label: string; section: string }, requete: string): number {
  const score = scorerModule(module.label, module.section, requete)
  return module.id === 'logout' && score < 1e3 ? Math.min(score, 1) : score
}

/**
 * Éléments de la palette. Avec une requête (déjà réduite et en minuscules) : modules notés et 14 entrées de l'index au
 * plus, triés par score décroissant (tri stable), 18 au plus. Sans requête : récents, favoris hors récents, puis modules
 * jusqu'à 12 éléments ; au-delà de 12 récents et favoris, slice reçoit une borne négative et renvoie presque tous les
 * modules (comportement de la maquette).
 */
export function construireElementsPalette(
  requete: string,
  index: EntreeIndexRecherche[],
  recents: readonly string[],
  favoris: readonly string[],
): ElementPalette[] {
  if (requete) {
    const modules = MODULES_PALETTE.map((module) => ({
      ...module,
      _s: scoreDansPalette(module, requete),
      _group: 'modules',
    })).filter((module) => module._s > 0)
    const entreesIndex = rechercherDansIndex(index, requete, 14).map((entree) => ({
      ...entree,
      section: entree.sub,
      _group: entree.type,
    }))
    return [...modules, ...entreesIndex].sort((a, b) => b._s - a._s).slice(0, 18)
  }
  const dejaProposes = new Set<string>()
  const elementsRecents = recents
    .map((id) => MODULES_PALETTE.find((module) => module.id === id))
    .filter(estPresent)
    .map((module) => ({
      ...module,
      _group: 'recents',
    }))
  elementsRecents.forEach((element) => dejaProposes.add(element.id))
  const elementsFavoris = favoris
    .map((id) => MODULES_PALETTE.find((module) => module.id === id))
    .filter(estPresent)
    .filter((module) => !dejaProposes.has(module.id))
    .map((module) => ({
      ...module,
      _group: 'favorites',
    }))
  elementsFavoris.forEach((element) => dejaProposes.add(element.id))
  const autresModules = MODULES_PALETTE.filter((module) => !dejaProposes.has(module.id))
    .slice(0, 12 - elementsRecents.length - elementsFavoris.length)
    .map((module) => ({
      ...module,
      _group: 'all',
    }))
  return [...elementsRecents, ...elementsFavoris, ...autresModules]
}

interface PaletteCommandesProps {
  elements: ElementPalette[]
  requete: string
  /** Requête réduite et en minuscules : le titre du groupe « modules » est masqué quand elle n'est pas vide. */
  requeteNormalisee: string
  /** Index focalisé (non borné vers le bas : borné ici au dernier élément). */
  indexFocalise: number
  onChangerRequete: (requete: string) => void
  onFocaliser: (index: number) => void
  onChoisir: (element: ElementPalette) => void
  onFermer: () => void
}

/** Palette de commandes : champ de recherche, éléments groupés (groupes consécutifs de même _group), pied d'aide. */
function PaletteCommandes({
  elements,
  requete,
  requeteNormalisee,
  indexFocalise,
  onChangerRequete,
  onFocaliser,
  onChoisir,
  onFermer,
}: PaletteCommandesProps) {
  const indexActif = Math.min(indexFocalise, elements.length - 1)
  const groupes: GroupePalette[] = []
  elements.forEach((element, position) => {
    const idGroupe = element._group || 'results'
    const dernierGroupe = groupes[groupes.length - 1]
    if (dernierGroupe && dernierGroupe.id === idGroupe)
      dernierGroupe.items.push({
        ...element,
        _i: position,
      })
    else
      groupes.push({
        id: idGroupe,
        items: [
          {
            ...element,
            _i: position,
          },
        ],
      })
  })
  const validerSurEntree = (evenement: ReactKeyboardEvent<HTMLInputElement>) => {
    if (evenement.key === 'Enter' && elements[indexActif]) {
      evenement.preventDefault()
      onChoisir(elements[indexActif])
    }
  }

  // Équivalent clavier du clic sur le fond. Échap est aussi écouté sur window (basculerPalette) : même effet.
  const fermerSurEchap = (evenement: ReactKeyboardEvent<HTMLDivElement>) => {
    if (evenement.key === 'Escape') onFermer()
  }

  return (
    <div
      className="cmdk-backdrop"
      onClick={onFermer}
      onKeyDown={fermerSurEchap}
      role="dialog"
      aria-modal="true"
      aria-label="Palette de commandes"
    >
      {/* Le panneau ne fait qu'arrêter les clics qui remontent vers le fond : aucun rôle interactif. */}
      <div className="cmdk-panel" onClick={(evenement) => evenement.stopPropagation()} role="presentation">
        <div className="cmdk-input-row">
          <Icon
            name="search"
            style={{
              width: 16,
              height: 16,
              color: 'var(--navy-400)',
            }}
            aria-hidden="true"
          />
          <input
            autoFocus
            value={requete}
            onChange={(evenement) => onChangerRequete(evenement.target.value)}
            onKeyDown={validerSurEntree}
            placeholder="Rechercher une copropriété, une personne, un lot, un prestataire, une échéance, un acte, un module…"
            aria-label="Rechercher"
            className="cmdk-input"
          />
          <kbd className="cmdk-kbd">ESC</kbd>
        </div>
        <div className="cmdk-list" role="listbox">
          {elements.length === 0 && (
            <div className="cmdk-empty">
              <Icon name="search" aria-hidden="true" />
              <div>Aucun résultat pour «{requete}»</div>
            </div>
          )}
          {groupes.map((groupe, indexGroupe) => (
            <div className="cmdk-group" key={indexGroupe}>
              {(!requeteNormalisee || groupe.id !== 'modules') && (
                <div className="cmdk-group-title">{LIBELLES_GROUPES_PALETTE[groupe.id] || groupe.id}</div>
              )}
              {groupe.items.map((element) => (
                <button
                  role="option"
                  aria-selected={element._i === indexActif}
                  onClick={() => onChoisir(element)}
                  onMouseEnter={() => onFocaliser(element._i)}
                  className={`cmdk-item ${element._i === indexActif ? 'is-focused' : ''}`}
                  key={element._i}
                >
                  <Icon
                    name={element.icon}
                    style={{
                      width: 16,
                      height: 16,
                      color: 'var(--navy-500)',
                    }}
                    aria-hidden="true"
                  />
                  <div className="cmdk-item-body">
                    <div className="cmdk-item-label">{element.label}</div>
                    <div className="cmdk-item-section">{element.section}</div>
                  </div>
                  {element._group === 'favorites' && (
                    <Icon
                      name="star"
                      style={{
                        width: 13,
                        height: 13,
                        color: 'var(--gold-500)',
                      }}
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    name="arrow"
                    style={{
                      width: 13,
                      height: 13,
                      color: 'var(--navy-200)',
                    }}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="cmdk-foot">
          <span>
            <kbd className="cmdk-kbd-sm">↑↓</kbd>
            Naviguer
          </span>
          <span>
            <kbd className="cmdk-kbd-sm">↵</kbd>
            Sélectionner
          </span>
          <span>
            <kbd className="cmdk-kbd-sm">⌘K</kbd>
            Ouvrir
          </span>
          <span>
            <kbd className="cmdk-kbd-sm">ESC</kbd>
            Fermer
          </span>
        </div>
      </div>
    </div>
  )
}

// ── Nouvelle intervention ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * Champs du formulaire ; copropriétés et prestataires : démonstration en démo, base en mode réel. La copropriété
 * choisie en haut de page est proposée par défaut.
 */
const champsNouvelOrdreDeService = (
  nomsCoproprietes: string[],
  nomsPrestataires: string[],
  nomCoproChoisie: string | null,
): ChampFormModal[] => [
  champCoproprieteChoisie<ChampFormModal>(nomCoproChoisie, {
    label: 'Copropriété',
    type: 'select',
    options: nomsCoproprietes,
    full: true,
  }),
  {
    label: 'Objet',
    required: true,
    full: true,
  },
  {
    label: 'Prestataire',
    type: 'select',
    options: nomsPrestataires,
  },
  {
    label: 'Urgence',
    type: 'select',
    options: ['Normale', 'Prioritaire', 'Urgence'],
  },
  {
    label: 'Description',
    type: 'textarea',
    full: true,
  },
]

// ── Shell ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export function Shell() {
  const { push } = useToast()
  const [route, setRoute] = useState(ROUTE_ACCUEIL)
  const [role, setRole] = useState<RoleCabinet>(lireRoleStocke)
  const [sectionsRepliees, setSectionsRepliees] = useState<Record<string, boolean>>(() =>
    lireJsonStocke<Record<string, boolean>>(CLE_SECTIONS_REPLIEES, '{}', {}),
  )
  const [paletteOuverte, setPaletteOuverte] = useState(false)
  const [requete, setRequete] = useState('')
  const [indexFocalise, setIndexFocalise] = useState(0)
  const [notificationsOuvertes, setNotificationsOuvertes] = useState(false)
  const [notificationsLues, setNotificationsLues] = useState<Set<string>>(
    () => new Set(MODE_ACTIF === 'demo' ? NOTIFICATIONS_LUES_INITIALES_DEMO : []),
  )
  const { notifications: notificationsCentre, idsLusBase, alerteLecture } = useDonneesCadre()
  const nomsCoproprietes = useNomsCoproprietesSelonMode()
  const nomsPrestataires = useNomsPrestatairesSelonMode()
  /** Lue dans cette session, ou (mode réel) marquée lue dans la base. */
  const estLue = (id: string) => notificationsLues.has(id) || idsLusBase.includes(id)
  const [menuMobileOuvert, setMenuMobileOuvert] = useState(false)
  const [interventionOuverte, setInterventionOuverte] = useState(false)
  const [favoris, setFavoris] = useState<string[]>(() => lireJsonStocke<string[]>(CLE_FAVORIS, '[]', []))
  const [recents, setRecents] = useState<string[]>(() => lireJsonStocke<string[]>(CLE_RECENTS, '[]', []))
  const notificationsRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLElement>(null)
  const boutonMenuRef = useRef<HTMLButtonElement>(null)
  const menuEtaitOuvertRef = useRef(false)
  const boutonNotificationsRef = useRef<HTMLButtonElement>(null)
  /** Ouverture de la palette, lue par l'écouteur clavier global (installé une seule fois). */
  const paletteOuverteRef = useRef(false)
  /** Élément focalisé à l'ouverture de la palette, qui reprend le focus à sa fermeture ; null : le contenu principal. */
  const focusAvantPaletteRef = useRef<HTMLElement | null>(null)
  const nbNonLues = notificationsCentre.filter((notification) => !estLue(notification.id)).length
  // Une route absente du registre retombe sur le tableau de bord.
  const Ecran = ECRANS_PAR_ANCRE[route] || TableauDeBordModule

  useEffect(() => {
    const etaitOuverte = paletteOuverteRef.current
    paletteOuverteRef.current = paletteOuverte
    // Palette refermée : le focus revient d'où elle a été ouverte (barre de recherche, loupe, menu), ou au contenu
    // principal après une navigation ou si cet élément a disparu.
    if (etaitOuverte && !paletteOuverte) rendreFocusApresPalette(focusAvantPaletteRef.current)
  }, [paletteOuverte])

  useEffect(() => {
    // L'ancre n'est retenue que si elle désigne, après redirection, un écran du registre. Une route retirée du menu
    // (#cockpit) ouvre sa remplaçante ; l'ancre est corrigée sans nouvelle entrée d'historique ni « hashchange ».
    const suivreAncre = () => {
      const ancre = routeCourante()
      const routeAncre = routeRedirigee(ancre)
      if (!routeAncre || !ECRANS_PAR_ANCRE[routeAncre]) return
      if (routeAncre !== ancre) window.history.replaceState(window.history.state, '', `#${routeAncre}`)
      setRoute(routeAncre)
    }
    suivreAncre()
    window.addEventListener('hashchange', suivreAncre)
    return () => window.removeEventListener('hashchange', suivreAncre)
  }, [])

  useEffect(() => {
    const basculerPalette = (evenement: KeyboardEvent) => {
      if ((evenement.metaKey || evenement.ctrlKey) && evenement.key.toLowerCase() === 'k') {
        evenement.preventDefault()
        if (!paletteOuverteRef.current) focusAvantPaletteRef.current = elementFocalise()
        setPaletteOuverte((ouverte) => !ouverte)
      }
      if (evenement.key === 'Escape') setPaletteOuverte(false)
    }
    // ↓ n'est pas borné ici : l'index est borné au rendu de la palette (comportement de la maquette).
    const deplacerFocus = (evenement: KeyboardEvent) => {
      if (!paletteOuverteRef.current) return
      if (evenement.key === 'ArrowDown') {
        evenement.preventDefault()
        setIndexFocalise((index) => index + 1)
      } else if (evenement.key === 'ArrowUp') {
        evenement.preventDefault()
        setIndexFocalise((index) => Math.max(0, index - 1))
      }
    }
    window.addEventListener('keydown', deplacerFocus)
    window.addEventListener('keydown', basculerPalette)
    return () => {
      window.removeEventListener('keydown', basculerPalette)
      window.removeEventListener('keydown', deplacerFocus)
    }
  }, [])

  useEffect(() => {
    enregistrerStocke(CLE_SECTIONS_REPLIEES, JSON.stringify(sectionsRepliees))
  }, [sectionsRepliees])

  useEffect(() => {
    enregistrerStocke(CLE_FAVORIS, JSON.stringify(favoris))
  }, [favoris])

  useEffect(() => {
    enregistrerStocke(CLE_RECENTS, JSON.stringify(recents))
  }, [recents])

  useEffect(() => {
    // Le menu mobile se referme à chaque changement d'écran (effet de la maquette, conservé tel quel).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMenuMobileOuvert(false)
  }, [route])

  useEffect(() => {
    // Menu ouvert : le focus va sur la première entrée de navigation visible (un groupe replié n'affiche que son
    // titre), sinon sur le premier élément du menu qui le reçoit (décision du 27/11/2026 du référent métier, point 1
    // de la page de #842). Menu refermé avec le focus dedans, ou déjà perdu sur la page (élément devenu masqué) : le menu
    // fermé est masqué (visibility:hidden, aj-correctifs.css) et le focus tomberait sur le document ; il revient au bouton
    // ☰. Déclaré après l'effet de la palette : si elle se referme en même temps, le focus qu'elle vient de rendre à un
    // élément du menu est repris ici.
    const etaitOuvert = menuEtaitOuvertRef.current
    menuEtaitOuvertRef.current = menuMobileOuvert
    const menu = menuRef.current
    if (!etaitOuvert && menuMobileOuvert) {
      const cible =
        menu?.querySelector<HTMLElement>('.nav-group:not(.collapsed) .nav-item') ?? menu?.querySelector<HTMLElement>(SELECTEUR_FOCUSABLES)
      cible?.focus()
    } else if (etaitOuvert && !menuMobileOuvert && (menu?.contains(document.activeElement) || document.activeElement === document.body)) {
      boutonMenuRef.current?.focus()
    }
  }, [menuMobileOuvert])

  useEffect(() => {
    if (!menuMobileOuvert) return
    document.body.style.overflow = 'hidden'
    const fermerSurEchap = (evenement: KeyboardEvent) => {
      if (evenement.key === 'Escape') setMenuMobileOuvert(false)
    }
    window.addEventListener('keydown', fermerSurEchap)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', fermerSurEchap)
    }
  }, [menuMobileOuvert])

  useEffect(() => {
    if (!notificationsOuvertes) return
    const fermerSiClicExterieur = (evenement: MouseEvent) => {
      if (notificationsRef.current && !notificationsRef.current.contains(evenement.target as Node | null))
        setNotificationsOuvertes(false)
    }
    // Échap referme le panneau et rend le focus à la cloche.
    const fermerSurEchap = (evenement: KeyboardEvent) => {
      if (evenement.key === 'Escape') {
        setNotificationsOuvertes(false)
        boutonNotificationsRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', fermerSiClicExterieur)
    document.addEventListener('keydown', fermerSurEchap)
    return () => {
      document.removeEventListener('mousedown', fermerSiClicExterieur)
      document.removeEventListener('keydown', fermerSurEchap)
    }
  }, [notificationsOuvertes])

  useEffect(() => {
    // Le focus revient au premier élément quand la requête change ou que la palette s'ouvre / se ferme
    // (effet de la maquette, conservé tel quel).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIndexFocalise(0)
  }, [requete, paletteOuverte])

  const indexRecherche = useIndexRecherche()
  const fixy = useFixy()
  const nbCopros = fixy.p.copros.length
  const selection = useSelectionDossier()
  // Copropriété du sélecteur du haut de page : copropriété par défaut, puis mémoire de chaque choix.
  useCoproParDefautMemorisee()
  const { nom: nomCoproChoisie } = useCoproChoisie()

  /**
   * Ouvre la palette en retenant l'élément focalisé (il reprend le focus à la fermeture) ; `texte` remplace la
   * recherche en cours (barre de recherche, loupe : une nouvelle recherche), sinon elle est gardée.
   */
  const ouvrirPalette = (texte?: string) => {
    if (!paletteOuverteRef.current) focusAvantPaletteRef.current = elementFocalise()
    if (texte !== undefined) setRequete(texte)
    setPaletteOuverte(true)
  }

  const changerRole = (nouveauRole: RoleCabinet) => {
    setRole(nouveauRole)
    enregistrerStocke(CLE_ROLE, nouveauRole)
  }

  const marquerLue = (id: string) =>
    setNotificationsLues((lues) => {
      const suivantes = new Set(lues)
      suivantes.add(id)
      return suivantes
    })

  const toutMarquerLu = () => {
    setNotificationsLues(new Set(notificationsCentre.map((notification) => notification.id)))
    // Échanges du portail copropriétaire : vus, et enregistrés comme tels (ils restent lus au rechargement).
    marquerVuParAj()
  }

  const basculerSection = (titre: string) =>
    setSectionsRepliees((repliees) => ({
      ...repliees,
      [titre]: !repliees[titre],
    }))

  const basculerFavori = (id: string) =>
    setFavoris((actuels) =>
      actuels.includes(id)
        ? actuels.filter((favori) => favori !== id)
        : actuels.length >= NB_FAVORIS_MAX
          ? actuels
          : [...actuels, id],
    )

  const ajouterRecent = (id: string) => {
    if (id !== 'logout') setRecents((actuels) => [id, ...actuels.filter((recent) => recent !== id)].slice(0, NB_RECENTS_MAX))
  }

  /** Vrai dès le clic sur « Déconnexion » : un second clic est ignoré jusqu'à la réponse. */
  const deconnexionEnCours = useRef(false)
  /** Ferme la session et quitte le module ; si elle n'a pas pu être fermée, le dit et reste sur l'écran. */
  const deconnecter = async () => {
    if (deconnexionEnCours.current) return
    deconnexionEnCours.current = true
    if (await fermerSession()) return
    deconnexionEnCours.current = false
    push({
      kind: 'error',
      title: 'Déconnexion impossible',
      desc: 'Votre session est toujours ouverte dans ce navigateur. Vérifiez la connexion au réseau, puis réessayez.',
    })
  }

  /**
   * Ouvre un écran ; « logout » (menu et palette) ferme la session. Une route retirée du menu (« cockpit », cible des
   * actes pré-rédigés de l'index) ouvre sa remplaçante, mémorisée comme récente à sa place.
   */
  const naviguer = (cible: string) => {
    if (cible === 'logout') {
      void deconnecter()
      return
    }
    const routeCible = routeRedirigee(cible)
    ajouterRecent(routeCible)
    naviguerVers(routeCible)
    setRoute(routeCible)
    // Depuis la palette : à sa fermeture, le focus va au contenu de l'écran ouvert.
    focusAvantPaletteRef.current = null
    window.scrollTo(0, 0)
    setPaletteOuverte(false)
  }

  /** Un résultat de l'index sélectionne d'abord son dossier (copropriété, copropriétaire), puis ouvre son écran. */
  const choisirElementPalette = (element: ElementPalette) => {
    if (element.selection) {
      if (element.selection.code) selection.choisirCopro(element.selection.code)
      if (element.selection.coproprietaireId) selection.choisirPersonne(element.selection.coproprietaireId)
    }
    naviguer(element.route || element.id)
  }

  /**
   * Compteur affiché : copropriétés de la base pour « copros » et « mandats », rappels de Fixy pour la page d'accueil
   * (pastille reprise de l'ancienne entrée « Aujourd'hui »).
   */
  const compteurEntree = (routeEntree: string, compteurStatique: number | null | undefined) =>
    routeEntree === 'copros' || routeEntree === 'mandats'
      ? nbCopros || compteurStatique
      : (routeEntree === ROUTE_ACCUEIL && fixy.veille.length) || compteurStatique

  const requeteNormalisee = requete.trim().toLowerCase()
  const elementsPalette = construireElementsPalette(requeteNormalisee, indexRecherche, recents, favoris)
  const groupesNavigation = construireGroupesNavigation(recents, favoris)
  const statut = statutEcran(route)

  return (
    <>
      <DemoBanner />
      <FixyLauncher route={route} fixy={fixy} />
      <div className="app">
        <aside
          ref={menuRef}
          id="menu-principal"
          className={`sidebar ${menuMobileOuvert ? 'is-open' : ''}`}
          aria-label="Navigation principale"
        >
          <div className="brand">
            <div className="mark">V</div>
            <div>
              <div className="name">VitFix Pro</div>
              <div className="role">Syndic judiciaire</div>
            </div>
          </div>
          <button
            className="side-search"
            onClick={() => ouvrirPalette()}
            aria-label="Ouvrir la palette de commandes"
            style={{
              textAlign: 'left',
              cursor: 'pointer',
            }}
          >
            <Icon
              name="search"
              style={{
                width: 14,
                height: 14,
              }}
              aria-hidden="true"
            />
            <span>Rechercher…</span>
            <kbd>⌘K</kbd>
          </button>
          {groupesNavigation.map((groupe, indexGroupe) => {
            const replie = !!sectionsRepliees[groupe.title]
            // Groupe replié qui contient la page ouverte : pastille dorée sur son titre, annoncée aux lecteurs d'écran
            // (décision du 07/12/2026 du référent métier, #955 · c1, réponse C). « Favoris » et « Récents » repliés
            // n'avaient déjà que leur titre : ils ne changent pas.
            const pageOuverteDansGroupeReplie =
              replie && !groupe.virtual && groupe.items.some((entree) => entree[0] === route)
            return (
              <div
                className={`nav-group ${replie ? 'collapsed' : ''} ${groupe.virtual ? 'nav-group--virtual' : ''}`}
                key={`${groupe.virtual ? 'v' : 'r'}-${indexGroupe}`}
              >
                <h6
                  onClick={() => basculerSection(groupe.title)}
                  onKeyDown={surActivationClavier(() => basculerSection(groupe.title))}
                  role="button"
                  tabIndex={0}
                  aria-expanded={!replie}
                >
                  <span>{groupe.title}</span>
                  {pageOuverteDansGroupeReplie && (
                    <>
                      <span className="nav-pastille-page" aria-hidden="true" />
                      <span className="sr-only">, contient la page ouverte</span>
                    </>
                  )}
                  <span className="caret">▼</span>
                </h6>
                {/* Groupe replié : seul son titre reste, sans sous-titres, entrées ni étoiles « favoris », que Tab ne
                    parcourt donc plus (décision du 02/12/2026 du référent métier, #859 · 3). */}
                {!replie && groupe.items.map((entree, indexEntree) => {
                  if (entree[0] === ROUTE_SOUS_TITRE)
                    return (
                      <div className="nav-subheader" role="presentation" key={indexEntree}>
                        <span>{entree[1]}</span>
                      </div>
                    )
                  const estFavori = favoris.includes(entree[0])
                  const actif = route === entree[0]
                  const compteur = compteurEntree(entree[0], entree[3])
                  return (
                    <div className={`nav-item-row ${actif ? 'active' : ''}`} key={indexEntree}>
                      <button className={`nav-item ${actif ? 'active' : ''}`} onClick={() => naviguer(entree[0])}>
                        <Icon name={entree[2]} aria-hidden="true" />
                        <span>{entree[1]}</span>
                        {compteur != null && <span className="count">{compteur}</span>}
                        {entree[4] && <span className="dot-st" aria-label="État actif" />}
                      </button>
                      {!groupe.virtual && entree[0] !== 'logout' && (
                        <button
                          className={`nav-pin ${estFavori ? 'is-active' : ''}`}
                          onClick={(evenement) => {
                            evenement.stopPropagation()
                            basculerFavori(entree[0])
                          }}
                          aria-label={estFavori ? `Retirer ${entree[1]} des favoris` : `Ajouter ${entree[1]} aux favoris`}
                          aria-pressed={estFavori}
                        >
                          <Icon name="star" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })}
          <div className="side-foot">
            <button
              className="user-chip"
              onClick={() => naviguer('parametres')}
              style={{
                cursor: 'pointer',
                textAlign: 'left',
                width: '100%',
                border: 'none',
                background: 'transparent',
              }}
            >
              <div className="av">CD</div>
              <div className="who">
                <b>Cabinet Delaunay</b>
                <span>TJ NANTERRE</span>
              </div>
              <Icon
                name="chevronDown"
                style={{
                  width: 14,
                  height: 14,
                  marginLeft: 'auto',
                  color: 'var(--navy-200)',
                }}
                aria-hidden="true"
              />
            </button>
            {/* Super_admin (ou « vue en tant que ») seulement : retour au sélecteur de tableaux de bord. */}
            <LienPanneauAdmin className="nav-item" style={{ marginTop: 8, textDecoration: 'none' }}>
              <Icon name="shield" aria-hidden="true" />
              <span>Panneau admin</span>
            </LienPanneauAdmin>
            {/* Super_admin seulement : espace indépendant Vitfix Signal (sorti de l'AJ le 10/11/2026). */}
            <LienVitfixSignal className="nav-item" style={{ marginTop: 4, textDecoration: 'none' }}>
              <Icon name="qr" aria-hidden="true" />
              <span>Vitfix Signal</span>
            </LienVitfixSignal>
          </div>
        </aside>
        <div
          className={`sidebar-backdrop ${menuMobileOuvert ? 'is-open' : ''}`}
          onClick={() => setMenuMobileOuvert(false)}
          aria-hidden="true"
        />
        <main id="main" tabIndex={-1} aria-label="Contenu principal">
          <div className="topbar" role="banner">
            <button
              ref={boutonMenuRef}
              className="hamburger"
              aria-label="Ouvrir le menu"
              aria-controls="menu-principal"
              aria-expanded={menuMobileOuvert}
              onClick={() => setMenuMobileOuvert(true)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
            <div className="crumb">
              <span>VitFix</span>
              <Icon name="chevron" aria-hidden="true" />
              <b>{LIBELLES_ROUTES[route] || route}</b>
              <span
                className={`pill ${statut === 'reel' ? 'sage' : statut === 'partiel' ? 'amber' : 'navy'} no-dot`}
                style={{
                  marginLeft: 10,
                  fontSize: 10,
                }}
                title={
                  statut === 'reel'
                    ? 'Écran branché sur la base locale, données enregistrées'
                    : statut === 'partiel'
                      ? 'Lit la base et le moteur de délais, garde des données de démonstration'
                      : "Écran de démonstration : rien n'est enregistré (gel M6)"
                }
              >
                {statut === 'reel' ? 'Données réelles' : statut === 'partiel' ? 'Partiel' : 'Démonstration'}
              </span>
            </div>
            <div className="crumb-mobile">
              <b>{LIBELLES_ROUTES[route] || route}</b>
            </div>
            <SelecteurCoproGlobal route={route} />
            <div className="spacer" />
            <BarreRecherche onOuvrir={ouvrirPalette} />
            <label
              className="vfx-role"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11.5,
                color: 'var(--navy-500)',
              }}
              title="Espace de travail par rôle"
            >
              <Icon
                name="users"
                style={{
                  width: 14,
                  height: 14,
                }}
                aria-hidden="true"
              />
              <select
                aria-label="Rôle dans le cabinet"
                value={role}
                onChange={(evenement) => changerRole(evenement.target.value as RoleCabinet)}
                style={{
                  border: '1px solid var(--line)',
                  borderRadius: 8,
                  padding: '5px 8px',
                  fontSize: 11.5,
                  background: '#fff',
                  color: 'var(--ink)',
                }}
              >
                {ROLES_CABINET.map((roleCabinet) => (
                  <option value={roleCabinet} key={roleCabinet}>
                    {roleCabinet}
                  </option>
                ))}
              </select>
            </label>
            <div className="crumb vfx-date-topbar">
              <time dateTime={AUJOURDHUI.toISOString()}>
                {new Intl.DateTimeFormat('fr-FR', {
                  dateStyle: 'full',
                  timeStyle: 'short',
                }).format(AUJOURDHUI)}
              </time>
            </div>
            {/* Loupe : remplace la barre de recherche quand la place manque (aj-selecteur-copro.css). */}
            <button
              className="icon-btn vfx-loupe-palette"
              aria-label={`Ouvrir la palette de commandes (${raccourciPaletteNavigateur()})`}
              aria-haspopup="dialog"
              aria-keyshortcuts="Control+K Meta+K"
              onClick={() => ouvrirPalette('')}
            >
              <Icon name="search" aria-hidden="true" />
            </button>
            <div className="notifs-wrap" ref={notificationsRef}>
              <button
                ref={boutonNotificationsRef}
                type="button"
                className="icon-btn notifs-btn"
                aria-label={`Voir les notifications (${nbNonLues} non lues)`}
                aria-haspopup="dialog"
                aria-expanded={notificationsOuvertes ? 'true' : 'false'}
                onClick={() => setNotificationsOuvertes((ouvertes) => !ouvertes)}
              >
                <Icon name="bell" aria-hidden="true" />
                {nbNonLues > 0 && <span className="pulse" aria-hidden="true" />}
              </button>
              {notificationsOuvertes && (
                <div className="notifs-panel" role="dialog" aria-label="Centre de notifications">
                  <header className="notifs-head">
                    <div>
                      <h3 className="notifs-title">Notifications</h3>
                      <p className="notifs-sub">
                        {nbNonLues === 0 ? 'Tout est à jour' : `${nbNonLues} non ${nbNonLues === 1 ? 'lue' : 'lues'}`}
                      </p>
                    </div>
                    {nbNonLues > 0 && (
                      <button type="button" className="notifs-mark-all" onClick={toutMarquerLu}>
                        Tout marquer comme lu
                      </button>
                    )}
                  </header>
                  <ul className="notifs-list" role="list">
                    {notificationsCentre.map((notification) => {
                      const nonLue = !estLue(notification.id)
                      return (
                        <li className={`notifs-item ${nonLue ? 'unread' : ''}`} key={notification.id}>
                          <button
                            type="button"
                            className="notifs-item-btn"
                            onClick={() => {
                              marquerLue(notification.id)
                              setNotificationsOuvertes(false)
                              // Échange du portail copropriétaire : vu (enregistré), puis l'écran qui le traite.
                              if (notification.route) {
                                marquerNotificationLiaisonVue(notification.id)
                                naviguer(notification.route)
                              }
                            }}
                          >
                            <span className={`notifs-item-icon kind-${notification.kind}`} aria-hidden="true">
                              <Icon name={notification.icon} />
                            </span>
                            <span className="notifs-item-content">
                              <span className="notifs-item-title">{notification.title}</span>
                              <span className="notifs-item-desc">{notification.desc}</span>
                              <span className="notifs-item-time">{notification.time}</span>
                            </span>
                            {nonLue && <span className="notifs-item-dot" aria-label="Non lue" />}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  <footer className="notifs-foot">
                    <a
                      role="button"
                      tabIndex={0}
                      style={{
                        cursor: 'pointer',
                      }}
                      onClick={() => setNotificationsOuvertes(false)}
                      onKeyDown={surActivationClavier(() => setNotificationsOuvertes(false))}
                    >
                      Voir toutes les notifications →
                    </a>
                  </footer>
                </div>
              )}
            </div>
            <button
              className="btn gold topbar-actions-desktop"
              title="Nouvelle intervention"
              onClick={() => setInterventionOuverte(true)}
            >
              <Icon name="plus" aria-hidden="true" />
              {/* Libellé masqué visuellement quand la place manque (aj-selecteur-copro.css) : il reste le nom du bouton. */}
              <span className="vfx-libelle-action">Nouvelle intervention</span>
            </button>
          </div>
          <div className="content" role="region" aria-label="Page">
            <RoleCabinetContext.Provider value={role}>
              {alerteLecture && (
                <div className="alert rust" role="alert">
                  <Icon name="alert" />
                  <div>
                    <b>{alerteLecture.titre}</b>
                    <p>{alerteLecture.message}</p>
                  </div>
                </div>
              )}
              {MODE_ACTIF === 'reel' && statut !== 'reel' && (
                <div className="alert warn" role="alert">
                  <Icon name="alert" />
                  <div>
                    <b>{statut === 'demo' ? 'Écran de démonstration' : 'Écran partiellement branché'}</b>
                    <p>
                      {statut === 'demo'
                        ? "Ce qu'il affiche est une démonstration, pas vos données : il n'est pas encore branché sur la base."
                        : "Une partie de ce qu'il affiche vient encore de la démonstration, pas de vos données."}
                    </p>
                  </div>
                </div>
              )}
              {/* Fenêtre unique des noms douteux avant un envoi à l'IA (décision du 23/12/2026). */}
              <ConfirmationNomsProvider>
                <Ecran />
              </ConfirmationNomsProvider>
            </RoleCabinetContext.Provider>
          </div>
        </main>
        <FormModal
          open={interventionOuverte}
          onClose={() => setInterventionOuverte(false)}
          title="Nouvel ordre de service"
          icon="clipboard"
          fields={champsNouvelOrdreDeService(nomsCoproprietes, nomsPrestataires, nomCoproChoisie)}
          submitLabel="Créer"
          onDone={() =>
            push({
              kind: 'success',
              title: 'Simulation',
              desc: "Aucune donnée n'a été enregistrée.",
            })
          }
        />
        {paletteOuverte && (
          <PaletteCommandes
            elements={elementsPalette}
            requete={requete}
            requeteNormalisee={requeteNormalisee}
            indexFocalise={indexFocalise}
            onChangerRequete={setRequete}
            onFocaliser={setIndexFocalise}
            onChoisir={choisirElementPalette}
            onFermer={() => setPaletteOuverte(false)}
          />
        )}
      </div>
    </>
  )
}
