import { vueDroitsLots, type PersonneEnPlace } from '@/components/administrateur-judiciaire/modules/finances/appels/appels-vue'
import { CODE_CLE_GENERALE } from '@/lib/administrateur-judiciaire/db/appels-de-fonds'
import { comparerNombreLots, phraseEcartNombreLots } from '@/lib/administrateur-judiciaire/domain/alerte-mandataire-ad-hoc'
import type { EcheanceAppelSuivie } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import { formatNombre, formatTantiemes, libelleLot, lotDansUnePhrase } from '@/lib/administrateur-judiciaire/domain/format'
import {
  estQualiteCopropriete,
  positionsEnPlace,
  type CompteCoproprietaire,
  type Identite,
  type Position,
} from '@/lib/administrateur-judiciaire/domain/identites-positions'
import {
  cleVerrouillee,
  ecartBaseDeclaree,
  ecartsQuotePartEtCleGenerale,
  type CleAvecBase,
} from '@/lib/administrateur-judiciaire/domain/saisie-cles'
import {
  controlerQuotesPartsLots,
  normaliserNumeroLot,
  trierLotsParNumero,
  type AnomalieLots,
  type LotLu,
} from '@/lib/administrateur-judiciaire/domain/saisie-lots'
import type { UsageLotFiscal } from '@/lib/administrateur-judiciaire/domain/travaux-retenue-garantie'

/**
 * Vue de l'écran « Lots & copropriétaires » en données réelles (décision du 18/12/2026) : lignes des lots, indicateurs,
 * alertes des contrôles du syndicat, lignes des clés. Fonctions pures, sur les tables lues pour l'écran « Appels de
 * fonds » (db/appels-de-fonds.lireDonneesAppels). Les contrôles sont signalés, jamais corrigés d'office : la quote-part des
 * parties communes d'un lot (état descriptif de division) et ses tantièmes dans la clé 001 (état de répartition des
 * charges) sont deux données, chacune avec sa source.
 */

export interface DonneesLots {
  lots: readonly LotLu[]
  positions: readonly Position[]
  identites: readonly Pick<Identite, 'id' | 'nom' | 'prenom'>[]
  comptes: readonly CompteCoproprietaire[]
  cles: readonly CleAvecBase[]
  echeances: readonly EcheanceAppelSuivie[]
  /** Anciennes fiches que la reprise créerait encore. */
  fichesAReprendre: number
}

/** Pastille d'état : couleur (classes du module) et texte. */
export interface EtatAffiche {
  kind: 'sage' | 'amber' | 'rust' | 'navy'
  texte: string
}

/** Libellés de l'usage selon l'état descriptif ou le règlement. */
export const LIBELLES_USAGE: Readonly<Record<UsageLotFiscal, string>> = {
  habitation: 'Habitation',
  professionnel: 'Professionnel',
  commercial: 'Commercial',
  mixte: 'Mixte',
  inconnu: 'Inconnu',
}

/** Valeurs en texte des colonnes de nombres : affichées en police courante, pas à chasse fixe comme un nombre. */
export const QUOTE_PART_A_SAISIR = 'À saisir'
export const ABSENT_DE_LA_CLE = 'Absent de la clé'

