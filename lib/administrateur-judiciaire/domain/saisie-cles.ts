import type { EcheanceAppelSuivie } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import { lotDansUnePhrase } from '@/lib/administrateur-judiciaire/domain/format'
import { creerCleRepartition, type CleRepartition, type LotCle } from '@/lib/administrateur-judiciaire/domain/repartition-appels'
import { trierLotsParNumero, type LotLu } from '@/lib/administrateur-judiciaire/domain/saisie-lots'

/**
 * Clés de répartition saisies à l'écran « Lots & copropriétaires » en données réelles (décision du 18/12/2026).
 * Fonctions pures. Une clé recopie une catégorie de charges de l'état de répartition du règlement : le logiciel ne fixe
 * aucune quote-part et n'attribue à personne le pouvoir de la modifier.
 *
 * Verrou : les postes d'un appel écrit se relisent sur la clé enregistrée (postes-comptes.ts), et les plus forts restes
 * se départagent par l'ordre des lots de la clé (repartition-appels.repartir). Dès qu'une échéance du syndicat sur cette
 * clé porte une écriture (traitementId non nul : « Appelé », ou « Annulé » par l'écriture contraire), ses lots, leurs
 * tantièmes et leur ordre sont figés ; le libellé et la base déclarée, sans effet sur les comptes, restent corrigibles.
 * Avant (« Prévu », « En attente », « Annulé » avant tout appel, « Appelé » à 0 € sans écriture), la correction est libre,
 * et l'ordre d'origine des lots est conservé : un lot ajouté va à la fin.
 *
 * Code : trois chiffres, unique dans le syndicat, jamais modifié après la création (les identifiants des échéances et
 * les lignes de budget le portent). Base déclarée : facultative, non bloquante, comparée au total des lots par l'écran.
 */

/** Clé avec sa base déclarée (champ facultatif, non indexé, de la table des clés). */
export type CleAvecBase = CleRepartition & { baseDeclaree?: number | null }

export interface SaisieCle {
  code: string
  libelle: string
  /** Base de la clé telle que l'état de répartition la donne ; null : non saisie. */
  baseDeclaree: number | null
  lots: LotCle[]
}

/** Refus de toute correction des lots d'une clé verrouillée, affiché tel quel (texte soumis au référent métier). */
export const MESSAGE_CLE_VERROUILLEE =
  'Clé utilisée par un appel écrit : ses lots et leurs tantièmes ne se corrigent plus ici. Pour une nouvelle répartition (décision d’assemblée ou de justice), créer une nouvelle clé et l’utiliser aux appels suivants. Ce n’est pas un avis juridique.'

/** Vrai si une échéance du syndicat sur cette clé porte une écriture d'appel. */
export const cleVerrouillee = (cle: Pick<CleRepartition, 'id' | 'coproprieteId'>, echeances: readonly EcheanceAppelSuivie[]): boolean =>
  echeances.some((e) => e.coproprieteId === cle.coproprieteId && e.cleId === cle.id && e.traitementId !== null && e.traitementId !== undefined)

const entierPositif = (valeur: unknown): valeur is number => Number.isInteger(valeur) && (valeur as number) > 0

function verifierLibelleEtBase(saisie: SaisieCle): { libelle: string; baseDeclaree: number | null } {
  const libelle = saisie.libelle.trim()
  if (!libelle) throw new Error('Libellé de la clé attendu.')
  if (saisie.baseDeclaree !== null && !entierPositif(saisie.baseDeclaree))
    throw new Error(`Base déclarée invalide (${String(saisie.baseDeclaree)}) : un nombre entier positif est attendu, ou rien.`)
  return { libelle, baseDeclaree: saisie.baseDeclaree }
}

