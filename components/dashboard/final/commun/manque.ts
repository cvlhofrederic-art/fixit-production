import { ABSENT } from './formats'

/** Pourquoi une donnée manque à l'écran : ce compte n'y a pas accès, ou le serveur ne l'a pas (encore) rendue. */
export type Manque = 'ferme' | 'non lue'

export const estManque = (donnee: unknown): donnee is Manque => donnee === 'ferme' || donnee === 'non lue'

/** La donnée si ce compte y a droit et si elle est lue ; sinon ce qui manque, jamais un faux zéro ni une fausse liste vide. */
export function donneeOuManque<T>(permise: boolean, lue: boolean, donnee: T): T | Manque {
  if (!permise) return 'ferme'
  return lue ? donnee : 'non lue'
}

/** Phrase courte sous le tiret d'un indicateur, ou à la place d'une liste. */
export function phraseDuManque(manque: Manque, isPt: boolean): string {
  if (manque === 'ferme') return isPt ? 'Sem acesso' : "Pas d'accès"
  return isPt ? 'Não carregado' : 'Non chargé'
}

/** Contenu d'un indicateur dont la donnée manque : un tiret, et pourquoi. */
export const indicateurAbsent = (manque: Manque, isPt: boolean) => ({ valeur: ABSENT, absent: true, legende: phraseDuManque(manque, isPt) })
