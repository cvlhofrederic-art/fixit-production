'use client'

import { CODE_CLE_GENERALE } from '@/lib/administrateur-judiciaire/db/appels-de-fonds'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { echeancesAppelDuSyndicat } from '@/lib/administrateur-judiciaire/db/echeances-appel'
import { genererId } from '@/lib/administrateur-judiciaire/db/ids'
import { repoClesRepartition, repoComptesCoproprietaires, repoLots, repoPositions } from '@/lib/administrateur-judiciaire/db/repositories'
import type { OptionsEcriture } from '@/lib/administrateur-judiciaire/db/repository'
import {
  ajDb,
  type CleRepartitionEnregistree,
  type CompteCoproprietaireEnregistre,
  type IdentiteEnregistree,
  type Lot,
  type PositionEnregistree,
} from '@/lib/administrateur-judiciaire/db/schema'
import {
  MESSAGE_RATTACHEMENT_ABSENT,
  citationsDesTables,
  identifiantsSuivis,
  planifierAnnulation,
  refusAnnulation,
  type EntreeAnnulation,
} from '@/lib/administrateur-judiciaire/domain/annulation-rattachement'
import { estQualiteCopropriete } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import { idsMigration, seriesDesComptes, seriesDuJournal } from '@/lib/administrateur-judiciaire/domain/migration-d2'
import {
  MESSAGE_FICHE_NON_REPRISE,
  MESSAGE_LOT_DEJA_PRIS,
  compteDejaTenu,
  planifierRattachement,
  serieDuCompteACreer,
  type EntreeRattachement,
} from '@/lib/administrateur-judiciaire/domain/rattachement-lot'
import {
  cleVerrouillee,
  corrigerCle,
  ecartsQuotePartEtCleGenerale,
  validerNouvelleCle,
  type EcartCleGenerale,
  type SaisieCle,
} from '@/lib/administrateur-judiciaire/domain/saisie-cles'
import { validerLot, type SaisieLot } from '@/lib/administrateur-judiciaire/domain/saisie-lots'

/**
 * Écran « Lots & copropriétaires » en données réelles (décision du 18/12/2026) : écritures d'un lot, d'une clé de
 * répartition, du rattachement minimal d'un lot à un copropriétaire et de son annulation, et leurs lectures. Hors du
 * store (aucune action ajoutée : sa forme est figée par l'oracle de la base locale), comme db/sinistres.ts ; chaque
 * écriture dans une transaction qui relit et contrôle tout (une erreur n'écrit rien), comme db/appels-de-fonds.ts. Les
 * écritures passent par les repositories : champs de suivi et journal d'activité posés par eux (le journal est dans chaque
 * transaction).
 *
 * L'écran décide du mode : ce fichier ne lit pas le mode actif ; en démonstration, l'écran d'origine n'appelle rien ici.
 * Les refus sont des phrases complètes, affichées mot pour mot par un toast.
 *
 * Unicité du numéro de lot : contrôlée dans la transaction d'écriture, après normalisation (saisie-lots.ts) ; deux
 * écritures de l'écran, même lancées ensemble ou depuis deux onglets, se suivent, la seconde voit la première. Pas d'index
 * unique : une montée de version échouerait sur des doublons déjà importés.
 * Limite connue : l'import de la liste des copropriétaires (db/donnees-store.ts) cherche le lot dans le store en mémoire,
 * hors transaction ; un lot créé dans un autre onglet depuis le chargement peut être doublé par l'import. Le contrôle
 * « numéros en double » de l'écran le montre.
 *
 * Verrou d'une clé : relu dans la transaction (saisie-cles.cleVerrouillee), pas seulement à l'écran.
 * Pas de suppression de lot ni de clé ici.
 */

export interface OptionsEnregistrement extends OptionsEcriture {
  /** Ligne existante à corriger ; absent ou null : création. */
  id?: string | null
}

const LOT_INTROUVABLE = 'Lot introuvable dans ce syndicat.'

/** Lignes du store avec le lot enregistré : remplacé s'il y est déjà, ajouté sinon. */
const remplacerOuAjouter = (lots: Lot[], enregistre: Lot): Lot[] =>
  lots.some((l) => l.id === enregistre.id) ? lots.map((l) => (l.id === enregistre.id ? enregistre : l)) : [...lots, enregistre]

/**
 * Crée ou corrige un lot du syndicat, puis rafraîchit le store. Corriger la quote-part d'un lot ne modifie aucune clé de
 * répartition. Refus, rien n'est écrit : syndicat inconnu, lot d'un autre syndicat, saisie invalide ou numéro déjà pris
 * (validerLot).
 */
