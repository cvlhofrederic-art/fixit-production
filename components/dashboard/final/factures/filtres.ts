import type { FactureSuivie } from '@/lib/btp/factures'
import type { Filtre } from '../commun/BarreOutils'

export type FiltreType = 'tous' | 'factures' | 'acomptes' | 'avoirs'
export type FiltreEtat = 'toutes' | 'horsBrouillons' | 'emises' | 'payees' | 'brouillons'

/** Une règle par filtre, dans l'ordre de la rangée : son nom dans les deux langues, et les factures qu'il garde. */
type Regle<T> = readonly [id: T, fr: string, pt: string, garde: (facture: FactureSuivie) => boolean]

const TYPES: readonly Regle<FiltreType>[] = [
  ['tous', 'Tous', 'Todos', () => true],
  // Situations et soldes sont des factures : seuls les acomptes et les avoirs sont à part.
  ['factures', 'Factures', 'Faturas', ({ genre }) => genre !== 'acompte' && genre !== 'avoir'],
  ['acomptes', 'Acomptes', 'Adiantamentos', ({ genre }) => genre === 'acompte'],
  ['avoirs', 'Avoirs', 'Notas de crédito', ({ genre }) => genre === 'avoir'],
]

const ETATS: readonly Regle<FiltreEtat>[] = [
  ['toutes', 'Toutes', 'Todas', () => true],
  ['horsBrouillons', 'Aucun brouillon', 'Sem rascunhos', ({ etat }) => etat !== 'brouillon'],
  ['emises', 'Émises', 'Emitidas', ({ etat }) => etat === 'emise' || etat === 'enRetard'],
  ['payees', 'Payées', 'Pagas', ({ etat }) => etat === 'payee' || etat === 'remboursee'],
  ['brouillons', 'Brouillons', 'Rascunhos', ({ etat }) => etat === 'brouillon'],
]

const regleDe = <T extends string>(regles: readonly Regle<T>[], id: T) => regles.find(([cle]) => cle === id)?.[3] ?? (() => true)

const choixDe = <T extends string>(regles: readonly Regle<T>[], factures: readonly FactureSuivie[], isPt: boolean): Filtre<T>[] =>
  regles.map(([id, fr, pt, garde]) => ({ id, libelle: isPt ? pt : fr, nombre: factures.filter(garde).length }))

/** Factures gardées par les deux rangées, et le nombre de chaque filtre : ce qu'il montrerait, l'autre rangée restant comme elle est. */
export function filtrer(factures: readonly FactureSuivie[], type: FiltreType, etat: FiltreEtat, isPt: boolean) {
  const duType = factures.filter(regleDe(TYPES, type))
  const deLEtat = factures.filter(regleDe(ETATS, etat))
  return { factures: duType.filter(regleDe(ETATS, etat)), types: choixDe(TYPES, deLEtat, isPt), etats: choixDe(ETATS, duType, isPt) }
}