/** Lots de la saisie contrôlés : du seul syndicat, sans doublon, tantièmes entiers positifs ; au moins un. */
function verifierLots(code: string, lots: readonly LotCle[], coproprieteId: string, lotsDuSyndicat: readonly LotLu[]): void {
  if (lots.length === 0) throw new Error(`Clé ${code} : au moins un lot avec ses tantièmes est attendu.`)
  const parId = new Map(lotsDuSyndicat.filter((l) => l.coproprieteId === coproprieteId).map((l) => [l.id, l]))
  const vus = new Set<string>()
  for (const { lotId, tantiemes } of lots) {
    const lot = parId.get(lotId)
    if (!lot) throw new Error(`Clé ${code} : un lot choisi n’appartient pas à ce syndicat.`)
    const nom = lotDansUnePhrase(lot.numero.trim())
    if (vus.has(lotId)) throw new Error(`Clé ${code} : le ${nom} est cité deux fois.`)
    vus.add(lotId)
    if (!entierPositif(tantiemes)) throw new Error(`Clé ${code} : tantièmes invalides pour le ${nom} : un nombre entier positif est attendu.`)
  }
}

/**
 * Nouvelle clé contrôlée, ses lots rangés par numéro de lot (comme la clé générale tirée des lots). Refus : code qui
 * n'a pas trois chiffres ou déjà pris, libellé vide, base déclarée invalide, lots invalides (verifierLots).
 */
export function validerNouvelleCle(
  saisie: SaisieCle,
  ctx: { id: string; coproprieteId: string; codesPris: readonly string[]; lotsDuSyndicat: readonly LotLu[] },
): CleAvecBase {
  const code = saisie.code.trim()
  if (!/^\d{3}$/.test(code)) throw new Error(`Code de clé « ${code} » : trois chiffres attendus (ex. 002).`)
  if (ctx.codesPris.includes(code)) throw new Error(`La clé « ${code} » existe déjà dans ce syndicat.`)
  const { libelle, baseDeclaree } = verifierLibelleEtBase(saisie)
  verifierLots(code, saisie.lots, ctx.coproprieteId, ctx.lotsDuSyndicat)
  const rang = new Map(trierLotsParNumero(ctx.lotsDuSyndicat).map((l, i) => [l.id, i]))
  const lots = [...saisie.lots].sort((a, b) => (rang.get(a.lotId) ?? 0) - (rang.get(b.lotId) ?? 0)).map(({ lotId, tantiemes }) => ({ lotId, tantiemes }))
  return { ...creerCleRepartition({ id: ctx.id, coproprieteId: ctx.coproprieteId, code, libelle, lots }), baseDeclaree }
}

const memesLots = (a: readonly LotCle[], b: readonly LotCle[]): boolean =>
  a.length === b.length && a.every((l, i) => l.lotId === b[i].lotId && l.tantiemes === b[i].tantiemes)

/**
 * Clé corrigée. Le code ne change jamais. Clé verrouillée : toute différence de lots, de tantièmes ou d'ordre avec la clé
 * enregistrée est refusée (MESSAGE_CLE_VERROUILLEE) ; libellé et base déclarée acceptés. Clé libre : lots contrôlés,
 * ordre d'origine conservé, lots ajoutés à la fin (par numéro de lot entre eux).
 */
export function corrigerCle(avant: CleAvecBase, saisie: SaisieCle, ctx: { verrouillee: boolean; lotsDuSyndicat: readonly LotLu[] }): CleAvecBase {
  if (saisie.code.trim() !== avant.code) throw new Error('Le code d’une clé ne se modifie pas : les échéances déjà enregistrées le portent.')
  const { libelle, baseDeclaree } = verifierLibelleEtBase(saisie)
  if (ctx.verrouillee) {
    if (!memesLots(avant.lots, saisie.lots)) throw new Error(MESSAGE_CLE_VERROUILLEE)
    return { ...avant, libelle, baseDeclaree }
  }
  verifierLots(avant.code, saisie.lots, avant.coproprieteId, ctx.lotsDuSyndicat)
  const saisis = new Map(saisie.lots.map((l) => [l.lotId, l.tantiemes]))
  const gardes = avant.lots.flatMap((l) => (saisis.has(l.lotId) ? [{ lotId: l.lotId, tantiemes: saisis.get(l.lotId) as number }] : []))
  const dejaLa = new Set(avant.lots.map((l) => l.lotId))
  const rang = new Map(trierLotsParNumero(ctx.lotsDuSyndicat).map((l, i) => [l.id, i]))
  const ajoutes = saisie.lots
    .filter((l) => !dejaLa.has(l.lotId))
    .sort((a, b) => (rang.get(a.lotId) ?? 0) - (rang.get(b.lotId) ?? 0))
    .map(({ lotId, tantiemes }) => ({ lotId, tantiemes }))
  const { id, coproprieteId, code } = avant
  return { ...avant, ...creerCleRepartition({ id, coproprieteId, code, libelle, lots: [...gardes, ...ajoutes] }), baseDeclaree }
}