export async function enregistrerLot(coproprieteId: string, saisie: SaisieLot, { id = null, actor = null }: OptionsEnregistrement = {}): Promise<Lot> {
  const enregistre = await ajDb.transaction('rw', ajDb.coproprietes, ajDb.lots, ajDb.activityLog, async () => {
    if (!(await ajDb.coproprietes.get(coproprieteId))) throw new Error('Copropriété introuvable.')
    const lots = await ajDb.lots.where('coproprieteId').equals(coproprieteId).toArray()
    if (id !== null && !lots.some((l) => l.id === id)) throw new Error(LOT_INTROUVABLE)
    const { numero, tantiemes, type, usageEtatDescriptif } = validerLot(
      saisie,
      lots.filter((l) => l.id !== id).map((l) => l.numero),
    )
    if (id !== null)
      return repoLots.update(id, { numero, tantiemes, type: type ?? undefined, usageEtatDescriptif: usageEtatDescriptif ?? undefined }, { actor })
    return repoLots.create({ coproprieteId, numero, tantiemes, ...(type ? { type } : {}), ...(usageEtatDescriptif ? { usageEtatDescriptif } : {}) }, { actor })
  })
  useDonneesStore.setState((etat) => ({ lots: remplacerOuAjouter(etat.lots, enregistre) }))
  return enregistre
}

/**
 * Crée ou corrige une clé de répartition du syndicat. Refus, rien n'est écrit : clé d'un autre syndicat, saisie invalide
 * (validerNouvelleCle), correction des lots d'une clé qu'un appel écrit utilise (corrigerCle : verrou relu ici).
 */
export function enregistrerCle(coproprieteId: string, saisie: SaisieCle, { id = null, actor = null }: OptionsEnregistrement = {}): Promise<CleRepartitionEnregistree> {
  return ajDb.transaction('rw', ajDb.lots, ajDb.clesRepartition, ajDb.echeancesAppel, ajDb.activityLog, async () => {
    const [lotsDuSyndicat, cles] = await Promise.all([
      ajDb.lots.where('coproprieteId').equals(coproprieteId).toArray(),
      ajDb.clesRepartition.where('coproprieteId').equals(coproprieteId).toArray(),
    ])
    if (id === null) {
      const { id: nouvelId, ...cle } = validerNouvelleCle(saisie, { id: genererId(), coproprieteId, codesPris: cles.map((c) => c.code), lotsDuSyndicat })
      return repoClesRepartition.create(cle, { id: nouvelId, actor })
    }
    const avant = cles.find((c) => c.id === id)
    if (!avant) throw new Error('Clé de répartition introuvable dans ce syndicat.')
    const verrouillee = cleVerrouillee(avant, await echeancesAppelDuSyndicat(coproprieteId))
    const { libelle, lots, totalTantiemes, baseDeclaree } = corrigerCle(avant, saisie, { verrouillee, lotsDuSyndicat })
    return repoClesRepartition.update(id, { libelle, lots, totalTantiemes, baseDeclaree }, { actor })
  })
}

export interface SaisieRattachement {
  lotId: string
  /** Personne déjà enregistrée (table des identités, commune au cabinet). */
  identiteId: string
  /** Date d'entrée (AAAA-MM-JJ), obligatoire, sans valeur par défaut. */
  dateEntree: string
}

/** Tables que lit le rattachement : la transaction qui l'appelle doit toutes les comprendre. */
const tablesDuRattachement = () => [
  ajDb.lots,
  ajDb.identites,
  ajDb.positions,
  ajDb.comptesCoproprietaires,
  ajDb.coproprietaires,
  ajDb.clesRepartition,
  ajDb.echeancesAppel,
  ajDb.activityLog,
]

/** Anciennes fiches du lot que la reprise n'a pas encore converties (aucune de leurs lignes D2, ni en base ni au journal). */
async function fichesNonReprisesDuLot(lotId: string): Promise<number> {
  const fiches = (await ajDb.coproprietaires.where('lotId').equals(lotId).toArray()) as unknown as { id?: unknown }[]
  const idsDe = (fiche: { id?: unknown }): string[] => (typeof fiche.id === 'string' && fiche.id.trim() ? Object.values(idsMigration(fiche.id)) : [])
  const candidats = fiches.flatMap(idsDe)
  if (candidats.length === 0) return fiches.length
  const [identites, positions, comptes, journal] = await Promise.all([
    ajDb.identites.bulkGet(candidats),
    ajDb.positions.bulkGet(candidats),
    ajDb.comptesCoproprietaires.bulkGet(candidats),
    ajDb.activityLog.where('entiteId').anyOf(candidats).toArray(),
  ])
  const connus = new Set<string>([...[...identites, ...positions, ...comptes].flatMap((ligne) => (ligne ? [ligne.id] : [])), ...journal.map((e) => e.entiteId)])
  return fiches.filter((fiche) => !idsDe(fiche).some((ligneId) => connus.has(ligneId))).length
}

