import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import type { EcheanceAppelSuivie } from '@/lib/administrateur-judiciaire/domain/echeancier-appels'
import type { CompteCoproprietaire, Position } from '@/lib/administrateur-judiciaire/domain/identites-positions'
import type { RepriseSoldeCompte } from '@/lib/administrateur-judiciaire/domain/migration-d2'
import type { CleRepartition } from '@/lib/administrateur-judiciaire/domain/repartition-appels'
import { planDuCompte } from '@/lib/administrateur-judiciaire/domain/verrou-saisie'

/**
 * Annulation d'un rattachement fait par erreur à l'écran « Lots & copropriétaires » (décision du 22/12/2026, point
 * 1043 · Q26, choix A). Plan pur, comme celui du rattachement (rattachement-lot.ts) : l'écriture (db/lots.ts) relit la
 * base, le calcule et l'applique dans une seule transaction.
 *
 * Ce qui est retiré : la position ; et le compte, si CE rattachement l'a créé et qu'aucune autre position ne le porte.
 * Un compte repris, déjà tenu par la personne, reste. La personne reste toujours. Le numéro du compte retiré n'est pas
 * redonné : le journal d'activité garde sa série (migration-d2.seriesDuJournal).
 *
 * N'est annulable qu'un rattachement né de cet écran : la position porte sa marque (MarqueRattachement). Sans marque
 * (reprise des fiches, import, rattachement enregistré avant cette marque), refus.
 *
 * Refus, dans le doute, dès que quelque chose a pu s'appuyer sur la position ou sur son compte, repris ou créé :
 * - appel déjà écrit (traitementId non nul, annulé depuis ou non) sur une clé qui contient le lot, exigible le jour de
 *   l'entrée ou après : la date d'entrée choisit le redevable (repartition-appels.avisDAppel). Clé introuvable : refus ;
 * - écriture du journal des traitements : le compte y est nommé par sa série (segment.plan.série.0), pas par son
 *   identifiant ;
 * - solde repris de l'ancienne fiche ; position modifiée depuis ; compte à retirer modifié depuis ;
 * - toute ligne d'une autre table qui cite la position, le compte ou l'ancienne fiche du compte (relances et écritures
 *   bancaires d'avant D2), et toute ligne du syndicat, ou sans syndicat, qui cite la personne (courriers). Ce relevé lit
 *   toutes les tables (citationsDesTables), sans liste à tenir : une table à venir est couverte.
 */

/** Marque d'un rattachement fait à l'écran « Lots & copropriétaires », posée sur sa position à la création. */
export interface MarqueRattachement {
  /** Vrai : ce rattachement a créé le compte de la position ; faux : il a repris un compte existant. */
  compteCree: boolean
}

interface Suivi {
  createdAt: string
  updatedAt: string
}
export type PositionRattachee = Position & Suivi & { rattachement?: MarqueRattachement | null }
export type CompteRattache = CompteCoproprietaire & Suivi & { reprise?: Pick<RepriseSoldeCompte, 'coproprietaireId' | 'soldeDuCentimes'> | null }

/** Tables (par leur nom) qui citent chaque identifiant suivi. */
export type Citations = ReadonlyMap<string, ReadonlySet<string>>

export interface EntreeAnnulation {
  position: PositionRattachee
  /** Compte de la position ; null : introuvable. */
  compte: CompteRattache | null
  /** Positions du cabinet : une autre position sur le même compte le garde. */
  positions: readonly Position[]
  cles: readonly CleRepartition[]
  echeances: readonly EcheanceAppelSuivie[]
  /** Pièces du journal des traitements du syndicat. */
  pieces: readonly { traitement: { mouvements: readonly { compte: string }[] } }[]
  citations: Citations
}

export interface PlanAnnulation {
  /** Position à retirer. */
  positionId: string
  /** Compte à retirer ; null : il reste. */
  compteId: string | null
}

/** Refus d'une position qui n'est plus en base (annulée depuis un autre onglet). */
export const MESSAGE_RATTACHEMENT_ABSENT = 'Ce rattachement n’existe plus\u00A0: il a déjà été annulé.'

const compteRetire = ({ position, compte, positions }: EntreeAnnulation): boolean =>
  compte !== null && position.rattachement?.compteCree === true && !positions.some((p) => p.id !== position.id && p.compteId === compte.id)

const modifieDepuis = (ligne: Suivi): boolean => ligne.updatedAt !== ligne.createdAt

/** Dernière exigibilité d'un appel écrit que cette position a pu servir à répartir, ou null. */
function dernierAppelEcrit({ position, cles, echeances }: EntreeAnnulation): string | null {
  const sansLeLot = new Set(cles.filter((c) => !c.lots.some((l) => l.lotId === position.lotId)).map((c) => c.id))
  const exigibilites = echeances.flatMap((e) =>
    e.traitementId !== null && e.traitementId !== undefined && !sansLeLot.has(e.cleId) && position.dateEntree <= e.exigibilite ? [e.exigibilite] : [],
  )
  exigibilites.sort((a, b) => b.localeCompare(a))
  return exigibilites[0] ?? null
}

