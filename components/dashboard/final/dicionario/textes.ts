import { accorder, compteInsecable } from '../commun/formats'

type Mots = readonly [un: string, plusieurs: string]
interface Accord { pt: Mots; fr: Mots }

const NOMS = {
  situation: { pt: ['situação', 'situações'], fr: ['situation', 'situations'] },
  reconnue: { pt: ['situação reconhecida', 'situações reconhecidas'], fr: ['situation reconnue', 'situations reconnues'] },
  materiau: { pt: ['material', 'materiais'], fr: ['matériau', 'matériaux'] },
  propose: { pt: ['material proposto', 'materiais propostos'], fr: ['matériau proposé', 'matériaux proposés'] },
  etape: { pt: ['etapa', 'etapas'], fr: ['étape', 'étapes'] },
  optionnel: { pt: ['opcional', 'opcionais'], fr: ['optionnel', 'optionnels'] },
  photo: { pt: ['foto analisada', 'fotos analisadas'], fr: ['photo analysée', 'photos analysées'] },
  famille: { pt: ['família', 'famílias'], fr: ['famille', 'familles'] },
  ouvrage: { pt: ['tipo de obra', 'tipos de obra'], fr: ["type d'ouvrage", "types d'ouvrage"] },
} as const satisfies Record<string, Accord>

/** « 3 situações », « 1 étape », sans coupure entre le nombre et son mot. */
export function combien(n: number, nom: keyof typeof NOMS, isPt: boolean): string {
  const [un, plusieurs]: Mots = NOMS[nom][isPt ? 'pt' : 'fr']
  return compteInsecable(n, un, plusieurs, isPt)
}

/** « Ver as 13 situações », « Voir les 43 matériaux » ; « Ver menos » une fois la liste montrée en entier. */
export function voirTout(n: number, nom: 'situation' | 'materiau', depliee: boolean, isPt: boolean): string {
  if (depliee) return isPt ? 'Ver menos' : 'Voir moins'
  const [un, plusieurs]: Mots = NOMS[nom][isPt ? 'pt' : 'fr']
  if (!isPt) return `Voir les ${n} ${accorder(n, un, plusieurs, isPt)}`
  return `Ver ${nom === 'situation' ? 'as' : 'os'} ${n} ${plusieurs}`
}

interface Exemple { teinte: 'a' | 't' | 'p' | 'v' | 'y' | 'b'; pt: string; fr: string }

/** Mots à essayer : chacun donne un résultat (tests/components/dicionario-final.test.tsx). */
export const EXEMPLES: readonly Exemple[] = [
  { teinte: 'a', pt: 'Infiltração', fr: 'Infiltration' },
  { teinte: 'a', pt: 'Fissuras', fr: 'Fissures' },
  { teinte: 't', pt: 'Telhas', fr: 'Tuiles' },
  { teinte: 'p', pt: 'Azulejo', fr: 'Carrelage' },
  { teinte: 'v', pt: 'Bolor', fr: 'Moisissure' },
  { teinte: 'y', pt: 'Silicone', fr: 'Silicone' },
  { teinte: 'b', pt: 'Fuga', fr: 'Fuite' },
]
