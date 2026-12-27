import { useRef, useState, type DragEvent } from 'react'
import { buildDefaultCategories, nomRubriqueApresSaisie, type ModCategory } from '@/hooks/useModuleCategories'
import type { ModuleConfig, ModuleDef } from '@/hooks/useModulesConfig'
import {
  allumerModule, deplacerRubrique, deposerModule, modulesAPlat, nommerRubrique, placerModule, plierRubrique, rallumerLesVerrouilles,
  supprimerRubrique, type RepereDeDepot,
} from '@/lib/btp/organisation-menu'

interface OrganisationMenuParams {
  ALL_MODULES: ModuleDef[]
  /** Rubriques du menu (useModuleCategories) ; absentes, l'écran garde les siennes. */
  categories?: ModCategory[]
  /** Rend `false` si le navigateur n'a pas pu enregistrer. */
  setCategories?: (suivantes: ModCategory[]) => unknown
  saveModulesConfig: (config: ModuleConfig[]) => unknown
  isPt: boolean
  /** Design final : un module qu'on ne peut pas éteindre se rallume au premier enregistrement, s'il était caché. */
  verrouillesAllumes?: boolean
}

/** Ce qu'un geste a changé. */
export interface GesteEnregistre {
  apres: ModCategory[]
  /** Faux : le menu a changé, mais le navigateur ne l'a pas gardé. */
  enregistre: boolean
}

/**
 * Organisation du menu d'une société BTP : tous les gestes de l'écran « Modules », partagés par ses deux designs. Chacun
 * s'enregistre tout de suite, sous les mêmes deux clés et la même forme ; un geste sans effet rend `null`.
 */
export function useOrganisationMenu({
  ALL_MODULES, categories: extCategories, setCategories: extSetCategories, saveModulesConfig, isPt, verrouillesAllumes = false,
}: OrganisationMenuParams) {
  const [localCats, setLocalCats] = useState<ModCategory[]>(() => buildDefaultCategories(ALL_MODULES))
  const categories = extCategories ?? localCats
  const applyCats = extSetCategories ?? setLocalCats
  // La dernière rubrique ne se supprime pas (défaut du 06/12/2026, société BTP puis tous les rôles). Sans aucune
  // rubrique, les modules de la rubrique supprimée disparaissaient de cette page, commit([]) rallumait tous les modules
  // éteints et le menu latéral de la société BTP retombait sur l'ancien menu figé.
  const derniereRubriqueGardee = categories.length <= 1

  /** Enregistre les rubriques, puis leur copie à plat. */
  const commit = (suivantes: ModCategory[]): GesteEnregistre => {
    const apres = verrouillesAllumes ? rallumerLesVerrouilles(suivantes, ALL_MODULES) : suivantes
    const rubriquesGardees = applyCats(apres) !== false
    const configGardee = saveModulesConfig(modulesAPlat(apres, ALL_MODULES)) !== false
    return { apres, enregistre: rubriquesGardees && configGardee }
  }
  const commitSiChange = (suivantes: ModCategory[] | null) => suivantes && commit(suivantes)

  const rangDe = (catId: string, modId: string) => categories.find(({ id }) => id === catId)?.modules.findIndex(({ id }) => id === modId) ?? -1
  const deplacerDe = (catId: string, modId: string, pas: 1 | -1) => commitSiChange(placerModule(categories, catId, modId, rangDe(catId, modId) + pas))

  const addCategory = () => {
    const id = 'cat-' + Date.now()
    return { id, ...commit([...categories, { id, name: isPt ? 'Nova categoria' : 'Nouvelle catégorie', open: true, modules: [] }]) }
  }

  const deleteCategory = (catId: string) => {
    if (derniereRubriqueGardee || !categories.some(({ id }) => id === catId)) return null
    return commit(supprimerRubrique(categories, catId))
  }

  return {
    categories,
    derniereRubriqueGardee,
    commit,
    renameCat: (catId: string, name: string) => commit(nommerRubrique(categories, catId, (rubrique) => nomRubriqueApresSaisie(rubrique, name, isPt))),
    toggleCatOpen: (catId: string) => commit(plierRubrique(categories, catId)),
    deleteCategory,
    addCategory,
    toggleMod: (catId: string, modId: string, val: boolean) => commit(allumerModule(categories, catId, modId, val)),
    moveModUp: (catId: string, modId: string) => deplacerDe(catId, modId, -1),
    moveModDown: (catId: string, modId: string) => deplacerDe(catId, modId, 1),
    /** `newPos` : numéro de place, à partir de 1. */
    moveModToPos: (catId: string, modId: string, newPos: number) => commitSiChange(placerModule(categories, catId, modId, newPos - 1)),
    resetAll: () => commit(buildDefaultCategories(ALL_MODULES)),
    ...useGlisserDeposer(categories, commitSiChange),
  }
}

