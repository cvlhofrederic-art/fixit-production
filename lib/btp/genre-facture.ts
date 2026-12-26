/** Type d'une facture d'une société BTP, documents anciens compris. Logique pure, sans texte affiché. */

import type { FacturePainel } from '@/lib/btp/painel'
import { estDuType, sousTypeDe } from '@/lib/documents/liste-effective'

export type GenreFacture = 'facture' | 'acompte' | 'situation' | 'avoir' | 'solde'

const SOUS_TYPES: ReadonlySet<string> = new Set<GenreFacture>(['acompte', 'situation', 'avoir'])

/** Sans sous-type enregistré (documents anciens), le début du numéro ou du titre le dit, en français ou en portugais. */
const INDICES: readonly (readonly [genre: GenreFacture, numero: RegExp, titre: RegExp])[] = [
  ['avoir', /^(?:av|nc)[- ]/, /^(?:avoir|nota de credito)/],
  ['situation', /sit/, /^(?:facture de |fatura de )?situa(?:tion|cao)/],
  ['acompte', /(?:aco|^a[cd]-)/, /^(?:facture d'|fatura de )?(?:acompte|adiantamento)/],
  ['solde', /sol/, /^(?:facture de |fatura de )?(?:solde|saldo)/],
]

/** La facture de solde créée d'un devis s'enregistre « standard » : seul le titre que le logiciel lui écrit la distingue. */
const TITRE_DE_SOLDE = /^(?:facture de solde|fatura de saldo)(?: —|$)/

/** En minuscules, sans accents ni espaces autour ('' si ce n'est pas un texte). */
export const sansAccents = (texte: unknown): string => (typeof texte === 'string' ? texte : '').normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase().trim()

/** Type d'une facture. Une seule règle : liste des factures, Tableau de bord, Recettes et Pipeline. */
export function genreFacture(doc: FacturePainel): GenreFacture {
  const sousType = sousTypeDe(doc)
  if (SOUS_TYPES.has(sousType)) return sousType as GenreFacture
  if (estDuType(doc, 'avoir')) return 'avoir'
  const titre = sansAccents(doc.docTitle)
  if (doc.factureSubType) return TITRE_DE_SOLDE.test(titre) ? 'solde' : 'facture'
  const numero = sansAccents(doc.docNumber)
  return INDICES.find(([, parNumero, parTitre]) => parNumero.test(numero) || parTitre.test(titre))?.[0] ?? 'facture'
}
