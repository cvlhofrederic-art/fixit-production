import { RUBRIQUES_DES_AUTORISATIONS } from '@/lib/btp/modules-des-autorisations'
import { nomDeRubrique } from '@/hooks/useModuleCategories'
import { MODULE_LABELS } from '@/lib/permissions'
import type { TeinteTuile } from '../commun/Etiquettes'
import { nomDeModuleFinal, nomDeRubriqueFinal } from '../noms-menu'

/** Un module de l'espace pro et son nom, tel que la page le donne au menu. */
export interface ModuleNomme { id: string; label: string }

/** Modules que le menu ne range nulle part. */
const HORS_MENU = 'cat-compte'

const TEINTES: Readonly<Record<string, TeinteTuile>> = {
  'cat-pilotage': 'y', 'cat-chantiers': 'a', 'cat-commercial': 'b', 'cat-facturation': 'g', 'cat-achats': 't',
  'cat-finances': 'v', 'cat-communication': 'p', 'cat-admin': 'm', 'cat-vitrine': 'y', [HORS_MENU]: 'p',
}

export interface RubriqueAffichee {
  id: string
  nom: string
  teinte: TeinteTuile
  modules: readonly { id: string; nom: string }[]
}

/** Rubriques et modules réglables, avec les noms du menu. */
export function rubriquesAffichees(modules: readonly ModuleNomme[], isPt: boolean): RubriqueAffichee[] {
  const noms = new Map(modules.map(({ id, label }) => [id, label]))
  const langue = isPt ? 'pt' : 'fr'
  const nomDe = (id: string, rubrique: string): string => {
    // « Paramètres » règle l'accès aux réglages de la société : « Mon profil », son entrée du menu, reste ouverte à tous.
    const nom = MODULE_LABELS[id]?.[langue] ?? id
    return rubrique === HORS_MENU ? nom : nomDeModuleFinal(id, noms.get(id) ?? nom, isPt)
  }
  return RUBRIQUES_DES_AUTORISATIONS.map((rubrique) => ({
    id: rubrique.id, nom: nomDeRubriqueFinal(rubrique.id, nomDeRubrique(rubrique, isPt)), teinte: TEINTES[rubrique.id] ?? 'y',
    modules: rubrique.modules.map((id) => ({ id, nom: nomDe(id, rubrique.id) })),
  }))
}

export const nomsDesModules = (rubriques: readonly RubriqueAffichee[]): ReadonlyMap<string, string> => (
  new Map(rubriques.flatMap(({ modules }) => modules).map(({ id, nom }) => [id, nom])))
