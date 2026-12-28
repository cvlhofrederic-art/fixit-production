import { METIER_CPV_MAP, resolveMetierKeys } from '@/lib/marches-cpv-mapping'
import { getDefaultCategoriesFromNaf } from '@/lib/naf-to-categories'
import { CATEGORIES } from './categories'
import type { FicheBourse } from './types'

const IDENTIFIANTS = new Set(CATEGORIES.map(c => c.id))

/** Corps de métier du compte : ses préférences, sinon sa fiche, sinon ce que dit son code d'activité (NAF). */
export function metiersDuCompte(preferences: readonly string[], fiche: FicheBourse | null | undefined): string[] {
  if (preferences.length > 0) return [...preferences]
  if (fiche?.categories?.length) return [...fiche.categories]
  if (fiche?.specialite) return [fiche.specialite]
  // Sociétés inscrites avant le remplissage automatique : la fiche n'a pas de catégorie.
  return fiche?.naf_code ? getDefaultCategoriesFromNaf(fiche.naf_code) : []
}

/** Catégories d'annonces qui correspondent aux métiers ; `null` : aucun métier reconnu, donc aucun filtre. */
export function categoriesAdmises(metiers: readonly string[]): Set<string> | null {
  if (metiers.length === 0) return null
  const admises = new Set(resolveMetierKeys([...metiers]).flatMap(cle => METIER_CPV_MAP[cle]?.categoryIds ?? []))
  for (const metier of metiers) {
    const id = metier.toLowerCase().trim()
    if (IDENTIFIANTS.has(id)) admises.add(id)
  }
  return admises.size > 0 ? admises : null
}

/** Annonces des métiers du compte. Une annonce sans catégorie reste visible. */
export function annoncesDuMetier<A extends { category?: string | null }>(annonces: A[], admises: Set<string> | null): A[] {
  return admises ? annonces.filter(a => !a.category || admises.has(a.category)) : annonces
}