/** Compte de copropriétaire (450 et ses sous-comptes, 459) de cette série dans une pièce du syndicat. */
const mouvemente = (serie: string, pieces: EntreeAnnulation['pieces']): boolean =>
  pieces.some((p) => p.traitement.mouvements.some((m) => m.compte.split('.')[2] === serie && planDuCompte(m.compte).startsWith('45')))

/** Phrase du refus pour la première table qui cite la position, son compte, l'ancienne fiche ou la personne. */
function refusDesCitations({ position, compte, citations }: EntreeAnnulation, serie: string): string | null {
  const { liens, personne } = identifiantsSuivis(position, compte)
  const tables = new Set([...liens, personne].flatMap((id) => [...(citations.get(id) ?? [])]))
  if (tables.has('encaissements')) return `Un encaissement porte déjà sur le compte ${serie}.`
  if (tables.has('impayes')) return `Une relance porte déjà sur le compte ${serie}.`
  if (tables.has('ecritures')) return `Une écriture porte déjà sur le compte ${serie}.`
  if (tables.has('courriers')) return 'Un courrier vise déjà cette personne.'
  return tables.size > 0 ? `Une autre donnée enregistrée s’appuie déjà sur ce rattachement ou sur le compte ${serie}.` : null
}

/** Motif pour lequel ce rattachement ne s'annule pas (voir l'en-tête) ; null : il est annulable. */
export function refusAnnulation(entree: EntreeAnnulation): string | null {
  const { position, compte } = entree
  if (!position.rattachement) return 'Ce copropriétaire ne vient pas d’un rattachement fait à cet écran\u00A0: il ne se retire pas ici.'
  if (!compte) return 'Compte copropriétaire introuvable.'
  if (modifieDepuis(position)) return 'Ce rattachement a été modifié depuis son enregistrement.'
  const appel = dernierAppelEcrit(entree)
  if (appel) return `Un appel déjà écrit, exigible le ${dateIsoVersFr(appel)}, porte sur ce lot.`
  if (mouvemente(compte.serie, entree.pieces)) return `Une écriture porte déjà sur le compte ${compte.serie}.`
  if (compte.reprise && compte.reprise.soldeDuCentimes !== 0) return `Le compte ${compte.serie} porte un solde repris de l’ancienne fiche.`
  const citee = refusDesCitations(entree, compte.serie)
  if (citee) return citee
  return compteRetire(entree) && modifieDepuis(compte) ? `Le compte ${compte.serie} a été modifié depuis ce rattachement.` : null
}

/** Plan de l'annulation : la position à retirer et le compte à retirer avec elle (ou null) ; lève le refus. */
export function planifierAnnulation(entree: EntreeAnnulation): PlanAnnulation {
  const refus = refusAnnulation(entree)
  if (refus) throw new Error(refus)
  return { positionId: entree.position.id, compteId: compteRetire(entree) ? entree.position.compteId : null }
}

/** Identifiants d'un rattachement à chercher dans les autres tables. */
export interface IdentifiantsSuivis {
  /** Position, compte, ancienne fiche du compte et son compte 450 d'avant D2 : cités où que ce soit. */
  liens: string[]
  /** Personne, commune au cabinet : citée par une ligne du syndicat, ou sans syndicat. */
  personne: string
}

export function identifiantsSuivis(position: Position, compte: CompteRattache | null): IdentifiantsSuivis {
  const fiche = compte?.reprise?.coproprietaireId
  return { liens: [position.id, ...(compte ? [compte.id] : []), ...(fiche ? [fiche, `450-${fiche}`] : [])], personne: position.identiteId }
}

/** Passe chaque texte et chaque nom de champ d'une ligne, à toute profondeur. */
function parcourir(valeur: unknown, noter: (texte: string) => void): void {
  if (typeof valeur === 'string') noter(valeur)
  else if (valeur !== null && typeof valeur === 'object')
    for (const [champ, contenu] of Object.entries(valeur)) {
      noter(champ)
      parcourir(contenu, noter)
    }
}

/** Tables qui citent les identifiants suivis, en un seul passage sur toutes les lignes données. */
export function citationsDesTables(
  tables: Iterable<readonly [nom: string, lignes: readonly unknown[]]>,
  coproprieteId: string,
  suivis: readonly IdentifiantsSuivis[],
): Citations {
  const liens = new Set(suivis.flatMap((s) => s.liens))
  const personnes = new Set(suivis.map((s) => s.personne))
  const citations = new Map<string, Set<string>>()
  for (const [nom, lignes] of tables)
    for (const ligne of lignes) {
      const syndicat = (ligne as { coproprieteId?: unknown }).coproprieteId ?? coproprieteId
      parcourir(ligne, (texte) => {
        if (liens.has(texte) || (syndicat === coproprieteId && personnes.has(texte))) citations.set(texte, (citations.get(texte) ?? new Set()).add(nom))
      })
    }
  return citations
}
