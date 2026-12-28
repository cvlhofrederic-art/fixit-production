// Une ligne du document telle que l'écran la montre : montants, unité, ligne vierge. Aucun affichage ici.
import type { CSSProperties } from 'react'
import type { ProductLine, ServiceBasic } from '@/lib/devis-types'
import { fmtN4 } from '@/lib/devis-format'
import { UNITES_TABLEAU } from '@/lib/btp/editeur-devis'
import { prixUniqueDuCatalogue, uniteDuCatalogue } from '@/lib/devis-prerempli'
import { lireRemise, montantNetLigne } from '@/lib/remise-commerciale'
import { grouperMilliers, INSECABLE } from '../../../commun/formats'

export type ModificationDeLigne = Partial<ProductLine>

/** Ligne jamais remplie : celle que le logiciel ouvre d'office dans chaque tableau, et qu'aucun PDF n'imprime. */
export const ligneVierge = (ligne: ProductLine): boolean => (
  !ligne.description?.trim() && !ligne.lineDetail?.trim() && !ligne.priceHT && !ligne.etapes?.length && !lireRemise(ligne.remise)
)

export const montantHT = (ligne: ProductLine): number => montantNetLigne(ligne.qty || 0, ligne.priceHT || 0, ligne.remise)

/** Taux ajouté au montant de la ligne : aucun quand c'est le client qui règle la taxe, ou quand la société n'en facture pas. */
export const tauxApplique = (ligne: ProductLine, taxee: boolean): number => (taxee ? ligne.tvaRate || 0 : 0)

export const montantTTC = (ligne: ProductLine, taux: number): number => montantHT(ligne) * (1 + taux / 100)

/** Prix unitaire qui donne ce total. Une quantité à zéro compte pour un, sinon le prix serait infini. */
export const prixPourUnTotalHT = (ligne: ProductLine, total: number): number => total / (ligne.qty || 1)
export const prixPourUnTotalTTC = (ligne: ProductLine, total: number, taux: number): number => prixPourUnTotalHT(ligne, total / (1 + taux / 100))

/** Prix unitaire d'un document émis : jusqu'à quatre décimales, comme il a été saisi (« 9,0909 € »). */
export function prixUnitaireLu(prix: number): string {
  const [entier = '0', decimales] = (fmtN4(Math.abs(prix)) || '0').split(',')
  // « 12,5 » se lit « 12,50 € », comme tout montant.
  const fin = decimales ? `,${decimales.padEnd(2, '0')}` : ''
  return `${prix < 0 ? '-' : ''}${grouperMilliers(entier)}${fin}${INSECABLE}€`
}

/** Au-delà, un nombre ne tient plus dans sa case à la taille ordinaire. */
const CARACTERES_D_UNE_CASE = 10

/**
 * Place d'un nombre dans sa case. Court : sur grand écran, la maquette laisse à droite la place des flèches de son champ, que
 * le téléphone n'a pas. Plus long que `place` caractères, il la reprend ; très long, il s'écrit plus petit. Jamais coupé.
 */
export function placeDuNombre(texte: string, place: number): CSSProperties | undefined {
  if (texte.length <= place) return { paddingRight: 'clamp(7px, calc((100vw - 760px) * 100), 22px)' }
  return texte.length > CARACTERES_D_UNE_CASE ? { fontSize: 10.5, paddingInline: 4 } : undefined
}

/** Un total de plus de treize caractères rapetisse d'autant : il reste dans sa colonne. */
export const tailleDuTotal = (texte: string): CSSProperties | undefined => (
  texte.length > 13 ? { fontSize: Math.floor((16 * 13) / texte.length) } : undefined
)

/** Unités dont l'abréviation ne se devine pas, ou n'est que le mot français (lot, sac) : écrites en entier, comme dans la maquette. */
const EN_TOUTES_LETTRES: ReadonlySet<string> = new Set(['rl', 'j', 'sem', 'f', 'lot', 'sac'])
/** Le dictionnaire garde l'abréviation française devant le mot portugais ; le PDF portugais écrit celles-ci. */
const ABREGES_PORTUGAIS = new Map([['Peça', 'pç'], ['Conjunto', 'cj']])
/** « Valor global » ne tient pas dans la colonne : « vg », l'abréviation des devis portugais. */
const abregerDeuxMots = (mot: string): string => (mot.includes(' ') ? mot.split(' ').map((partie) => partie.slice(0, 1)).join('') : mot)

export interface Unite {
  valeur: string
  court: string
  long: string
}

/** Unités du logiciel, dans la langue de l'écran. */
export const unitesAffichees = (tx: (texte: string) => string): Unite[] => UNITES_TABLEAU.map(({ value, label }) => {
  const long = tx(label)
  const [abrege = long, mot = long] = long.split(' — ')
  return { valeur: value, long, court: EN_TOUTES_LETTRES.has(value) ? abregerDeuxMots(mot.toLowerCase()) : ABREGES_PORTUGAIS.get(mot) ?? abrege }
})

/** Unité d'une ligne. Une unité hors liste (document importé) se montre telle quelle, au lieu de la première de la liste. */
export function uniteDeLaLigne(ligne: ProductLine, unites: readonly Unite[]): Unite {
  const connue = unites.find(({ valeur }) => valeur === ligne.unit)
  if (connue) return connue
  const texte = ligne.customUnit || ligne.unit || 'u'
  return { valeur: ligne.unit, court: texte, long: texte }
}

const estUneUnite = (texte: string | undefined): texte is string => UNITES_TABLEAU.some(({ value }) => value === texte)

/** Unité d'un élément du catalogue. Une prestation de la société la note déjà comme un devis (« [unit:m2] ») ; les autres, en toutes lettres. */
export function uniteDeLElement(element: ServiceBasic): string | undefined {
  const notee = /\[unit:([^|\]]+)/.exec(element.description ?? '')?.[1]
  if (estUneUnite(notee)) return notee
  const lue = uniteDuCatalogue(element)
  return estUneUnite(lue) ? lue : undefined
}

/** Ce qu'une ligne ajoutée reprend d'un élément du catalogue, dans un tableau où le formulaire actuel n'en propose pas. */
export function repriseDuCatalogue(element: ServiceBasic): ModificationDeLigne {
  const unit = uniteDeLElement(element)
  return { description: element.name, priceHT: prixUniqueDuCatalogue(element), ...(unit && { unit }) }
}

/** Numéro que le logiciel donnera à la prochaine ligne du tableau (useLignesDevis). */
export const prochainNumero = (lignes: readonly ProductLine[]): number => Math.max(0, ...lignes.map(({ id }) => id)) + 1

/** Clé d'affichage de chaque ligne : son numéro, départagé quand un import l'a donné deux fois. */
export function clesDesLignes(lignes: readonly ProductLine[]): string[] {
  const vues = new Map<number, number>()
  return lignes.map(({ id }) => {
    const deja = vues.get(id) ?? 0
    vues.set(id, deja + 1)
    return deja === 0 ? String(id) : `${id}-${deja}`
  })
}
