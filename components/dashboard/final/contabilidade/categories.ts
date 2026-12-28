import { CATEGORIES_DE_DEPENSE, nomDeCategorie, TEXTES_DECLARATION } from '@/components/dashboard/comptabilite-textes-fiscaux'
import type { Country } from '@/lib/config/companyTypes'
import type { ComponentProps } from 'react'
import type { Categorie } from '../commun/Etiquettes'

type Teinte = ComponentProps<typeof Categorie>['teinte']

/** Couleur d'une catégorie, par famille : achats, sous-traitance, machines, route, contrats, bureau, le reste. */
const TEINTES: Readonly<Record<string, Teinte>> = {
  materiel: 'yellow', mainoeuvre: 'amber', outillage: 'violet', transport: 'pink', assurance: 'teal', formation: 'teal',
  comptable: 'blue', telephone: 'blue', logiciel: 'blue',
}

/** La même, dans la bande d'un indicateur. */
const PARTS: Readonly<Partial<Record<Teinte, string>>> = { yellow: 'yx', amber: 'ax', violet: 'vx', pink: 'px', teal: 'tx', blue: 'bx', green: 'gx' }

export const teinteDeCategorie = (cle: string): Teinte => TEINTES[cle] ?? 'green'
export const couleurDeCategorie = (cle: string): string => PARTS[teinteDeCategorie(cle)] ?? 'mx'

export const categorieEnMots = (cle: string, pays: Country, isPt: boolean): string => nomDeCategorie(cle, isPt, TEXTES_DECLARATION[pays][isPt ? 'pt' : 'fr'])

/** Les douze catégories, dans l'ordre du formulaire. */
export const choixDesCategories = (pays: Country, isPt: boolean): { cle: string; nom: string }[] =>
  CATEGORIES_DE_DEPENSE.map(({ key }) => ({ cle: key, nom: categorieEnMots(key, pays, isPt) }))
