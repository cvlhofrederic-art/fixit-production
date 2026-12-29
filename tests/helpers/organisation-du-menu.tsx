/**
 * Écran « Modules » monté sur les vrais réglages du menu (useModulesConfig et useModuleCategories) d'une société BTP :
 * ce que chaque geste enregistre dans le navigateur, quel que soit le design.
 */
import { createEvent, fireEvent, render, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { useModulesConfig, type ModuleConfig, type ModuleDef } from '@/hooks/useModulesConfig'
import { useModuleCategories, type ModCategory } from '@/hooks/useModuleCategories'

export interface ReglagesDuMenu {
  ALL_MODULES: ModuleDef[]
  modulesConfig: ModuleConfig[]
  saveModulesConfig: (config: ModuleConfig[]) => unknown
  categories: ModCategory[]
  setCategories: (suivantes: ModCategory[]) => unknown
  rubriquesLues: boolean
}

export const cleConfig = (compte: string) => `fixit_modules_config_${compte}`
export const cleRubriques = (compte: string) => `fixit_modules_categories_v3_${compte}`
/** Contenu brut des deux clés d'un compte, à comparer octet pour octet. */
export const contenuBrut = (compte: string) => [localStorage.getItem(cleRubriques(compte)), localStorage.getItem(cleConfig(compte))]
export const rubriquesEnregistrees = (compte: string) => JSON.parse(localStorage.getItem(cleRubriques(compte)) ?? 'null') as ModCategory[]
export const configEnregistree = (compte: string) => JSON.parse(localStorage.getItem(cleConfig(compte)) ?? 'null') as ModuleConfig[]

const sansTraduction = (cle: string, repli?: string) => repli ?? cle

/** Monte un écran pour ce compte ; `reglages` rend l'organisation en cours. */
export async function monterLeReglage(compte: string, isPt: boolean, ecran: (reglages: ReglagesDuMenu) => ReactElement) {
  const etat: { reglages?: ReglagesDuMenu } = {}
  function Page() {
    const { ALL_MODULES, modulesConfig, setModulesConfig } = useModulesConfig(compte, sansTraduction, isPt)
    const { categories, setCategories, ready } = useModuleCategories(ALL_MODULES, compte)
    const reglages = { ALL_MODULES, modulesConfig, saveModulesConfig: setModulesConfig, categories, setCategories, rubriquesLues: ready }
    etat.reglages = reglages
    return ecran(reglages)
  }
  const vue = render(<Page />)
  const reglages = () => {
    if (!etat.reglages) throw new Error('écran non monté')
    return etat.reglages
  }
  await waitFor(() => { if (!reglages().rubriquesLues) throw new Error('organisation pas encore lue') })
  return { ...vue, reglages }
}

/** Glisse un élément au-dessus d'un autre (moitié haute ou basse), puis le lâche sur la rubrique visée. */
export function glisser(depart: Element, survole: Element, moitie: 'haute' | 'basse', rubrique: Element): void {
  const dataTransfer = { effectAllowed: '', setData: () => {} }
  fireEvent.dragStart(depart, { dataTransfer })
  // Sans mise en page, chaque bloc est à zéro : une ordonnée négative tombe dans sa moitié haute.
  const survol = createEvent.dragOver(survole, { dataTransfer })
  Object.defineProperty(survol, 'clientY', { value: moitie === 'haute' ? -1 : 1 })
  fireEvent(survole, survol)
  fireEvent.drop(rubrique, { dataTransfer })
  fireEvent.dragEnd(depart, { dataTransfer })
}
