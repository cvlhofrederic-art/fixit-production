import type { SaisieConta } from '@/components/dashboard/btp/contas/api-contas'
import type { ChampsConta } from '@/hooks/dashboard/useSaisieConta'

/** Une saisie, et le poids de ses justificatifs : un fichier part tel quel, son poids suffit à le reconnaître. */
export interface SaisiePesee {
  saisie: SaisieConta
  partis: readonly number[]
}

export const poidsDuFichier = ({ size }: File): number => size

/** Le serveur enregistre un texte sans ses espaces en trop, et rien pour un texte vide. */
export const texteEnregistre = (texte: string | null): string => (texte ?? '').replace(/\s+/g, ' ').trim()

export const memeSaisie = <T extends SaisieConta | ChampsConta>(a: T, b: T): boolean => (Object.keys(a) as (keyof T)[]).every((champ) => a[champ] === b[champ])

/**
 * La saisie d'aujourd'hui corrige celle d'avant. Avec un même ticket, c'est la même dépense ; tous ses tickets remplacés, elle
 * garde son montant et son fournisseur ; sans ticket, l'un des deux, ou tout sauf le montant. Sinon, c'en est une autre, tapée
 * par-dessus la première, qui reste.
 */
export function leCorrige({ saisie: avant, partis }: SaisiePesee, { saisie, partis: tickets }: SaisiePesee): boolean {
  if (tickets.some((poids) => partis.includes(poids))) return true
  const fournisseur = texteEnregistre(saisie.fournisseur)
  const memeMontant = avant.valeur === saisie.valeur
  const memeFournisseur = texteEnregistre(avant.fournisseur) === fournisseur
  if (partis.length > 0 && tickets.length > 0) return memeMontant && memeFournisseur
  return memeMontant || (memeFournisseur && fournisseur !== '') || memeSaisie({ ...avant, valeur: saisie.valeur }, saisie)
}
