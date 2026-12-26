'use client'

import { useMemo, useState } from 'react'
import {
  ORDRE_GROUPES, correspondRecherche, groupeDe, parGroupe, type ContexteOutillage, type GroupeOutil, type OutilEcran,
} from '@/lib/btp/outillage-regles'
import { emplacementDuChoix } from '@/lib/btp/outillage-emplacements'
import { brouillonNeuf, categorieChoisie, estA, type BrouillonOutil, type ElementsParId } from '@/lib/btp/outillage-ecran'
import { libelleGroupe } from '@/lib/btp/outillage-textes'

export const useParId = (outils: readonly OutilEcran[]): ElementsParId => useMemo(() => new Map(outils.map(o => [o.id, o])), [outils])

export interface SelectionOutils {
  coche: (id: string) => boolean
  /** Identifiants cochés, dans l'ordre affiché : un élément qui n'est plus affiché n'en fait plus partie. */
  ids: string[]
  tousCoches: boolean
  basculer: (id: string) => void
  toutBasculer: () => void
  vider: () => void
}

/** Éléments cochés dans une liste affichée, pour les déplacer d'un coup. */
export function useSelectionOutils(affiches: readonly OutilEcran[]): SelectionOutils {
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set())
  const ids = affiches.filter(o => selection.has(o.id)).map(o => o.id)
  const tousCoches = affiches.length > 0 && ids.length === affiches.length
  return {
    coche: id => selection.has(id),
    ids,
    tousCoches,
    basculer: id => setSelection(s => {
      const suite = new Set(s)
      if (!suite.delete(id)) suite.add(id)
      return suite
    }),
    toutBasculer: () => setSelection(tousCoches ? new Set() : new Set(affiches.map(o => o.id))),
    vider: () => setSelection(new Set()),
  }
}

export interface InventaireOutillage {
  parId: ElementsParId
  /** Tous les outils, sans les véhicules, dans l'ordre du serveur. */
  outils: OutilEcran[]
  viaturas: OutilEcran[]
  recherche: string
  setRecherche: (recherche: string) => void
  filtreLieu: string
  setFiltreLieu: (valeur: string) => void
  /** Catégorie choisie. Une catégorie qui s'est vidée (dernier outil classé ou retiré) ne filtre plus. */
  groupeActif: '' | GroupeOutil
  setFiltreGroupe: (groupe: '' | GroupeOutil) => void
  /** Catégories qui ont au moins un outil, dans l'ordre d'affichage. */
  groupesDuRepertoire: GroupeOutil[]
  /** Outils que gardent la recherche et l'emplacement, avant la catégorie : le nombre de chaque catégorie en dépend. */
  trouves: OutilEcran[]
  nombreDans: (groupe: GroupeOutil) => number
  /** Outils que gardent tous les filtres, dans l'ordre du serveur, puis rangés par catégorie. */
  filtres: OutilEcran[]
  groupes: ReturnType<typeof parGroupe<OutilEcran>>
  sansCategorie: number
  /** Nouvel outil : dans la catégorie et à l'emplacement que montrent les filtres, s'il y en a. */
  brouillonDesFiltres: () => BrouillonOutil
}

/** Ce que l'écran écrit à côté d'un outil, et que la recherche doit donc trouver. */
export interface TextesDeLInventaire {
  /** Noms des catégories, si l'écran a les siens. */
  nomDuGroupe?: typeof libelleGroupe
  /** Où est l'outil, si l'écran le cherche aussi. */
  texteDuLieu?: (outil: OutilEcran, lieux: { contexte: ContexteOutillage; parId: ElementsParId; isPt: boolean }) => string
}

/** Répertoire de la société : recherche sans accents, filtres, rangement. Partagé par l'écran actuel et par le design final. */
export function useInventaireOutillage(
  contexte: ContexteOutillage, isPt: boolean, { nomDuGroupe = libelleGroupe, texteDuLieu }: TextesDeLInventaire = {},
): InventaireOutillage {
  const [recherche, setRecherche] = useState('')
  const [filtreGroupe, setFiltreGroupe] = useState<'' | GroupeOutil>('')
  const [filtreLieu, setFiltreLieu] = useState('')
  const parId = useParId(contexte.outils)
  const outils = useMemo(() => contexte.outils.filter(o => o.type === 'outil'), [contexte.outils])
  const viaturas = useMemo(() => contexte.outils.filter(o => o.type === 'vehicule').sort((a, b) => a.nom.localeCompare(b.nom, 'pt')), [contexte.outils])
  const trouves = useMemo(() => {
    const lieu = filtreLieu ? emplacementDuChoix(filtreLieu) : null
    return outils
      .filter(o => !lieu || estA(o, lieu, parId))
      .filter(o => correspondRecherche(recherche, [o.nom, o.reference, o.notes, nomDuGroupe(groupeDe(o), isPt), texteDuLieu?.(o, { contexte, parId, isPt }) ?? null]))
  }, [contexte, outils, filtreLieu, parId, recherche, isPt, nomDuGroupe, texteDuLieu])
  const groupesDuRepertoire = ORDRE_GROUPES.filter(g => g !== 'vehicule' && outils.some(o => groupeDe(o) === g))
  const groupeActif = filtreGroupe && groupesDuRepertoire.includes(filtreGroupe) ? filtreGroupe : ''
  const filtres = useMemo(() => trouves.filter(o => !groupeActif || groupeDe(o) === groupeActif), [trouves, groupeActif])
  const groupes = useMemo(() => parGroupe(filtres), [filtres])

  return {
    parId, outils, viaturas, recherche, setRecherche, filtreLieu, setFiltreLieu, groupeActif, setFiltreGroupe,
    groupesDuRepertoire, trouves, filtres, groupes,
    nombreDans: g => trouves.filter(o => groupeDe(o) === g).length,
    sansCategorie: outils.filter(o => groupeDe(o) === 'sans').length,
    brouillonDesFiltres: () => brouillonNeuf(filtreLieu || undefined, categorieChoisie(groupeActif)),
  }
}
