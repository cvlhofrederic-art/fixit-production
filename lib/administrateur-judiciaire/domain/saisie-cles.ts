import type { EcheanceAppelSuivie } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import { formatNombre, lotDansUnePhrase } from '@/lib/administrateur-judiciaire/domain/format'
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
 * les lignes de budget le portent). Base déclarée : facultative à la saisie, comparée au total des lots par l'écran.
 *
 * Avant l'écriture d'un appel (relecture du 19/12/2026, anomaliesClesDeLAppel) : l'appel répartit le montant entier sur
 * les lots de la clé. Une clé dont le total diffère de sa base déclarée, ou une clé générale « 001 » encore libre où manque
 * un lot du syndicat, ferait porter la part manquante aux autres lots, sur leurs comptes : l'appel est refusé tant que la
 * clé ou sa base n'est pas corrigée. La saisie de la clé reste libre : la fenêtre avertit, l'appel refuse.
 */

/** Code de la clé générale (Gestéam : clé « 001 » ; db/appels-de-fonds.CODE_CLE_GENERALE, que le domaine ne peut pas importer). */
const CODE_GENERALE = '001'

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
  'Clé utilisée par un appel écrit\u00A0: ses lots et leurs tantièmes ne se corrigent plus ici. Pour une nouvelle répartition (décision d’assemblée ou de justice), créer une nouvelle clé et l’utiliser aux appels suivants. Ce n’est pas un avis juridique.'

/** Vrai si une échéance du syndicat sur cette clé porte une écriture d'appel. */
export const cleVerrouillee = (cle: Pick<CleRepartition, 'id' | 'coproprieteId'>, echeances: readonly EcheanceAppelSuivie[]): boolean =>
  echeances.some((e) => e.coproprieteId === cle.coproprieteId && e.cleId === cle.id && e.traitementId !== null && e.traitementId !== undefined)

const entierPositif = (valeur: unknown): valeur is number => Number.isInteger(valeur) && (valeur as number) > 0

function verifierLibelleEtBase(saisie: SaisieCle): { libelle: string; baseDeclaree: number | null } {
  const libelle = saisie.libelle.trim()
  if (!libelle) throw new Error('Libellé de la clé attendu.')
  if (saisie.baseDeclaree !== null && !entierPositif(saisie.baseDeclaree))
    throw new Error(`Base déclarée invalide (${String(saisie.baseDeclaree)})\u00A0: un nombre entier positif est attendu, ou rien.`)
  return { libelle, baseDeclaree: saisie.baseDeclaree }
}