interface LectureRattachement extends Omit<EntreeRattachement, 'dateEntree' | 'aujourdhui' | 'ids' | 'comptes'> {
  comptes: CompteCoproprietaireEnregistre[]
}

/** Tout ce que le plan du rattachement consulte, relu dans la transaction de l'appelant. */
async function lireRattachement(coproprieteId: string, lotId: string, identiteId: string): Promise<LectureRattachement> {
  const lot = await ajDb.lots.get(lotId)
  if (lot?.coproprieteId !== coproprieteId) throw new Error(LOT_INTROUVABLE)
  const identite = await ajDb.identites.get(identiteId)
  if (!identite) throw new Error('Personne introuvable.')
  const lotIds = (await ajDb.lots.where('coproprieteId').equals(coproprieteId).toArray()).map((l) => l.id)
  const [positions, comptes, journalComptes, cles, echeances, fichesNonReprises] = await Promise.all([
    ajDb.positions.where('lotId').anyOf(lotIds).toArray(),
    ajDb.comptesCoproprietaires.where('coproprieteId').equals(coproprieteId).toArray(),
    // Séries sorties (compte supprimé ou renuméroté), gardées par le journal des comptes : jamais redonnées.
    ajDb.activityLog.where('entite').equals('comptesCoproprietaires').toArray(),
    ajDb.clesRepartition.where('coproprieteId').equals(coproprieteId).toArray(),
    echeancesAppelDuSyndicat(coproprieteId),
    fichesNonReprisesDuLot(lotId),
  ])
  const { seriesPrises, seriesIllisibles } = seriesDesComptes([...comptes, ...seriesDuJournal(journalComptes).filter((s) => s.coproprieteId === coproprieteId)])
  return {
    lot,
    identite,
    positions,
    comptes,
    seriesPrises: seriesIllisibles.has(coproprieteId) ? 'illisible' : (seriesPrises.get(coproprieteId) ?? new Set<string>()),
    cles,
    echeances,
    fichesNonReprises,
  }
}

export interface ResultatRattachement {
  /** Compte de la position : créé, ou celui que la personne tenait déjà. */
  compte: CompteCoproprietaireEnregistre
  position: PositionEnregistree
  compteCree: boolean
}

/**
 * Rattache un lot sans copropriétaire à une personne déjà enregistrée : une position « Copropriétaire » 1/1 en place, sur
 * le compte que la personne tient déjà seule dans le syndicat, sinon sur un compte créé (rattachement-lot.ts). Refus du
 * plan : rien n'est écrit. `aujourdhui` : jour de la saisie, donné par l'écran (une date d'entrée postérieure est refusée).
 */
export function rattacherCoproprietaire(
  coproprieteId: string,
  { lotId, identiteId, dateEntree }: SaisieRattachement,
  { aujourdhui, actor = null }: OptionsEcriture & { aujourdhui: string },
): Promise<ResultatRattachement> {
  return ajDb.transaction('rw', tablesDuRattachement(), async () => {
    const lu = await lireRattachement(coproprieteId, lotId, identiteId)
    const plan = planifierRattachement({ ...lu, dateEntree, aujourdhui, ids: { compte: genererId(), position: genererId() } })
    let compte = lu.comptes.find((c) => c.id === plan.position.compteId)
    if (plan.compte) {
      const { id, ...donnees } = plan.compte
      compte = await repoComptesCoproprietaires.create(donnees, { id, actor })
    }
    if (!compte) throw new Error('Compte copropriétaire introuvable.')
    const compteCree = plan.compte !== null
    const { id, ...donnees } = plan.position
    // Marque sans laquelle ce rattachement ne s'annulerait pas (annulation-rattachement.ts).
    const position = await repoPositions.create({ ...donnees, rattachement: { compteCree } }, { id, actor })
    return { compte, position, compteCree }
  })
}