/**
 * Code proposé pour une nouvelle clé : « 001 » tant qu'elle n'existe pas, sinon le code à la suite du plus grand ; après
 * 999, le premier code libre ; aucun : vide.
 */
export function codeSuivant(codesPris: readonly string[]): string {
  const pris = new Set(codesPris)
  const code = (n: number): string => String(n).padStart(3, '0')
  if (!pris.has('001')) return '001'
  const max = Math.max(0, ...codesPris.filter((c) => /^\d{3}$/.test(c)).map(Number))
  for (let n = max + 1; n <= 999; n++) if (!pris.has(code(n))) return code(n)
  for (let n = 1; n <= 999; n++) if (!pris.has(code(n))) return code(n)
  return ''
}

/** Écart entre le total des lots de la clé et sa base déclarée ; null sans base déclarée ou sans écart. */
export function ecartBaseDeclaree(cle: CleAvecBase): { total: number; base: number } | null {
  const base = cle.baseDeclaree ?? null
  return base === null || base === cle.totalTantiemes ? null : { total: cle.totalTantiemes, base }
}

export interface EcartCleGenerale {
  lotId: string
  /** Numéro du lot ; null : lot de la clé absent de la liste des lots. */
  numero: string | null
  /** Quote-part des parties communes enregistrée sur le lot (numérateur) ; null : lot absent ou sans quote-part valide. */
  quotePart: number | null
  /** Tantièmes du lot dans la clé « 001 » ; null : lot absent de la clé. */
  dansLaCle: number | null
}

/**
 * Écarts entre la quote-part des parties communes de chaque lot et ses tantièmes dans la clé générale « 001 » : valeur
 * différente, lot absent de la clé, lot de la clé absent de la liste. Signalés, jamais corrigés : les deux données ont
 * chacune leur source. Lots de la liste par numéro, puis lots de la clé absents de la liste. Sans clé : rien.
 */
export function ecartsQuotePartEtCleGenerale(lots: readonly LotLu[], cleGenerale: CleRepartition | null): EcartCleGenerale[] {
  if (!cleGenerale) return []
  const dansLaCle = new Map(cleGenerale.lots.map((l) => [l.lotId, l.tantiemes]))
  const ecarts: EcartCleGenerale[] = []
  for (const lot of trierLotsParNumero(lots)) {
    const quotePart = entierPositif(lot.tantiemes?.numerateur) ? lot.tantiemes.numerateur : null
    const tantiemes = dansLaCle.get(lot.id) ?? null
    if (quotePart !== tantiemes) ecarts.push({ lotId: lot.id, numero: lot.numero, quotePart, dansLaCle: tantiemes })
  }
  const connus = new Set(lots.map((l) => l.id))
  for (const l of cleGenerale.lots) if (!connus.has(l.lotId)) ecarts.push({ lotId: l.lotId, numero: null, quotePart: null, dansLaCle: l.tantiemes })
  return ecarts
}

/**
 * Message affiché après un import de la liste des copropriétaires quand des lots sont en écart avec la clé « 001 » :
 * l'import corrige la quote-part des lots, jamais une clé.
 */
export const phraseEcartsApresImport = (nombre: number): string =>
  `${nombre} lot${nombre > 1 ? 's' : ''} dont la quote-part diffère de la clé 001 : la clé n’a pas été modifiée. À voir dans « Lots & copropriétaires ».`
