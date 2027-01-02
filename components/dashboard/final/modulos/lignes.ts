import { nomDeRubrique, type ModCategory } from '@/hooks/useModuleCategories'
import type { ModuleConfig, ModuleDef } from '@/hooks/useModulesConfig'
import { nomDeModuleFinal, nomDeRubriqueFinal } from '../noms-menu'

/** Modules sans rubrique (matériaux, bibliothèque, profil) : jamais dans le menu, quel que soit leur interrupteur. */
export const RUBRIQUE_COMPTE = 'cat-compte'

const NEUTRE = 'm'
/** Couleur de chaque rubrique d'origine ; neutre pour une rubrique créée par le compte. */
const TEINTES: ReadonlyMap<string, string> = new Map([
  ['cat-pilotage', 'y'], ['cat-chantiers', 'a'], ['cat-commercial', 'b'], ['cat-facturation', 'g'], ['cat-achats', 't'],
  ['cat-finances', 'v'], ['cat-communication', 'p'], ['cat-admin', NEUTRE], ['cat-vitrine', 'y'],
])

export interface ModuleDuMenu {
  id: string
  nom: string
  actif: boolean
  /** Ne peut pas être éteint. Caché depuis l'ancien design, il redevient d'abord un module à rallumer. */
  verrouille: boolean
  /** Les droits du compte le ferment : allumé ou non, il n'est pas dans son menu. */
  ferme: boolean
}

export interface RubriqueDuMenu {
  id: string
  nom: string
  ouverte: boolean
  teinte: string
  /** Faux pour « Compte », dont les modules ne sont pas au menu. */
  auMenu: boolean
  modules: ModuleDuMenu[]
}

interface Reglage {
  categories: readonly ModCategory[]
  modulesConfig: readonly ModuleConfig[]
  definitions: readonly ModuleDef[]
  ouvre: (ecran: string) => boolean
  isPt: boolean
}

export const nomDeLaRubrique = (rubrique: ModCategory, isPt: boolean): string => nomDeRubriqueFinal(rubrique.id, nomDeRubrique(rubrique, isPt))

/** Les rubriques comme le menu les montre, puis « Compte », où qu'elle soit enregistrée. */
export function rubriquesDuMenu({ categories, modulesConfig, definitions, ouvre, isPt }: Reglage): RubriqueDuMenu[] {
  const verrouilles = new Set(definitions.filter(({ locked }) => locked).map(({ id }) => id))
  // Le menu lit aussi la seconde clé (isModuleEnabled) : un module éteint là seulement n'y est pas non plus.
  const eteints = new Set(modulesConfig.filter(({ enabled }) => !enabled).map(({ id }) => id))
  const rubriques = categories.map((rubrique) => ({
    id: rubrique.id,
    nom: nomDeLaRubrique(rubrique, isPt),
    ouverte: rubrique.open,
    teinte: TEINTES.get(rubrique.id) ?? NEUTRE,
    auMenu: rubrique.id !== RUBRIQUE_COMPTE,
    modules: rubrique.modules.map(({ id, name, on }) => {
      const actif = on && !eteints.has(id)
      return { id, nom: nomDeModuleFinal(id, name, isPt), actif, verrouille: actif && verrouilles.has(id), ferme: !ouvre(id) }
    }),
  }))
  return [...rubriques.filter(({ auMenu }) => auMenu), ...rubriques.filter(({ auMenu }) => !auMenu)]
}

/** Rubrique d'un module et sa place dedans, à partir de 1. */
export function placeDuModule(categories: readonly ModCategory[], modId: string): { rubrique: ModCategory; place: number } | null {
  for (const rubrique of categories) {
    const rang = rubrique.modules.findIndex(({ id }) => id === modId)
    if (rang >= 0) return { rubrique, place: rang + 1 }
  }
  return null
}

/** Place d'une rubrique dans le menu, à partir de 1. */
export const placeDeLaRubrique = (categories: readonly ModCategory[], catId: string): number =>
  categories.filter(({ id }) => id !== RUBRIQUE_COMPTE).findIndex(({ id }) => id === catId) + 1