/**
 * Tables où l'annulation ne cherche pas de citation : positions et comptes, que le plan consulte lui-même ; personnes et
 * anciennes fiches, qui restent ; journal d'activité, historique gardé. Toute autre table est parcourue.
 */
const HORS_DES_CITATIONS = new Set(['positions', 'comptesCoproprietaires', 'identites', 'coproprietaires', 'activityLog'])

interface LectureAnnulation extends EntreeAnnulation {
  position: PositionEnregistree
  compte: CompteCoproprietaireEnregistre | null
}

/** Tout ce que le plan de l'annulation consulte, pour des positions du syndicat, relu dans la transaction de l'appelant. */
async function lireAnnulations(coproprieteId: string, aAnnuler: readonly PositionEnregistree[]): Promise<LectureAnnulation[]> {
  const [positions, comptes, cles, echeances, pieces, tables] = await Promise.all([
    ajDb.positions.toArray(),
    ajDb.comptesCoproprietaires.where('coproprieteId').equals(coproprieteId).toArray(),
    ajDb.clesRepartition.where('coproprieteId').equals(coproprieteId).toArray(),
    echeancesAppelDuSyndicat(coproprieteId),
    ajDb.traitements.where('coproprieteId').equals(coproprieteId).toArray(),
    Promise.all(ajDb.tables.filter((t) => !HORS_DES_CITATIONS.has(t.name)).map(async (t) => [t.name, (await t.toArray()) as unknown[]] as const)),
  ])
  const lues = aAnnuler.map((position) => ({ position, compte: comptes.find((c) => c.id === position.compteId) ?? null }))
  const citations = citationsDesTables(
    tables,
    coproprieteId,
    lues.map(({ position, compte }) => identifiantsSuivis(position, compte)),
  )
  return lues.map((lue) => ({ ...lue, positions, cles, echeances, pieces, citations }))
}

export interface ResultatAnnulation {
  /** Position retirée. */
  position: PositionEnregistree
  compte: CompteCoproprietaireEnregistre
  /** Vrai : le compte est retiré avec la position ; faux : il reste. */
  compteRetire: boolean
}

/**
 * Annule un rattachement fait par erreur à l'écran (décision du 22/12/2026, point 1043 · Q26) : retire la position, et le
 * compte s'il a été créé par ce rattachement et que plus rien ne l'utilise ; la personne reste. Refus du plan
 * (annulation-rattachement.ts) : rien n'est écrit. Désigné par sa position, et non par son lot : un onglet resté sur
 * l'ancienne liste n'annule pas le rattachement qui a suivi. Le journal d'activité garde les deux lignes retirées.
 */
export function annulerRattachement(coproprieteId: string, positionId: string, { actor = null }: OptionsEcriture = {}): Promise<ResultatAnnulation> {
  return ajDb.transaction('rw', ajDb.tables, async () => {
    const position = await ajDb.positions.get(positionId)
    if (!position) throw new Error(MESSAGE_RATTACHEMENT_ABSENT)
    if ((await ajDb.lots.get(position.lotId))?.coproprieteId !== coproprieteId) throw new Error(LOT_INTROUVABLE)
    const [lue] = await lireAnnulations(coproprieteId, [position])
    const plan = planifierAnnulation(lue)
    if (!lue.compte) throw new Error('Compte copropriétaire introuvable.')
    await repoPositions.remove(plan.positionId, { actor })
    if (plan.compteId) await repoComptesCoproprietaires.remove(plan.compteId, { actor })
    return { position, compte: lue.compte, compteRetire: plan.compteId !== null }
  })
}

/** Rattachement que l'écran propose d'annuler, et ce que l'annulation ferait de son compte. */
export interface RattachementAnnulable {
  positionId: string
  lotId: string
  identiteId: string
  dateEntree: string
  /** Série du compte de la position. */
  serie: string
  /** Vrai : compte créé par ce rattachement ; faux : compte repris, que la personne tenait déjà. */
  compteCree: boolean
  /** Vrai : le compte serait retiré avec la position. */
  compteRetire: boolean
}

/** Annulations proposées par l'écran, et motif des autres. */
export interface AnnulationsLues {
  possibles: RattachementAnnulable[]
  /** Par lot : motif pour lequel son rattachement, fait à l'écran, ne s'annule plus (décision du 28/12/2026, point 1110-7). */
  motifs: ReadonlyMap<string, string>
}

