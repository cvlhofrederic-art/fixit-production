import { useState } from 'react'
import type { ChampsConta } from '@/hooks/dashboard/useSaisieConta'
import { dateDuJour, dateValide, lireMontant, VALEUR_MAX_CONTA } from '@/lib/btp/contas'
import type { TextesContas } from '@/components/dashboard/btp/contas/textes'
import { euros } from '../commun/formats'

export interface Refus {
  champ: 'date' | 'valeur'
  message: string
}

/** Pourquoi ce montant ne se lit pas ; vide s'il est bon. « 1.234 » se lirait 1 234 à Porto et 1,234 à Paris. */
function refusDuMontant(saisi: string, T: TextesContas, isPt: boolean): string {
  const montant = lireMontant(saisi)
  if (montant === null) {
    if (/^\s*\d+[.,]\d{3,}[\s€]*$/.test(saisi)) return isPt ? 'Escreva o valor sem separador de milhares e com dois decimais no máximo: 1234 ou 1234,50.' : 'Écrivez le montant sans séparateur de milliers et avec deux décimales au plus : 1234 ou 1234,50.'
    return T.valeurInvalide
  }
  if (montant <= 0) return isPt ? 'O valor tem de ser superior a zero.' : 'Le montant doit être supérieur à zéro.'
  if (montant > VALEUR_MAX_CONTA) return isPt ? `O valor não pode passar de ${euros(VALEUR_MAX_CONTA)}.` : `Le montant ne peut pas dépasser ${euros(VALEUR_MAX_CONTA)}.`
  return ''
}

/** Premier champ à corriger avant d'envoyer, dans l'ordre de la fenêtre. */
export function refusDe({ date, valeur }: ChampsConta, T: TextesContas, isPt: boolean): Refus | null {
  const montant = refusDuMontant(valeur, T, isPt)
  if (montant) return { champ: 'valeur', message: montant }
  if (!dateValide(date)) return { champ: 'date', message: T.dateInvalide }
  if (date > dateDuJour()) return { champ: 'date', message: isPt ? 'A data da despesa não pode ser no futuro.' : 'La date de la dépense ne peut pas être dans le futur.' }
  return null
}

/** Le refus montré, effacé dès que son champ change. */
export function useRefus(champs: ChampsConta, T: TextesContas, isPt: boolean) {
  const [refus, setRefus] = useState<(Refus & { saisi: string }) | null>(null)
  const montre = refus && champs[refus.champ] === refus.saisi ? refus : null
  /** Vrai si la dépense peut partir. */
  const verifier = (): boolean => {
    const trouve = refusDe(champs, T, isPt)
    setRefus(trouve && { ...trouve, saisi: champs[trouve.champ] })
    return trouve === null
  }
  return { refus: montre, verifier }
}
