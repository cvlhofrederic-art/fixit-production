import { dateIsoVersFr, estDateIsoValide } from '@/lib/administrateur-judiciaire/domain/dates'
import type { EcheanceAppelSuivie } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import {
  creerCompteCoproprietaire,
  creerPosition,
  estQualiteCopropriete,
  type CompteCoproprietaire,
  type Identite,
  type Position,
} from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { serieSuivante } from '@/lib/administrateur-judiciaire/domain/migration-d2'
import type { CleRepartition } from '@/lib/administrateur-judiciaire/domain/repartition-appels'
import type { LotLu } from '@/lib/administrateur-judiciaire/domain/saisie-lots'

/**
 * Rattachement minimal d'un lot sans copropriétaire à une personne déjà enregistrée (écran « Lots & copropriétaires » en
 * données réelles, décision du 18/12/2026). Plan pur : l'écriture (db/lots.ts) le calcule et l'applique dans une seule
 * transaction. Sans ce rattachement, un lot saisi à l'écran n'a ni position ni compte et bloque l'appel de toute clé qui
 * le contient (repartition-appels.avisDAppel : lot sans compte).
 *
 * Ce qui est créé : une position « Copropriétaire », part 1/1, « En place », à la date d'entrée saisie (elle choisit le
 * redevable de chaque appel : aucune valeur par défaut). Compte : celui que la personne tient déjà seule en place sur un
 * autre lot du syndicat, s'il est unique (D2 : une dette = un compte) ; sinon un compte créé, libellé au nom de la
 * personne, avec la série suivante du syndicat (migration-d2.serieSuivante : comptes en base et séries que le journal
 * garde, jamais redonnées).
 *
 * Refus, rien n'est planifié : date d'entrée invalide, ou postérieure au jour de la saisie (relecture du 19/12/2026 : la
 * position serait « En place » sans l'être ce jour et le lot resterait « sans copropriétaire ») ; lot qui a déjà une
 * position de copropriété non sortie à cette date (indivision, démembrement et vente ne se saisissent pas ici) ;
 * ancienne fiche du lot pas encore reprise (la reprise créerait un second compte) ; date d'entrée antérieure ou égale à l'exigibilité d'un appel déjà écrit sur une clé qui
 * contient le lot (la répartition relue de cet appel changerait : compte en écart, postes-comptes.ts) ; série illisible
 * dans le syndicat ou plus de série libre, quand un compte est à créer.
 *
 * Un rattachement ne se corrige pas ; fait par erreur, il s'annule à l'écran tant que rien ne s'appuie dessus
 * (annulation-rattachement.ts, décision du 22/12/2026).
 */

export interface EntreeRattachement {
  lot: LotLu
  identite: Identite
  /** Date d'entrée saisie (AAAA-MM-JJ). */
  dateEntree: string
  /** Jour de la saisie (AAAA-MM-JJ) : une date d'entrée postérieure est refusée. */
  aujourdhui: string
  /** Positions des lots du syndicat. */
  positions: readonly Position[]
  /** Comptes copropriétaires du syndicat. */
  comptes: readonly CompteCoproprietaire[]
  /** Séries prises dans le syndicat (comptes en base et journal), normalisées ; « illisible » : inconnues. */
  seriesPrises: ReadonlySet<string> | 'illisible'
  cles: readonly CleRepartition[]
  echeances: readonly EcheanceAppelSuivie[]
  /** Anciennes fiches copropriétaire du lot pas encore reprises en identité, compte et position. */
  fichesNonReprises: number
  /** Identifiants à poser sur le compte (s'il est créé) et sur la position. */
  ids: { compte: string; position: string }
}

export interface PlanRattachement {
  /** Compte à créer ; null : la position prend un compte existant de la personne. */
  compte: CompteCoproprietaire | null
  position: Position
}

/** Refus tant qu'une ancienne fiche du lot n'est pas reprise (la reprise créerait un second compte pour ce lot). */
export const MESSAGE_FICHE_NON_REPRISE =
  'Une ancienne fiche de ce lot n’est pas encore reprise\u00A0: reprendre les fiches d’abord (la reprise créerait un second compte pour ce lot).'

/** Refus d'un lot qui a déjà un copropriétaire, dit par la fenêtre avant toute date. */
export const MESSAGE_LOT_DEJA_PRIS =
  'Ce lot a déjà un copropriétaire\u00A0: indivision, démembrement et vente ne se saisissent pas encore ici.'

/** Refus d'un lot qui a déjà un copropriétaire à la date d'entrée. */
export const MESSAGE_LOT_DEJA_TENU =
  'Ce lot a déjà un copropriétaire en place à cette date\u00A0: indivision, démembrement et vente ne se saisissent pas encore ici.'