/** Lots de la saisie contrôlés : du seul syndicat, sans doublon, tantièmes entiers positifs ; au moins un. */
function verifierLots(code: string, lots: readonly LotCle[], coproprieteId: string, lotsDuSyndicat: readonly LotLu[]): void {
  if (lots.length === 0) throw new Error(`Clé ${code}\u00A0: au moins un lot avec ses tantièmes est attendu.`)
  const parId = new Map(lotsDuSyndicat.filter((l) => l.coproprieteId === coproprieteId).map((l) => [l.id, l]))
  const vus = new Set<string>()
  for (const { lotId, tantiemes } of lots) {
    const lot = parId.get(lotId)
    if (!lot) throw new Error(`Clé ${code}\u00A0: un lot choisi n’appartient pas à ce syndicat.`)
    const nom = lotDansUnePhrase(lot.numero.trim())
    if (vus.has(lotId)) throw new Error(`Clé ${code}\u00A0: le ${nom} est cité deux fois.`)
    vus.add(lotId)
    if (!entierPositif(tantiemes)) throw new Error(`Clé ${code}\u00A0: tantièmes invalides pour le ${nom}\u00A0: un nombre entier positif est attendu.`)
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
  if (!/^\d{3}$/.test(code)) throw new Error(`Code de clé «\u00A0${code}\u00A0»\u00A0: trois chiffres attendus (ex. 002).`)
  if (ctx.codesPris.includes(code)) throw new Error(`La clé «\u00A0${code}\u00A0» existe déjà dans ce syndicat.`)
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
  if (saisie.code.trim() !== avant.code) throw new Error('Le code d’une clé ne se modifie pas\u00A0: les échéances déjà enregistrées le portent.')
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
 * l'import corrige la quote-part des lots, jamais une clé. Les trois cas sont nommés à part (relecture du 19/12/2026) :
 * quote-part différente, lot absent de la clé (il n'est pas appelé sur cette clé), lot de la clé absent de la liste. Le
 * message ne dit pas que l'import a créé l'écart : il peut lui être antérieur.
 */
export function phraseEcartsApresImport(ecarts: readonly EcartCleGenerale[]): string {
  const differents = ecarts.filter((e) => e.numero !== null && e.dansLaCle !== null).length
  const absents = ecarts.filter((e) => e.numero !== null && e.dansLaCle === null).length
  const horsListe = ecarts.filter((e) => e.numero === null).length
  const s = (n: number): string => (n > 1 ? 's' : '')
  const cas = [
    differents > 0 ? `${differents} lot${s(differents)} dont la quote-part diffère de la clé` : null,
    absents > 0
      ? `${absents} lot${s(absents)} absent${s(absents)} de la clé (${absents > 1 ? 'ils ne sont pas appelés' : 'il n’est pas appelé'} sur cette clé)`
      : null,
    horsListe > 0 ? `${horsListe} lot${s(horsListe)} de la clé absent${s(horsListe)} de la liste des lots` : null,
  ].filter(Boolean)
  return `Clé ${CODE_GENERALE}, non modifiée par l’import\u00A0: ${cas.join('\u00A0; ')}. À voir dans «\u00A0Lots & copropriétaires\u00A0».`
}

/** Lots du syndicat absents d'une clé générale « 001 », par numéro ; toute autre clé : aucun (elle peut ne viser qu'une partie des lots). */
export function lotsAbsentsDeLaCleGenerale<L extends Pick<LotLu, 'id' | 'numero'>>(cle: Pick<CleRepartition, 'code' | 'lots'>, lotsDuSyndicat: readonly L[]): L[] {
  if (cle.code !== CODE_GENERALE) return []
  const dansLaCle = new Set(cle.lots.map((l) => l.lotId))
  return lotsDuSyndicat.filter((l) => !dansLaCle.has(l.id)).sort((a, b) => a.numero.localeCompare(b.numero, 'fr', { numeric: true }) || a.id.localeCompare(b.id))
}

/** « Clé 001 : lot 3 absent de la clé ; sa part serait appelée aux autres lots. » (accords au pluriel). */
export function phraseLotsAbsentsDeLaCle(code: string, absents: readonly Pick<LotLu, 'numero'>[]): string {
  const plusieurs = absents.length > 1
  const noms = absents.map((l) => lotDansUnePhrase(l.numero.trim())).join(', ')
  return `Clé ${code}\u00A0: ${noms} absent${plusieurs ? 's' : ''} de la clé\u00A0; ${plusieurs ? 'leur' : 'sa'} part serait appelée aux autres lots.`
}

const OU_CORRIGER = 'dans «\u00A0Lots & copropriétaires\u00A0».'

/**
 * Anomalies des clés des échéances à appeler, en phrases complètes : chacune bloque l'écriture de l'appel (écran « Appels
 * de fonds » : affichées avant « Écrire l'appel » ; db/appels-de-fonds.ecrireAppelDeFonds : refus dans la transaction).
 * - total des lots différent de la base déclarée : toujours (la base déclarée reste corrigible, même clé verrouillée) ;
 * - clé « 001 » où manque un lot du syndicat : tant que la clé est libre (elle se corrige). Une clé déjà verrouillée par
 *   un appel écrit ne se corrige plus : un lot créé depuis ne bloque pas les appels suivants, l'écran « Lots &
 *   copropriétaires » le signale (« absent de la clé »).
 * Une clé par phrase et par motif, dans l'ordre des échéances ; clé inconnue : rien ici (anomalie de l'avis).
 */
export function anomaliesClesDeLAppel({
  aAppeler,
  cles,
  lots,
  echeances,
}: {
  /** Échéances de l'appel à écrire. */
  aAppeler: readonly Pick<EcheanceAppelSuivie, 'cleId'>[]
  cles: readonly CleAvecBase[]
  /** Lots du syndicat. */
  lots: readonly Pick<LotLu, 'id' | 'numero'>[]
  /** Toutes les échéances du syndicat (verrou des clés). */
  echeances: readonly EcheanceAppelSuivie[]
}): string[] {
  const anomalies: string[] = []
  for (const cleId of new Set(aAppeler.map((e) => e.cleId))) {
    const cle = cles.find((c) => c.id === cleId)
    if (!cle) continue
    const ecart = ecartBaseDeclaree(cle)
    if (ecart)
      anomalies.push(
        `Clé ${cle.code}\u00A0: ses lots totalisent ${formatNombre(ecart.total)} tantièmes pour une base déclarée de ${formatNombre(ecart.base)}\u00A0; l’appel serait réparti sur ${formatNombre(ecart.total)}. Corriger la clé ou sa base déclarée ${OU_CORRIGER}`,
      )
    const absents = cleVerrouillee(cle, echeances) ? [] : lotsAbsentsDeLaCleGenerale(cle, lots)
    if (absents.length > 0) anomalies.push(`${phraseLotsAbsentsDeLaCle(cle.code, absents)} ${absents.length > 1 ? 'Les ajouter' : 'L’ajouter'} à la clé ${OU_CORRIGER}`)
  }
  return anomalies
}
