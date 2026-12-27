import { parOrdreDeCreation, type ObraDatee } from '@/lib/btp/numero-obra'

/** Dix couleurs qui se distinguent bien, dans l'ordre où les chantiers les prennent, nommées pour qui ne les voit pas. */
export const COULEURS_DES_CHANTIERS: readonly { valeur: string; pt: string; fr: string }[] = [
  { valeur: '#257de0', pt: 'Azul', fr: 'Bleu' },
  { valeur: '#f47230', pt: 'Laranja', fr: 'Orange' },
  { valeur: '#00b894', pt: 'Verde-água', fr: "Vert d'eau" },
  { valeur: '#f2a600', pt: 'Amarelo', fr: 'Jaune' },
  { valeur: '#ee7fac', pt: 'Rosa', fr: 'Rose' },
  { valeur: '#008a17', pt: 'Verde', fr: 'Vert' },
  { valeur: '#6a4ce2', pt: 'Violeta', fr: 'Violet' },
  { valeur: '#a8641f', pt: 'Ocre', fr: 'Ocre' },
  { valeur: '#0b8fb0', pt: 'Azul-petróleo', fr: 'Bleu pétrole' },
  { valeur: '#ec4647', pt: 'Vermelho', fr: 'Rouge' },
]

/**
 * Une couleur par chantier, la même sur tous les écrans. Elle vient de son rang de création : la fin d'un autre chantier ne
 * la change pas.
 */
export function couleursDesChantiers(obras: readonly ObraDatee[]): ReadonlyMap<string, string> {
  return new Map(parOrdreDeCreation(obras).map(({ id }, rang) => [id, COULEURS_DES_CHANTIERS[rang % COULEURS_DES_CHANTIERS.length].valeur]))
}