const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? 's' : ''}`
const entierPositif = (valeur: unknown): valeur is number => Number.isInteger(valeur) && (valeur as number) > 0

/** Clé générale « 001 » du syndicat, ou null. */
export const cleGenerale = (cles: readonly CleAvecBase[]): CleAvecBase | null => cles.find((c) => c.code === CODE_CLE_GENERALE) ?? null

/** « Nom — qualité part · compte série » (part et compte omis s'ils manquent), comme sur l'écran « Appels de fonds ». */
const libellePersonne = (p: PersonneEnPlace): string => [`${p.nom} — ${p.qualite}`, p.part, p.serie && `· compte ${p.serie}`].filter(Boolean).join(' ')

export interface LigneLot {
  lotId: string
  numero: string
  /** Nature du lot ; vide : non renseignée. */
  nature: string
  /** Usage selon l'état descriptif ; vide : non renseigné. */
  usage: string
  /** Quote-part des parties communes (« 450/1 000 »), ou « À saisir ». */
  quotePart: string
  /** Tantièmes du lot dans la clé 001, « Absent de la clé », ou null sans clé 001. */
  cle001: string | null
  /** Copropriétaires en place ce jour, avec leur compte. */
  titulaires: string[]
  /** Aucune position de copropriété en place : le rattachement est proposé. */
  sansCoproprietaire: boolean
  etats: EtatAffiche[]
}

/** Lignes de l'onglet « Lots », par numéro de lot, à la date donnée (droits en place ce jour-là). */
export function lignesLots(d: DonneesLots, date: string): LigneLot[] {
  const generale = cleGenerale(d.cles)
  const dansLaCle = new Map(generale?.lots.map((l) => [l.lotId, l.tantiemes]))
  const enEcart = new Set(ecartsQuotePartEtCleGenerale(d.lots, generale).map((e) => e.lotId))
  const enDouble = new Set(controlerQuotesPartsLots(d.lots).find((a) => a.code === 'numero_en_double')?.lots)
  const droits = new Map(vueDroitsLots({ lots: d.lots, positions: d.positions, identites: d.identites, comptes: d.comptes }, date).map((x) => [x.lotId, x]))
  return trierLotsParNumero(d.lots).map((lot): LigneLot => {
    const droitsDuLot = droits.get(lot.id)
    const proprietaires = positionsEnPlace([...d.positions], lot.id, date).filter((p) => estQualiteCopropriete(p.qualite))
    const sansCoproprietaire = proprietaires.length === 0
    const idsProprietaires = new Set(proprietaires.map((p) => p.id))
    const quotePartValide = entierPositif(lot.tantiemes?.numerateur)
    const etats: EtatAffiche[] = []
    if (sansCoproprietaire) etats.push({ kind: 'rust', texte: 'Sans copropriétaire' })
    else if (droitsDuLot?.anomalie) etats.push({ kind: 'rust', texte: droitsDuLot.anomalie })
    if (enDouble.has(lot.id)) etats.push({ kind: 'amber', texte: 'Numéro en double' })
    if (!quotePartValide) etats.push({ kind: 'amber', texte: 'Quote-part à saisir' })
    else if (enEcart.has(lot.id)) etats.push({ kind: 'amber', texte: `Écart avec la clé ${CODE_CLE_GENERALE}` })
    if (etats.length === 0) etats.push({ kind: 'sage', texte: 'Droits complets' })
    const tantiemesDansLaCle = dansLaCle.get(lot.id)
    return {
      lotId: lot.id,
      numero: lot.numero,
      nature: lot.type ?? '',
      usage: lot.usageEtatDescriptif ? LIBELLES_USAGE[lot.usageEtatDescriptif] : '',
      quotePart: quotePartValide ? formatTantiemes(lot.tantiemes) : QUOTE_PART_A_SAISIR,
      cle001: generale ? (tantiemesDansLaCle === undefined ? ABSENT_DE_LA_CLE : formatNombre(tantiemesDansLaCle)) : null,
      titulaires: (droitsDuLot?.enPlace ?? []).filter((p) => idsProprietaires.has(p.positionId)).map(libellePersonne),
      sansCoproprietaire,
      etats,
    }
  })
}

export interface IndicateursLots {
  lots: number
  /** Nombre de lots saisi sur la fiche de la copropriété. */
  lotsSaisisSurLaFiche: number
  /** « total/base » des quotes-parts des parties communes ; « Bases différentes » ; « — » sans lot. */
  quotesParts: string
  /** Total différent de la base, ou bases différentes : une alerte le dit. Un lot sans quote-part n'y suffit pas. */
  quotesPartsEnEcart: boolean
  sansCoproprietaire: number
  cles: number
  clesVerrouillees: number
}

export function indicateursLots(d: DonneesLots, lotsSaisisSurLaFiche: number, date: string): IndicateursLots {
  const valides = d.lots.filter((l) => entierPositif(l.tantiemes?.numerateur))
  const bases = [...new Set(valides.map((l) => l.tantiemes.denominateur))]
  let quotesParts = '—'
  if (bases.length > 1) quotesParts = 'Bases différentes'
  else if (bases.length === 1) quotesParts = formatTantiemes({ numerateur: valides.reduce((s, l) => s + l.tantiemes.numerateur, 0), denominateur: bases[0] })
  return {
    lots: d.lots.length,
    lotsSaisisSurLaFiche,
    quotesParts,
    quotesPartsEnEcart: controlerQuotesPartsLots(d.lots).some((a) => a.code === 'bases_differentes' || a.code === 'somme_differente'),
    sansCoproprietaire: lignesLots(d, date).filter((l) => l.sansCoproprietaire).length,
    cles: d.cles.length,
    clesVerrouillees: d.cles.filter((c) => cleVerrouillee(c, d.echeances)).length,
  }
}

export interface AlerteLots {
  /** Identifiant stable de l'alerte (clé d'affichage). */
  cle: string
  kind: 'warn' | 'rust'
  titre: string
  detail?: string
}

/** Lots nommés dans une phrase : « lot 2, lot 3 ». */
const nommer = (lots: readonly LotLu[], ids: readonly string[]): string =>
  trierLotsParNumero(lots.filter((l) => ids.includes(l.id)))
    .map((l) => lotDansUnePhrase(l.numero.trim()))
    .join(', ')

/** Numéros en double, chacun une fois avec son nombre de lignes ; écritures différentes (« a1 », « A1 ») : celle de la première ligne. */
function nommerDoubles(lots: readonly LotLu[], ids: readonly string[]): string {
  const parNumero = new Map<string, LotLu[]>()
  for (const lot of trierLotsParNumero(lots.filter((l) => ids.includes(l.id)))) {
    const cle = normaliserNumeroLot(lot.numero)
    parNumero.set(cle, [...(parNumero.get(cle) ?? []), lot])
  }
  return [...parNumero.values()].map((lignes) => `${lotDansUnePhrase(lignes[0].numero.trim())} (${lignes.length} lignes)`).join(', ')
}

/**
 * Lots de la base la moins représentée : « lot 5 sur 10 000 » (décision du 22/12/2026). Bases à égalité : les lots de
 * chacune, le logiciel ne dit pas laquelle est fausse.
 */
function nommerBasesMinoritaires(lots: readonly LotLu[], { lots: ids, bases = [] }: AnomalieLots): string {
  const parBase = bases.map((base) => ({ base, ids: ids.filter((id) => lots.find((l) => l.id === id)?.tantiemes.denominateur === base) }))
  const minimum = Math.min(...parBase.map((b) => b.ids.length))
  return parBase
    .filter((b) => b.ids.length === minimum)
    .map((b) => `${nommer(lots, b.ids)} sur ${formatNombre(b.base)}`)
    .join('\u00A0; ')
}

function alerteEcartsCleGenerale(d: DonneesLots): AlerteLots | null {
  const ecarts = ecartsQuotePartEtCleGenerale(d.lots, cleGenerale(d.cles))
  if (ecarts.length === 0) return null
  const phrases = ecarts.map((e) => {
    if (e.numero === null) return `Un lot de la clé (${formatNombre(e.dansLaCle ?? 0)} tantièmes) n’est plus dans la liste.`
    const lot = libelleLot(e.numero.trim())
    if (e.dansLaCle === null) return `${lot}\u00A0: absent de la clé.`
    return `${lot}\u00A0: ${e.quotePart === null ? 'sans quote-part' : formatNombre(e.quotePart)} sur le lot, ${formatNombre(e.dansLaCle)} dans la clé.`
  })
  return {
    cle: 'ecart_cle_generale',
    kind: 'warn',
    titre: `${pluriel(ecarts.length, 'écart')} entre la quote-part des parties communes et la clé ${CODE_CLE_GENERALE}`,
    detail: `${phrases.join(' ')} La clé ${CODE_CLE_GENERALE} n’est pas modifiée\u00A0: les deux valeurs ont chacune leur source.`,
  }
}

function alerteSansCoproprietaire(d: DonneesLots, date: string): AlerteLots | null {
  const sans = lignesLots(d, date).filter((l) => l.sansCoproprietaire)
  if (sans.length === 0) return null
  const un = sans.length === 1
  const blocage = un ? 'Il bloquera l’appel des clés qui le contiennent.' : 'Ils bloqueront l’appel des clés qui les contiennent.'
  const reprise = d.fichesAReprendre > 0 ? ' Des fiches restent à reprendre\u00A0: la reprise peut leur donner un copropriétaire.' : ''
  return {
    cle: 'sans_coproprietaire',
    kind: 'rust',
    titre: `${pluriel(sans.length, 'lot')} sans copropriétaire en place\u00A0: ${sans.map((l) => lotDansUnePhrase(l.numero.trim())).join(', ')}.`,
    detail: `${blocage}${reprise}`,
  }
}

/**
 * Alertes des contrôles du syndicat, dans l'ordre : nombre de lots (la phrase de l'alerte du mandataire ad hoc, J67, R32),
 * lots sans quote-part, bases différentes, somme différente de la base, numéros en double, écarts avec la clé 001, lots
 * clés dont le total diffère de la base déclarée (une alerte par clé, relecture du 19/12/2026 : le seul contrôle qui
 * touche le montant appelé), lots sans copropriétaire. Aucun lot : aucune alerte (l'état vide le dit).
 */
export function alertesLots(d: DonneesLots, lotsSaisisSurLaFiche: number, date: string): AlerteLots[] {
  if (d.lots.length === 0) return []
  const alertes: AlerteLots[] = []
  const nombre = comparerNombreLots(lotsSaisisSurLaFiche, d.lots)
  if (nombre.ecart && nombre.lotsDeLaListe !== null)
    alertes.push({
      cle: 'nombre_lots',
      kind: 'warn',
      titre: 'Nombre de lots à vérifier',
      detail: `${phraseEcartNombreLots(lotsSaisisSurLaFiche, nombre.lotsDeLaListe)} Ce n’est pas un avis juridique.`,
    })
  for (const a of controlerQuotesPartsLots(d.lots)) {
    if (a.code === 'sans_quote_part')
      alertes.push({ cle: a.code, kind: 'warn', titre: `${a.lots.length > 1 ? 'Lots' : 'Lot'} sans quote-part des parties communes\u00A0: ${nommer(d.lots, a.lots)}.` })
    if (a.code === 'bases_differentes')
      alertes.push({
        cle: a.code,
        kind: 'warn',
        titre: `Quotes-parts des parties communes sur des bases différentes (${(a.bases ?? []).map((b) => formatNombre(b)).join(', ')})\u00A0: ${nommerBasesMinoritaires(d.lots, a)}.`,
      })
    if (a.code === 'somme_differente')
      alertes.push({
        cle: a.code,
        kind: 'warn',
        titre: `Les quotes-parts des parties communes totalisent ${formatNombre(a.total ?? 0)}/${formatNombre(a.bases?.[0] ?? 0)}\u00A0: lot manquant ou quote-part à corriger.`,
      })
    if (a.code === 'numero_en_double') alertes.push({ cle: a.code, kind: 'warn', titre: `Numéros de lot en double\u00A0: ${nommerDoubles(d.lots, a.lots)}.` })
  }
  const ecarts = alerteEcartsCleGenerale(d)
  if (ecarts) alertes.push(ecarts)
  for (const cle of [...d.cles].sort((a, b) => a.code.localeCompare(b.code))) {
    const ecart = ecartBaseDeclaree(cle)
    if (ecart)
      alertes.push({
        cle: `base_declaree_${cle.code}`,
        kind: 'warn',
        titre: `Clé ${cle.code}\u00A0: ses lots totalisent ${formatNombre(ecart.total)} tantièmes, pour une base déclarée de ${formatNombre(ecart.base)}.`,
        detail: 'Un appel sur cette clé est refusé tant que l’écart n’est pas levé\u00A0: corriger la clé ou sa base déclarée.',
      })
  }
  const sans = alerteSansCoproprietaire(d, date)
  if (sans) alertes.push(sans)
  return alertes
}

export interface LigneCle {
  id: string
  code: string
  libelle: string
  nombreLots: number
  total: number
  baseDeclaree: number | null
  verrouillee: boolean
  etats: EtatAffiche[]
  /** Lots de la clé, dans l'ordre de la clé, avec leur numéro (« ? » : lot absent de la liste). */
  lots: { lotId: string; numero: string; tantiemes: number }[]
}

/** Lignes de l'onglet « Clés de répartition », par code. */
export function lignesCles(d: Pick<DonneesLots, 'lots' | 'cles' | 'echeances'>): LigneCle[] {
  const numeroDe = new Map(d.lots.map((l) => [l.id, l.numero]))
  return [...d.cles]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((cle): LigneCle => {
      const verrouillee = cleVerrouillee(cle, d.echeances)
      const etats: EtatAffiche[] = []
      if (verrouillee) etats.push({ kind: 'navy', texte: 'Verrouillée par un appel écrit' })
      if (ecartBaseDeclaree(cle)) etats.push({ kind: 'amber', texte: 'Écart avec la base déclarée' })
      return {
        id: cle.id,
        code: cle.code,
        libelle: cle.libelle,
        nombreLots: cle.lots.length,
        total: cle.totalTantiemes,
        baseDeclaree: cle.baseDeclaree ?? null,
        verrouillee,
        etats,
        lots: cle.lots.map((l) => ({ lotId: l.lotId, numero: numeroDe.get(l.lotId) ?? '?', tantiemes: l.tantiemes })),
      }
    })
}
