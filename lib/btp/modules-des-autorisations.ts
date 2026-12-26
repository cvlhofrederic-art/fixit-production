/**
 * Modules dont un gérant règle l'accès compte par compte, rangés comme dans le menu, et ce que chaque rôle ouvre par
 * défaut. Un écran sans droit réglable (agents IA, Portail client, Modules, Aide, Mon espace) n'y est pas.
 */
import { buildDefaultCategories } from '@/hooks/useModuleCategories'
import { ALL_PRO_MODULES, getDefaultPermission, type AccessLevel, type ProTeamRole } from '@/lib/permissions'

export interface RubriqueDeModules {
  /** `cat-chantiers`… ; ce que le menu ne range nulle part est dans `cat-compte`. */
  id: string
  name: string
  modules: readonly string[]
}

/** L'ordre du menu d'origine : celui qu'un compte s'est rangé ne concerne que lui. */
export const RUBRIQUES_DES_AUTORISATIONS: readonly RubriqueDeModules[] = buildDefaultCategories(
  ALL_PRO_MODULES.map(id => ({ id, icon: '', label: id, description: '', category: '' })),
).map(({ id, name, modules }) => ({ id, name, modules: modules.map(module => module.id) }))

/** Modules qu'un rôle a par défaut à ce niveau, dans l'ordre du menu. */
export const modulesDuRole = (role: ProTeamRole, niveau: AccessLevel): string[] => (
  RUBRIQUES_DES_AUTORISATIONS.flatMap(({ modules }) => modules).filter(id => getDefaultPermission(role, id) === niveau))
