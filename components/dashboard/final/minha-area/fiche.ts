import { nomDuContrat, type TypeCompte, type TypeContrat } from '@/lib/btp/equipes'
import { libelleContrat, type EspaceSalarie, type FicheSalarieEcran } from '@/lib/btp/espace-salarie'
import type { DocumentSalarieEcran } from '@/lib/btp/documents-salaries'
import { nomDuRole } from '../commun/roles'
import { nomDuContratFinal, TYPES_DE_COMPTE } from '../equipes/lignes'

/** Compte relié à une seule fiche d'employé : tout l'écran a de quoi s'afficher. */
export type EspaceRelie = EspaceSalarie & { fiche: FicheSalarieEcran }

export const estRelie = (espace: EspaceSalarie): espace is EspaceRelie => espace.rattachement === 'relie' && espace.fiche !== null

export interface Personne {
  nom: string
  type: TypeCompte
  role: string
  /** Poste écrit dans Équipes ; vide s'il répète le rôle. */
  metier: string
  /** « Ouvrier · Maçon », avec la catégorie professionnelle du compte quand elle est remplie : elle est plus précise que le poste. */
  fonction: string
}

/** Un type inconnu est celui d'un ouvrier, comme dans Équipes. */
export function personneDe({ prenom, nom, typeCompte, categorie, rolePerso }: FicheSalarieEcran, isPt: boolean): Personne {
  const type = TYPES_DE_COMPTE.find((connu) => connu === typeCompte) ?? 'ouvrier'
  const role = nomDuRole(type, isPt)
  const sansRepeter = (mot: string) => (mot === role ? '' : mot)
  const metier = sansRepeter(rolePerso || categorie)
  return { nom: `${prenom} ${nom}`.trim(), type, role, metier, fonction: [role, sansRepeter(categorie || rolePerso)].filter(Boolean).join(' · ') }
}

/** « CDI », « CTI (sem termo) » ; vide quand la fiche n'en dit rien. Celui d'un indépendant dépend du pays de la société, s'il est lu. */
export function contratDe({ fiche: { typeContrat }, societe: { pays } }: EspaceRelie, isPt: boolean): string {
  if (!libelleContrat(typeContrat, isPt)) return ''
  const contrat = typeContrat as TypeContrat
  return pays ? nomDuContratFinal(contrat, pays, isPt) : nomDuContrat(contrat, isPt)
}

const parDepot = (a: DocumentSalarieEcran, b: DocumentSalarieEcran): number => a.creeLe.localeCompare(b.creeLe)

/** Ce que la société lui a remis, du plus ancien au plus récent : ses propres justificatifs n'en sont pas. */
export const documentsRecus = (documents: readonly DocumentSalarieEcran[]): DocumentSalarieEcran[] =>
  documents.filter(({ deposeParSalarie }) => !deposeParSalarie).sort(parDepot)

/** Le dernier contrat ajouté, sans les avenants. */
export const dernierContrat = (documents: readonly DocumentSalarieEcran[]): DocumentSalarieEcran | undefined =>
  documents.filter(({ categorie }) => categorie === 'contrat').sort(parDepot).pop()
