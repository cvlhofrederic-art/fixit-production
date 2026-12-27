'use client'

// Feuille du design final (maquette du 23/12/2026), reprise telle quelle : elle n'agit que dans .vfx. Puis les réglages du
// logiciel ; l'ordre compte. Importées ici et non dans la page : seul un compte qui ouvre un écran final les charge.
import '@/app/(commun)/pro/dashboard/vitfix-pro.css'
import '@/app/(commun)/pro/dashboard/vitfix-pro-reglages.css'
import { useLayoutEffect, useRef, type ComponentProps, type MouseEvent, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import { classes, couperUnMotLong } from './classes'
import type { DroitsDuCompte } from './droits'
import { entrerBlocs, entrerEnTete } from './mouvement'
import { useSecondClicEcarte } from './secondClic'

/** Ouvre un écran de l'espace pro par sa clé d'adresse (`?p=chantiers`) ; `home` pour le tableau de bord. */
export type Aller = (ecran: string) => void

/** Ce que la page donne à un écran. */
export interface EntreeEcran {
  artisan: Artisan
  droits: DroitsDuCompte
  /** Rubrique du menu où se trouve l'écran. */
  rubrique?: string
  aller: Aller
  /** Montre un chantier dans l'écran Chantiers, sa ligne dépliée ; absent si ce compte ne l'ouvre pas. */
  ouvrirChantier?: (id: string) => void
}

interface LienEcranProps extends Omit<ComponentProps<'a'>, 'href' | 'onClick'> {
  vers: string
  aller: Aller
}

/**
 * Lien vers un écran de l'espace pro. Le clic change d'écran sans recharger la page ; un clic du milieu ou avec Ctrl
 * garde son effet habituel, l'écran s'ouvre dans un autre onglet.
 */
export function LienEcran({ vers, aller, children, ...attributs }: Readonly<LienEcranProps>) {
  const locale = useLocale()
  const ouvrir = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    aller(vers)
  }
  const page = vers === 'home' ? '' : `?p=${vers}`
  return <a {...attributs} href={`/${locale}/pro/dashboard/${page}`} onClick={ouvrir}>{children}</a>
}

interface EnTeteEcranProps {
  titre: string
  sousTitre?: ReactNode
  /** Classe de la feuille qui le met en page : un nom suivi d'étiquettes (`ma-sub`). */
  classeSousTitre?: string
  /** Rubrique du menu qui contient l'écran, pour le fil « Tableau de bord › Chantiers ». Absente : pas de fil. */
  rubrique?: string
  aller: Aller
  /** Liste d'où vient cette vue, dernier lien du fil : « Tableau de bord › Commercial › Appels d'offres ». */
  parent?: { nom: string; vers: string; aller: Aller }
  /** Le compte voit cet écran sans pouvoir le modifier. */
  lectureSeule?: boolean
  /** Après le titre, sur la même ligne : état d'un enregistrement. */
  suite?: ReactNode
  /** Boutons à droite du titre, un seul jaune au plus. */
  actions?: ReactNode
  /** Classe de la feuille qui les range autrement : l'Agenda, dont les vues prennent toute la largeur du téléphone. */
  classeActions?: string
}

/** En-tête d'un écran du design final : fil, titre, sous-titre et boutons. */
export function EnTeteEcran({ titre, sousTitre, classeSousTitre, rubrique, aller, parent, lectureSeule = false, suite, actions, classeActions }: Readonly<EnTeteEcranProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <div className={rubrique ? 'page-head mod' : 'page-head'}>
      {/* Un fil à trois niveaux ne tient pas sur les plus petits téléphones : il se coupe, sans élargir l'écran. */}
      <div style={parent && { minWidth: 0 }}>
        {rubrique && (
          <div className="crumb">
            <LienEcran vers="home" aller={aller}>{isPt ? 'Painel' : 'Tableau de bord'}</LienEcran>
            <ChevronRight className="i" aria-hidden="true" />
            <span>{rubrique}</span>
            {parent && (
              <>
                <ChevronRight className="i" aria-hidden="true" />
                <LienEcran vers={parent.vers} aller={parent.aller}>{parent.nom}</LienEcran>
              </>
            )}
          </div>
        )}
        <div className="h1row">
          <h1 style={couperUnMotLong(titre)}>{titre}</h1>
          {lectureSeule && <span className="tag">{isPt ? 'Só leitura' : 'Lecture seule'}</span>}
          {suite}
        </div>
        {sousTitre && <p className={classes('sub', classeSousTitre)}>{sousTitre}</p>}
      </div>
      {actions && <div className={classes('actions', classeActions)}>{actions}</div>}
    </div>
  )
}

/** À la place des blocs d'un écran, le temps de lire leurs données. */
export function EnLecture() {
  const isPt = useLocale() === 'pt'
  return <div className="card"><p className="vazio" role="status">{isPt ? 'A carregar…' : 'Chargement…'}</p></div>
}

interface EcranFinalProps {
  /** Les blocs de l'écran sont affichés avec leurs vraies données : leur entrée peut jouer. */
  pret?: boolean
  /** Ce que montre l'écran (la liste, une fiche…) : quand il change, les blocs entrent à nouveau. */
  vue?: string
  children: ReactNode
}

/**
 * Cadre d'un écran du design final, à placer directement dans la zone qui défile (`.v5-ct`). Toute la feuille
 * vitfix-pro.css part de ces trois niveaux. L'en-tête entre à l'ouverture, les blocs dès que l'écran est prêt.
 */
export function EcranFinal({ pret = true, vue: montree, children }: Readonly<EcranFinalProps>) {
  const vue = useRef<HTMLDivElement>(null)
  const ecarterLeSecondClic = useSecondClicEcarte(montree)
  useLayoutEffect(() => {
    if (vue.current) entrerEnTete(vue.current)
  }, [])
  useLayoutEffect(() => (pret && vue.current ? entrerBlocs(vue.current) : undefined), [pret, montree])
  return (
    <div className="vfx" onClickCapture={ecarterLeSecondClic}>
      <div className="vfx-main">
        <div className="wrap view" ref={vue}>{children}</div>
      </div>
    </div>
  )
}