/**
 * Rattachements du syndicat faits à l'écran : ceux qui s'annulent aujourd'hui, et pourquoi les autres ne s'annulent plus.
 * Même lecture et mêmes refus que l'écriture, sans rien écrire. Une position venue d'ailleurs (reprise des fiches, import)
 * n'est dans aucune des deux listes : l'écran n'a jamais proposé de l'annuler.
 */
export function lireAnnulationsPossibles(coproprieteId: string): Promise<AnnulationsLues> {
  return ajDb.transaction('r', ajDb.tables, async () => {
    const lotIds = (await ajDb.lots.where('coproprieteId').equals(coproprieteId).toArray()).map((l) => l.id)
    const marquees = (await ajDb.positions.where('lotId').anyOf(lotIds).toArray()).filter((p) => p.rattachement)
    const possibles: RattachementAnnulable[] = []
    const motifs = new Map<string, string>()
    // Aucun rattachement de l'écran : les autres tables ne sont pas lues.
    if (marquees.length === 0) return { possibles, motifs }
    for (const lue of await lireAnnulations(coproprieteId, marquees)) {
      const { position, compte } = lue
      const refus = refusAnnulation(lue)
      if (refus !== null) motifs.set(position.lotId, refus)
      else if (compte)
        possibles.push({
          positionId: position.id,
          lotId: position.lotId,
          identiteId: position.identiteId,
          dateEntree: position.dateEntree,
          serie: compte.serie,
          compteCree: position.rattachement?.compteCree === true,
          compteRetire: planifierAnnulation(lue).compteId !== null,
        })
    }
    return { possibles, motifs }
  })
}

/** Compte que prendrait le rattachement : celui que la personne tient déjà, ou la série du compte à créer. */
export interface CompteDuRattachement {
  existant: CompteCoproprietaireEnregistre | null
  serie: string | null
}

/**
 * Ce que le rattachement ferait du compte, sans rien écrire (la fenêtre l'annonce avant l'enregistrement). Refus, comme
 * à l'écriture : lot qui a un copropriétaire sans date de sortie (entré depuis un autre onglet, décision du 22/12/2026) ;
 * ancienne fiche du lot non reprise ; série illisible ou épuisée quand un compte est à créer.
 */
export function lireCompteDuRattachement(coproprieteId: string, lotId: string, identiteId: string): Promise<CompteDuRattachement> {
  return ajDb.transaction('r', tablesDuRattachement(), async () => {
    const lu = await lireRattachement(coproprieteId, lotId, identiteId)
    if (lu.positions.some((p) => p.lotId === lotId && estQualiteCopropriete(p.qualite) && p.dateSortie === null)) throw new Error(MESSAGE_LOT_DEJA_PRIS)
    if (lu.fichesNonReprises > 0) throw new Error(MESSAGE_FICHE_NON_REPRISE)
    const tenu = compteDejaTenu(identiteId, lotId, lu.positions, lu.comptes)
    const existant = tenu ? (lu.comptes.find((c) => c.id === tenu.id) ?? null) : null
    return existant ? { existant, serie: null } : { existant: null, serie: serieDuCompteACreer(lu.seriesPrises) }
  })
}

/** Personnes enregistrées (identités, communes au cabinet), par nom puis prénom. */
export async function lireIdentitesDuCabinet(): Promise<IdentiteEnregistree[]> {
  const identites = await ajDb.identites.toArray()
  return identites.sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || (a.prenom ?? '').localeCompare(b.prenom ?? '', 'fr') || a.id.localeCompare(b.id))
}

/**
 * Écarts entre la quote-part des parties communes des lots et la clé générale « 001 » du syndicat, et son verrou. Lue par
 * l'écran de reprise après un import de la liste : l'import corrige la quote-part des lots, jamais une clé ; l'écart est
 * signalé, la clé n'est pas modifiée. Sans clé générale : aucun écart.
 */
export function lireEcartsCleGenerale(coproprieteId: string): Promise<{ ecarts: EcartCleGenerale[]; verrouillee: boolean }> {
  return ajDb.transaction('r', ajDb.lots, ajDb.clesRepartition, ajDb.echeancesAppel, async () => {
    const cle = (await ajDb.clesRepartition.where('[coproprieteId+code]').equals([coproprieteId, CODE_CLE_GENERALE]).first()) ?? null
    if (!cle) return { ecarts: [], verrouillee: false }
    const lots = await ajDb.lots.where('coproprieteId').equals(coproprieteId).toArray()
    return { ecarts: ecartsQuotePartEtCleGenerale(lots, cle), verrouillee: cleVerrouillee(cle, await echeancesAppelDuSyndicat(coproprieteId)) }
  })
}
