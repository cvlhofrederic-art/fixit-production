import type { Tantiemes } from '@/lib/administrateur-judiciaire/domain/format'
import { USAGES_LOT_FISCAL, type UsageLotFiscal } from '@/lib/administrateur-judiciaire/domain/travaux-retenue-garantie'
import { TYPE_LOT, type TypeLot } from '@/lib/data/referentiels-gesteam-judiciaire'

/**
 * Saisie d'un lot à l'écran « Lots & copropriétaires » en données réelles (décision du 18/12/2026). Fonctions pures.
 *
 * Le logiciel recopie le règlement de copropriété et l'état descriptif de division : il ne fixe et ne modifie aucune
 * quote-part. La valeur enregistrée sur le lot (Lot.tantiemes) est la quote-part des parties communes de l'état
 * descriptif ; la quote-part de charges se saisit à part, dans une clé de répartition (saisie-cles.ts). Corriger l'une ne
 * change jamais l'autre : un écart est signalé, pas corrigé.
 *
 * Numéro de lot : une seule règle de comparaison (normaliserNumeroLot) pour l'écran et pour l'import de la liste des
 * copropriétaires (db/donnees-store.ts). Aucune fusion devinée : « 012 » et « 12 », « Lot 12 » et « 12 » restent deux
 * numéros (question posée au référent métier). Pas de suppression de lot ici.
 */

/** Lot tel que les contrôles le lisent (la ligne de la base, sans ses champs de suivi). */
export interface LotLu {
  id: string
  coproprieteId: string
  numero: string
  tantiemes: Tantiemes
  type?: TypeLot | null
  usageEtatDescriptif?: UsageLotFiscal | null
}

/**
 * Forme de comparaison d'un numéro de lot : espaces insécables (larges et fines) lues comme des espaces, suites
 * d'espaces réduites à une, sans espaces autour, en minuscules. Ni le mot « lot » ni les zéros de tête ne sont retirés.
 */
export const normaliserNumeroLot = (numero: string): string =>
  numero
    .replaceAll(/[  ]/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .toLowerCase()

export interface SaisieLot {
  numero: string
  /** Quote-part des parties communes selon l'état descriptif de division. */
  tantiemes: Tantiemes
  /** Nature du lot (référentiel TYPE_LOT) ; absente ou null : non renseignée. */
  type?: TypeLot | null
  /** Usage selon l'état descriptif ou le règlement ; absent ou null : non renseigné (lu « inconnu »). */
  usageEtatDescriptif?: UsageLotFiscal | null
}

const entierPositif = (valeur: unknown): valeur is number => Number.isInteger(valeur) && (valeur as number) > 0

/**
 * Lot contrôlé, numéro sans espaces autour. `autresNumeros` : numéros des AUTRES lots du syndicat. Refus (erreur au
 * message lisible, affiché tel quel) : numéro vide ou déjà pris après normalisation, quote-part qui n'est pas une
 * fraction d'entiers positifs au plus égale à 1, nature hors du référentiel, usage hors de la liste.
 */
export function validerLot(saisie: SaisieLot, autresNumeros: readonly string[]): Required<SaisieLot> {
  const numero = saisie.numero.trim()
  const cle = normaliserNumeroLot(numero)
  if (!cle) throw new Error('Numéro de lot attendu.')
  if (autresNumeros.some((autre) => normaliserNumeroLot(autre) === cle))
    throw new Error(`Le lot «\u00A0${numero}\u00A0» existe déjà dans ce syndicat\u00A0: un numéro de lot ne sert qu’une fois.`)
  const { numerateur, denominateur } = saisie.tantiemes
  if (!entierPositif(numerateur) || !entierPositif(denominateur) || numerateur > denominateur)
    throw new Error(
      `Quote-part des parties communes invalide (${String(numerateur)}/${String(denominateur)})\u00A0: deux nombres entiers positifs sont attendus, la quote-part au plus égale à la base.`,
    )
  const type = saisie.type ?? null
  if (type !== null && !(TYPE_LOT as readonly string[]).includes(type)) throw new Error(`Nature de lot inconnue\u00A0: «\u00A0${String(type)}\u00A0».`)
  const usageEtatDescriptif = saisie.usageEtatDescriptif ?? null
  if (usageEtatDescriptif !== null && !(USAGES_LOT_FISCAL as readonly string[]).includes(usageEtatDescriptif))
    throw new Error(`Usage inconnu\u00A0: «\u00A0${String(usageEtatDescriptif)}\u00A0».`)
  return { numero, tantiemes: { numerateur, denominateur }, type, usageEtatDescriptif }
}

export type CodeAnomalieLots = 'sans_quote_part' | 'bases_differentes' | 'somme_differente' | 'numero_en_double'

export interface AnomalieLots {
  code: CodeAnomalieLots
  /** Identifiants des lots concernés, dans l'ordre des numéros de lot. */
  lots: string[]
  /** somme_differente : somme des quotes-parts enregistrées. */
  total?: number
  /** bases_differentes : les bases rencontrées, dans l'ordre des lots ; somme_differente : la base commune. */
  bases?: number[]
}

/** Lots dans l'ordre des numéros (« 2 » avant « 10 »), comme la clé générale et les écrans. */
export const trierLotsParNumero = <L extends { numero: string }>(lots: readonly L[]): L[] =>
  [...lots].sort((a, b) => a.numero.localeCompare(b.numero, 'fr', { numeric: true }))

/**
 * Contrôles des quotes-parts des parties communes d'un syndicat, signalés et jamais corrigés d'office :
 * - sans_quote_part : lots dont le numérateur n'est pas un entier positif ;
 * - bases_differentes : les lots qui ont une quote-part ne sont pas tous sur la même base ;
 * - somme_differente : sur une base commune, la somme des quotes-parts n'est pas cette base (lot manquant ou erreur) ;
 * - numero_en_double : plusieurs lots portent le même numéro après normalisation (possible après un import : l'import
 *   cherche le lot hors transaction).
 * Les trois premiers sont, dans cet ordre, les refus de la clé générale tirée des lots (db/appels-de-fonds.ts) ; le
 * dernier n'est pas un refus pour l'appel. Aucun lot : aucune anomalie.
 */
export function controlerQuotesPartsLots(lots: readonly LotLu[]): AnomalieLots[] {
  const tries = trierLotsParNumero(lots)
  const anomalies: AnomalieLots[] = []
  const avecQuotePart = tries.filter((l) => entierPositif(l.tantiemes?.numerateur))
  const sans = tries.filter((l) => !avecQuotePart.includes(l))
  if (sans.length > 0) anomalies.push({ code: 'sans_quote_part', lots: sans.map((l) => l.id) })
  const bases = [...new Set(avecQuotePart.map((l) => l.tantiemes.denominateur))]
  if (bases.length > 1) anomalies.push({ code: 'bases_differentes', lots: avecQuotePart.map((l) => l.id), bases })
  if (bases.length === 1) {
    const total = avecQuotePart.reduce((s, l) => s + l.tantiemes.numerateur, 0)
    if (total !== bases[0]) anomalies.push({ code: 'somme_differente', lots: avecQuotePart.map((l) => l.id), total, bases })
  }
  const parNumero = new Map<string, string[]>()
  for (const l of tries) {
    const cle = normaliserNumeroLot(l.numero)
    parNumero.set(cle, [...(parNumero.get(cle) ?? []), l.id])
  }
  const doubles = [...parNumero.values()].filter((ids) => ids.length > 1).flat()
  if (doubles.length > 0) anomalies.push({ code: 'numero_en_double', lots: doubles })
  return anomalies
}
