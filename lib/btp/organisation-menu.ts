/**
 * Organisation du menu d'une société BTP (écran « Modules ») : ce que chaque geste change dans les rubriques, sans React.
 * Rend toujours de nouvelles listes, avec les mêmes champs dans le même ordre : ce contenu est enregistré tel quel
 * (hooks/useModuleCategories.ts) et lu par le menu de tous les designs.
 */

import type { ModCategory } from '@/hooks/useModuleCategories'
import type { ModuleConfig, ModuleDef } from '@/hooks/useModulesConfig'

/** Ligne survolée pendant qu'on glisse un module : il se rangera juste avant ou juste après elle. */
export interface RepereDeDepot { catId: string; modId: string; pos: 'above' | 'below' }

const changerRubrique = (rubriques: readonly ModCategory[], catId: string, changer: (rubrique: ModCategory) => ModCategory): ModCategory[] =>
  rubriques.map((rubrique) => (rubrique.id === catId ? changer(rubrique) : rubrique))

/** Les modules à plat, dans l'ordre du menu : la seconde clé, que lit `isModuleEnabled`. */
export function modulesAPlat(rubriques: readonly ModCategory[], definitions: readonly ModuleDef[]): ModuleConfig[] {
  const verrouilles = new Set(definitions.filter(({ locked }) => locked).map(({ id }) => id))
  const ranges = rubriques.flatMap(({ modules }) => modules)
  const connus = new Set(ranges.map(({ id }) => id))
  return [
    ...ranges.map(({ id, on }) => ({ id, enabled: verrouilles.has(id) ? true : on })),
    ...definitions.filter(({ id }) => !connus.has(id)).map(({ id }) => ({ id, enabled: true })),
  ].map((module, order) => ({ ...module, order }))
}

/** Les modules qu'on ne peut pas éteindre, tous allumés : un compte a pu les cacher depuis l'ancien design. */
export function rallumerLesVerrouilles(rubriques: readonly ModCategory[], definitions: readonly ModuleDef[]): ModCategory[] {
  const verrouilles = new Set(definitions.filter(({ locked }) => locked).map(({ id }) => id))
  return rubriques.map((rubrique) => ({
    ...rubrique,
    modules: rubrique.modules.map((module) => (verrouilles.has(module.id) && !module.on ? { ...module, on: true } : module)),
  }))
}

export const nommerRubrique = (rubriques: readonly ModCategory[], catId: string, nommer: (rubrique: ModCategory) => string): ModCategory[] =>
  changerRubrique(rubriques, catId, (rubrique) => ({ ...rubrique, name: nommer(rubrique) }))

export const plierRubrique = (rubriques: readonly ModCategory[], catId: string): ModCategory[] =>
  changerRubrique(rubriques, catId, (rubrique) => ({ ...rubrique, open: !rubrique.open }))

/** Les modules de la rubrique supprimée passent à la fin de la première qui reste. */
export function supprimerRubrique(rubriques: readonly ModCategory[], catId: string): ModCategory[] {
  const supprimee = rubriques.find(({ id }) => id === catId)
  const [premiere, ...suite] = rubriques.filter(({ id }) => id !== catId)
  if (!premiere) return []
  if (!supprimee?.modules.length) return [premiere, ...suite]
  return [{ ...premiere, modules: [...premiere.modules, ...supprimee.modules] }, ...suite]
}

export const allumerModule = (rubriques: readonly ModCategory[], catId: string, modId: string, on: boolean): ModCategory[] =>
  changerRubrique(rubriques, catId, (rubrique) => ({
    ...rubrique, modules: rubrique.modules.map((module) => (module.id === modId ? { ...module, on } : module)),
  }))

/** Place où va un module de `modules` : un numéro hors de la liste mène au bout le plus proche. */
export function placerModule(rubriques: readonly ModCategory[], catId: string, modId: string, rang: number): ModCategory[] | null {
  const depart = rubriques.find(({ id }) => id === catId)?.modules.findIndex(({ id }) => id === modId) ?? -1
  if (depart < 0) return null
  let deplace = false
  const suivantes = changerRubrique(rubriques, catId, (rubrique) => {
    const arrivee = Math.max(0, Math.min(rang, rubrique.modules.length - 1))
    if (arrivee === depart) return rubrique
    deplace = true
    const modules = [...rubrique.modules]
    modules.splice(arrivee, 0, ...modules.splice(depart, 1))
    return { ...rubrique, modules }
  })
  return deplace ? suivantes : null
}

/** Une rubrique glissée prend la place de celle où elle est lâchée. */
export function deplacerRubrique(rubriques: readonly ModCategory[], catId: string, versCatId: string): ModCategory[] | null {
  const depart = rubriques.findIndex(({ id }) => id === catId)
  const arrivee = rubriques.findIndex(({ id }) => id === versCatId)
  if (depart < 0 || arrivee < 0) return null
  const suivantes = [...rubriques]
  suivantes.splice(arrivee, 0, ...suivantes.splice(depart, 1))
  return suivantes
}

/** Un module glissé se range au repère, ou à la fin de la rubrique s'il n'y en a pas. */
export function deposerModule(
  rubriques: readonly ModCategory[], depart: { catId: string; modId: string }, versCatId: string, repere: RepereDeDepot | null,
): ModCategory[] | null {
  const glisse = rubriques.find(({ id }) => id === depart.catId)?.modules.find(({ id }) => id === depart.modId)
  if (!glisse || !rubriques.some(({ id }) => id === versCatId)) return null
  const sansLui = changerRubrique(rubriques, depart.catId, (rubrique) => ({ ...rubrique, modules: rubrique.modules.filter((autre) => autre !== glisse) }))
  return changerRubrique(sansLui, versCatId, (rubrique) => {
    const survolee = repere?.catId === versCatId ? rubrique.modules.findIndex(({ id }) => id === repere.modId) : -1
    const apres = repere?.pos === 'above' ? 0 : 1
    const place = survolee < 0 ? rubrique.modules.length : survolee + apres
    return { ...rubrique, modules: [...rubrique.modules.slice(0, place), glisse, ...rubrique.modules.slice(place)] }
  })
}