/** Glisser un module vers une ligne ou une rubrique, ou une rubrique entière vers une autre. */
function useGlisserDeposer(categories: ModCategory[], enregistrer: (suivantes: ModCategory[] | null) => GesteEnregistre | null) {
  const dragType = useRef<'cat' | 'mod' | null>(null)
  const dragCatId = useRef<string | null>(null)
  const dragModId = useRef<string | null>(null)
  const [dragHoverCat, setDragHoverCat] = useState<string | null>(null)
  const [dragHoverRow, setDragHoverRow] = useState<RepereDeDepot | null>(null)
  const [draggingRow, setDraggingRow] = useState<string | null>(null)
  /** Rubrique où se rangerait le module glissé. */
  const [dragModHoverCat, setDragModHoverCat] = useState<string | null>(null)

  const clearDrag = () => {
    dragType.current = null
    dragCatId.current = null
    dragModId.current = null
    setDragHoverCat(null)
    setDragHoverRow(null)
    setDraggingRow(null)
    setDragModHoverCat(null)
  }
  const onCatDragStart = (e: DragEvent, catId: string) => {
    dragType.current = 'cat'
    dragCatId.current = catId
    e.dataTransfer.effectAllowed = 'move'
  }
  const onModDragStart = (e: DragEvent, catId: string, modId: string) => {
    dragType.current = 'mod'
    dragCatId.current = catId
    dragModId.current = modId
    setDraggingRow(modId)
    e.dataTransfer.effectAllowed = 'move'
    e.stopPropagation()
  }
  const onBlockDragOver = (e: DragEvent, catId: string) => {
    e.preventDefault()
    if (dragType.current === 'cat' && dragCatId.current !== catId) setDragHoverCat(catId)
    if (dragType.current === 'mod') setDragModHoverCat(catId)
  }
  const onBlockDragLeave = (e: DragEvent, catId: string) => {
    const related = e.relatedTarget as Node | null
    if (related && e.currentTarget.contains(related)) return
    if (dragHoverCat === catId) setDragHoverCat(null)
    if (dragModHoverCat === catId) setDragModHoverCat(null)
  }
  const suivantes = (targetCatId: string): ModCategory[] | null => {
    const [genre, from, modId] = [dragType.current, dragCatId.current, dragModId.current]
    if (genre === 'cat' && from && from !== targetCatId) return deplacerRubrique(categories, from, targetCatId)
    if (genre === 'mod' && from && modId) return deposerModule(categories, { catId: from, modId }, targetCatId, dragHoverRow)
    return null
  }
  const onBlockDrop = (e: DragEvent, targetCatId: string) => {
    e.preventDefault()
    const geste = enregistrer(suivantes(targetCatId))
    if (dragType.current) clearDrag()
    return geste
  }
  const onRowDragOver = (e: DragEvent, catId: string, modId: string) => {
    if (dragType.current !== 'mod') return
    e.preventDefault()
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    setDragModHoverCat(catId)
    setDragHoverRow({ catId, modId, pos: e.clientY < rect.top + rect.height / 2 ? 'above' : 'below' })
  }
  return {
    dragType, dragCatId, dragHoverCat, dragHoverRow, dragModHoverCat, draggingRow, clearDrag,
    onCatDragStart, onModDragStart, onBlockDragOver, onBlockDragLeave, onBlockDrop, onRowDragOver,
  }
}
