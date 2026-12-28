import { cleEmploye, comparerContas, FILTRES_VIDES, filtrerContas, type ContaEcran, type FiltresContas } from '@/lib/btp/contas'
import { enMots } from '../commun/metiers'
import { nomDeLaCategorie } from './textes'

/** Ce que montre la liste : toutes les dépenses du mois, ou celles à qui il manque quelque chose. */
export type Vue = 'toutes' | 'aRembourser' | 'sansJustificatif' | 'sansNif'

const VUES: Readonly<Record<Vue, Partial<FiltresContas>>> = {
  toutes: {}, aRembourser: { aRembourserSeulement: true }, sansJustificatif: { sansJustificatifSeulement: true }, sansNif: { sansNifSeulement: true },
}

export function vueDe({ aRembourserSeulement, sansJustificatifSeulement, sansNifSeulement }: FiltresContas): Vue {
  if (aRembourserSeulement) return 'aRembourser'
  if (sansJustificatifSeulement) return 'sansJustificatif'
  return sansNifSeulement ? 'sansNif' : 'toutes'
}

/** Les mêmes choix de catégorie et d'employé, avec une autre vue. */
export const avecLaVue = ({ categorie, employe }: FiltresContas, vue: Vue): FiltresContas => ({ ...FILTRES_VIDES, categorie, employe, ...VUES[vue] })

/** Un choix dont la dernière dépense vient de partir, ou de changer, ne filtre plus : sa liste ne le propose plus. */
export const choixPossibles = (filtres: FiltresContas, contas: readonly ContaEcran[]): FiltresContas => ({
  ...filtres,
  categorie: contas.some(({ categorie }) => categorie === filtres.categorie) ? filtres.categorie : null,
  employe: contas.some((conta) => cleEmploye(conta) === filtres.employe) ? filtres.employe : null,
})

/** Dépenses dont chaque mot cherché se trouve dans la catégorie, le fournisseur, la note, le chantier ou la personne. */
export function chercher(contas: readonly ContaEcran[], frappe: string, isPt: boolean): readonly ContaEcran[] {
  const mots = enMots(frappe).trim().split(' ')
  return contas.filter(({ categorie, fournisseur, description, chantierTitre, nomEmploye }) => {
    const texte = enMots([nomDeLaCategorie(categorie, isPt), fournisseur, description, chantierTitre, nomEmploye].join(' '))
    return mots.every((mot) => texte.includes(mot))
  })
}

/** Lignes de la liste, la plus récente d'abord. */
export const lignesDe = (contas: readonly ContaEcran[], filtres: FiltresContas): ContaEcran[] => filtrerContas(contas, filtres).sort(comparerContas)

/** Personnes qui ont une dépense ce mois-ci, par nom. */
export function personnesDe(contas: readonly ContaEcran[]): { cle: string; nom: string }[] {
  const noms = new Map(contas.map((conta) => [cleEmploye(conta), conta.nomEmploye]))
  return Array.from(noms, ([cle, nom]) => ({ cle, nom })).sort((a, b) => a.nom.localeCompare(b.nom))
}
