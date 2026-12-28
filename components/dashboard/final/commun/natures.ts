import type { NatureDuPaiement } from '@/lib/btp/recettes'

const NATURES: Readonly<Record<Exclude<NatureDuPaiement['genre'], 'acompteSurFacture'>, readonly [pt: string, fr: string]>> = {
  acompte: ['Adiantamento', 'Acompte'],
  avoir: ['Nota de crédito', 'Avoir'],
  situation: ['Auto de medição', 'Situation de travaux'],
  solde: ['saldo após adiantamentos', 'solde après acomptes'],
  finale: ['Final', 'Finale'],
  unique: ['Única', 'Unique'],
}

/** Ce que règle une facture ou un paiement, dans les mots de la maquette. */
export function natureEnMots(nature: NatureDuPaiement, isPt: boolean): string {
  if (nature.genre === 'acompteSurFacture') return `${isPt ? 'adiantamento de' : 'acompte de'} ${nature.facture}`
  return NATURES[nature.genre][isPt ? 0 : 1]
}