/** Refus d'une date d'entrée postérieure au jour, que la fenêtre dit dès la saisie ; null : pas de refus à ce titre. */
export const refusDateAVenir = (dateEntree: string, aujourdhui: string): string | null =>
  dateEntree > aujourdhui
    ? `Date d’entrée postérieure à ce jour (${dateIsoVersFr(aujourdhui)})\u00A0: un copropriétaire à venir ne se rattache pas encore ici. Vérifier la date saisie.`
    : null

const SERIE_ILLISIBLE = 'Série illisible sur un compte copropriétaire du syndicat\u00A0: à corriger avant de rattacher un copropriétaire.'
const SERIE_EPUISEE = 'Plus de numéro de série libre pour un compte de ce syndicat.'

/** Position de copropriété pas encore sortie à la date (en place, ou à venir). */
const tientLeLot = (p: Position, lotId: string, date: string): boolean =>
  p.lotId === lotId && estQualiteCopropriete(p.qualite) && (p.dateSortie === null || date < p.dateSortie)

const estEntier = (p: Position): boolean => p.qualite === 'Copropriétaire' && p.part?.numerateur === 1 && p.part.denominateur === 1

/**
 * Compte que la personne tient déjà SEULE dans le syndicat : elle est « Copropriétaire » 1/1, non sortie, d'un autre lot
 * dont elle est la seule position de copropriété non sortie, et ces lots n'ont qu'un compte, connu du syndicat. Sinon null.
 */
export function compteDejaTenu(
  identiteId: string,
  lotId: string,
  positions: readonly Position[],
  comptes: readonly CompteCoproprietaire[],
): CompteCoproprietaire | null {
  const ouvertes = positions.filter((p) => estQualiteCopropriete(p.qualite) && p.dateSortie === null && p.statut !== 'Sorti')
  const seules = ouvertes.filter(
    (p) => p.identiteId === identiteId && p.lotId !== lotId && estEntier(p) && ouvertes.filter((autre) => autre.lotId === p.lotId).length === 1,
  )
  const ids = [...new Set(seules.map((p) => p.compteId))]
  if (ids.length !== 1) return null
  return comptes.find((c) => c.id === ids[0]) ?? null
}

/** Série du compte à créer ; refus : série illisible dans le syndicat, plus de série libre. */
export function serieDuCompteACreer(seriesPrises: ReadonlySet<string> | 'illisible'): string {
  if (seriesPrises === 'illisible') throw new Error(SERIE_ILLISIBLE)
  const serie = serieSuivante(seriesPrises)
  if (serie === null) throw new Error(SERIE_EPUISEE)
  return serie
}

/** Plan du rattachement : le compte à créer (ou null) et la position ; voir l'en-tête pour les refus. */
export function planifierRattachement(entree: EntreeRattachement): PlanRattachement {
  const { lot, identite, dateEntree } = entree
  if (!estDateIsoValide(dateEntree)) throw new Error('Date d’entrée attendue.')
  const refusDate = refusDateAVenir(dateEntree, entree.aujourdhui)
  if (refusDate) throw new Error(refusDate)
  if (entree.positions.some((p) => tientLeLot(p, lot.id, dateEntree))) throw new Error(MESSAGE_LOT_DEJA_TENU)
  if (entree.fichesNonReprises > 0) throw new Error(MESSAGE_FICHE_NON_REPRISE)
  const clesDuLot = new Set(entree.cles.filter((c) => c.lots.some((l) => l.lotId === lot.id)).map((c) => c.id))
  const ecrites = entree.echeances
    .filter((e) => e.traitementId !== null && e.traitementId !== undefined && clesDuLot.has(e.cleId) && dateEntree <= e.exigibilite)
    .sort((a, b) => b.exigibilite.localeCompare(a.exigibilite))
  if (ecrites.length > 0)
    throw new Error(
      `Un appel déjà écrit, exigible le ${dateIsoVersFr(ecrites[0].exigibilite)}, porte sur ce lot\u00A0: une entrée à cette date ou avant changerait sa répartition. Choisir une date d’entrée postérieure.`,
    )
  const existant = compteDejaTenu(identite.id, lot.id, entree.positions, entree.comptes)
  const compte = existant
    ? null
    : creerCompteCoproprietaire({ id: entree.ids.compte, coproprieteId: lot.coproprieteId, serie: serieDuCompteACreer(entree.seriesPrises), libelle: identite.nom })
  const position = creerPosition({
    id: entree.ids.position,
    identiteId: identite.id,
    lotId: lot.id,
    compteId: (existant ?? compte)?.id ?? null,
    qualite: 'Copropriétaire',
    part: { numerateur: 1, denominateur: 1 },
    statut: 'En place',
    dateEntree,
    dateSortie: null,
  })
  return { compte, position }
}
