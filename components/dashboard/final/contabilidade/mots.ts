import type { GenreFacture } from '@/lib/btp/genre-facture'
import { compte, euros, eurosSignes, INSECABLE } from '../commun/formats'
import { GENRES } from '../factures/libelles'

/** Texte dans la langue de l'écran. */
export type Mots = Readonly<{ pt: string; fr: string }>

export const dire = (mots: Mots, isPt: boolean): string => (isPt ? mots.pt : mots.fr)

const SITUATION: Mots = { pt: 'Auto de medição', fr: 'Situation de travaux' }
/** Genre d'une vente ; une situation porte ici son nom entier, celui du document. */
export const genreEnMots = (genre: GenreFacture, isPt: boolean): string => dire(genre === 'situation' ? SITUATION : GENRES[genre], isPt)

/** Un montant qui peut être négatif (une perte, un crédit) : son signe est un vrai moins. */
export const montant = (valeur: number): string => (valeur < 0 ? eurosSignes(valeur) : euros(valeur))

/** Pourquoi la TVA et le TTC d'une période manquent : ces factures n'ont que leur total hors taxe. */
export const tvaInconnue = (factures: number, isPt: boolean): string => (isPt
  ? `IVA desconhecido: ${compte(factures, 'fatura', 'faturas', isPt)}`
  : `TVA inconnue${INSECABLE}: ${compte(factures, 'facture', 'factures', isPt)}`)

/** « 23 », « 5,5 » : un taux sans son signe. */
export const taux = (valeur: number): string => String(valeur).replace('.', ',')
