import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { listerArretes } from '@/lib/administrateur-judiciaire/db/rapprochements'
import { marquerReleveAnnule } from '@/lib/administrateur-judiciaire/db/releves-importes'
import { repoEcritures } from '@/lib/administrateur-judiciaire/db/repositories'
import type { OptionsEcriture } from '@/lib/administrateur-judiciaire/db/repository'
import { ajDb, type Ecriture, type ImportGardeEnregistre } from '@/lib/administrateur-judiciaire/db/schema'
import { constaterAnnulationImport, type ConstatAnnulationImport } from '@/lib/administrateur-judiciaire/domain/import/annulation-import'
import {
  constaterAnnulation,
  ecrituresContraires,
  validerSaisieAnnulation,
  type ConstatAnnulation,
  type EntreeConstatAnnulation,
  type SaisieAnnulation,
} from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'
import { estReleveAnnule, type ImportGarde } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { soldeOuvertureEnregistre } from '@/lib/administrateur-judiciaire/domain/solde-ouverture-compte'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Annulation d'un relevé importé par erreur, dans la base locale (décision du 28/11/2026 du référent métier, point
 * #858 · 9, choix A). Les règles sont celles du domaine (domain/import/annulation-releve.ts) ; ici, la lecture et
 * l'écriture. Volontairement hors du store (sa forme est figée par l'oracle de la base locale), comme
 * db/rapprochements.ts et db/sinistres.ts.
 * - Une seule transaction, tout ou rien : une écriture contraire par écriture 512 et 471 du relevé, puis le relevé
 *   gardé marqué « Annulé ». Chaque écriture est tracée au journal d'activité par son repository (une création par
 *   écriture contraire, une modification du relevé avec l'état d'avant et d'après). Aucune écriture n'est modifiée ni
 *   supprimée.
 * - Le constat qui fait foi est celui fait DANS la transaction, sur ce qu'elle relit : le relevé, les écritures du
 *   journal de sa copropriété, les arrêtés de sa fiche de compte, la fiche. Une imputation, une clôture d'arrêté ou une
 *   autre annulation faite entre-temps ailleurs (autre onglet, double clic) passe avant ou après elle, jamais au milieu.
 *   Un refus lève son motif et n'écrit rien.
 * - L'état de l'écran (store) reçoit les écritures contraires une fois la transaction validée, comme l'import.
 * - Le jour de l'annulation est le jour courant de l'application (figé en démonstration) : ce n'est pas un paramètre.
 *   C'est aussi la date des écritures contraires (règle validée le 17/11/2026, J67, R121 et R122 : domaine).
 * - Le relevé gardé n'est modifié que par marquerReleveAnnule (db/releves-importes.ts), qui ne pose que `annulation`.
 * - Les arrêtés abandonnés de la fiche ne sont pas lus : ils sont hors de toute règle.
 * « Annuler tout l'import » (décision du 02/12/2026, point 913 · 4, choix A ; domain/import/annulation-import.ts) : tous
 * les relevés en place d'un même fichier, dans UNE transaction. Chaque relevé y est écrit comme s'il était annulé seul
 * (ecrireAnnulation) ; un refus, ou une erreur au milieu, ne laisse rien d'écrit. Les relevés du fichier déjà annulés sont
 * laissés de côté. Un relevé gardé avant `importId` n'a pas d'import connu : il ne s'annule que seul.
 * Aucune migration : `annulation` est un champ non indexé du relevé gardé et de l'écriture (base en version 5, inchangée).
 * Décision du 02/12/2026 du référent métier (point #913 · 5, choix A) : un import CSV gardé s'annule ici de même, par
 * « Annuler ce relevé » : mêmes lectures, même constat, mêmes refus, mêmes écritures contraires.
 */

const INTROUVABLE = 'Relevé introuvable pour cette copropriété.'
const IMPORT_INTROUVABLE = 'Import introuvable pour cette copropriété.'

/** Constat d'une annulation, avec le relevé gardé qu'il concerne. */
export interface ControleAnnulation extends ConstatAnnulation {
  releve: ImportGardeEnregistre
}

/** Constat de l'annulation de tout un import, avec le nombre de ses relevés déjà annulés, laissés de côté. */
export interface ControleAnnulationImport extends ConstatAnnulationImport {
  dejaAnnules: number
}

/** Tables lues par le constat, écrites par l'annulation. */
const tables = () => [ajDb.relevesImportes, ajDb.ecritures, ajDb.journaux, ajDb.rapprochements, ajDb.banques, ajDb.activityLog]

/** Écritures du journal et relevés gardés de la copropriété. */
interface LuesDeLaCopropriete {
  ecritures: Ecriture[]
  releves: ImportGardeEnregistre[]
}

async function lireCopropriete(coproprieteId: string): Promise<LuesDeLaCopropriete> {
  const journaux = await ajDb.journaux.where('coproprieteId').equals(coproprieteId).primaryKeys()
  return {
    ecritures: await ajDb.ecritures.where('journalId').anyOf(journaux).toArray(),
    releves: await ajDb.relevesImportes.where('coproprieteId').equals(coproprieteId).toArray(),
  }
}

/** Ce que le constat d'un relevé demande : les arrêtés, l'état et le solde d'ouverture de sa fiche de compte sont relus. */
async function entreeDuConstat(releve: ImportGardeEnregistre, { ecritures, releves }: LuesDeLaCopropriete): Promise<EntreeConstatAnnulation> {
  const { arretes, illisibles } = await listerArretes(releve.banqueId),
    compte = await ajDb.banques.get(releve.banqueId)
  return {
    releve,
    ecritures,
    arretes,
    illisibles,
    compteCloture: compte?.actif === false,
    soldeOuverture: compte ? soldeOuvertureEnregistre(compte) : null,
    autresReleves: releves,
  }
}

/** Relit ce que le constat demande et le rend avec les écritures du journal. À appeler dans une transaction. */
async function constater(coproprieteId: string, releveId: string): Promise<{ controle: ControleAnnulation; ecritures: Ecriture[] }> {
  const releve = await ajDb.relevesImportes.get(releveId)
  if (releve?.coproprieteId !== coproprieteId) throw new Error(INTROUVABLE)
  const lues = await lireCopropriete(coproprieteId)
  return { controle: { ...constaterAnnulation(await entreeDuConstat(releve, lues)), releve }, ecritures: lues.ecritures }
}

/** Le même constat pour tous les relevés en place d'un import, dans l'ordre du fichier. À appeler dans une transaction. */
async function constaterImport(coproprieteId: string, importId: string): Promise<{ controle: ControleAnnulationImport; ecritures: Ecriture[] }> {
  const lues = await lireCopropriete(coproprieteId),
    duFichier = importId ? lues.releves.filter((releve) => releve.importId === importId).sort((a, b) => a.rang - b.rang) : []
  if (duFichier.length === 0) throw new Error(IMPORT_INTROUVABLE)
  const entrees: EntreeConstatAnnulation[] = []
  for (const releve of duFichier) if (!estReleveAnnule(releve)) entrees.push(await entreeDuConstat(releve, lues))
  return { controle: { ...constaterAnnulationImport(entrees), dejaAnnules: duFichier.length - entrees.length }, ecritures: lues.ecritures }
}

/**
 * Constat en lecture seule, pour dire un refus avant d'ouvrir la confirmation. Lève « Relevé introuvable pour cette
 * copropriété. » pour un relevé inconnu ou d'une autre copropriété ; tout autre refus est rendu dans `refus`.
 */
export async function controlerAnnulationReleve(coproprieteId: string, releveId: string): Promise<ControleAnnulation> {
  return ajDb.transaction('r', tables(), async () => (await constater(coproprieteId, releveId)).controle)
}

/** Constat en lecture seule de l'annulation de tout un import. Lève « Import introuvable pour cette copropriété. ». */
export async function controlerAnnulationImport(coproprieteId: string, importId: string): Promise<ControleAnnulationImport> {
  return ajDb.transaction('r', tables(), async () => (await constaterImport(coproprieteId, importId)).controle)
}

export interface AnnulationFaite {
  /** Relevé gardé, marqué « Annulé ». */
  releve: ImportGardeEnregistre
  /** Écritures contraires passées (512 puis 471). */
  contraires: Ecriture[]
}

interface AnnulationAEcrireEnBase {
  releve: ImportGarde
  constat: Pick<ConstatAnnulation, 'lignes' | 'aVentiler'>
  /** Écritures du journal de la copropriété, telles que le constat les a lues. */
  ecritures: readonly Ecriture[]
  saisie: ReturnType<typeof validerSaisieAnnulation>
  actor: string | null
}

/** Écrit l'annulation d'un relevé dont le constat n'a pas de refus. À appeler dans la transaction du constat. */
async function ecrireAnnulation({ releve, constat, ecritures, saisie, actor }: AnnulationAEcrireEnBase): Promise<AnnulationFaite> {
  const { motif, precision } = saisie,
    contraires: Ecriture[] = []
  for (const contraire of ecrituresContraires(ecritures, releve, { le: AUJOURDHUI_ISO, motif }))
    contraires.push(await repoEcritures.create(contraire, { actor }))
  const annule = await marquerReleveAnnule(
    releve.id,
    { le: AUJOURDHUI_ISO, motif, precision, lignes: constat.lignes, aVentiler: constat.aVentiler },
    { actor },
  )
  return { releve: annule, contraires }
}

/** L'état de l'écran reçoit les écritures contraires, une fois la transaction validée. */
function ajouterAuStore(contraires: readonly Ecriture[]): void {
  useDonneesStore.setState((etat) => ({ ecritures: [...etat.ecritures, ...contraires] }))
}

/**
 * Annule un relevé importé par erreur (voir l'en-tête). Lève le motif du refus, sans rien écrire : saisie incomplète,
 * relevé introuvable, déjà annulé, ou tout refus du domaine.
 */
export async function annulerReleveImporte(
  coproprieteId: string,
  releveId: string,
  saisie: SaisieAnnulation,
  options: OptionsEcriture = {},
): Promise<AnnulationFaite> {
  const valide = validerSaisieAnnulation(saisie),
    actor = options.actor ?? null
  const faite = await ajDb.transaction('rw', tables(), async () => {
    const { controle, ecritures } = await constater(coproprieteId, releveId)
    if (controle.refus) throw new Error(controle.refus)
    return ecrireAnnulation({ releve: controle.releve, constat: controle, ecritures, saisie: valide, actor })
  })
  ajouterAuStore(faite.contraires)
  return faite
}

export interface AnnulationImportFaite {
  /** Relevés gardés, marqués « Annulé », dans l'ordre du fichier. */
  releves: ImportGardeEnregistre[]
  /** Écritures contraires passées, relevé par relevé. */
  contraires: Ecriture[]
}

/**
 * Annule tous les relevés en place d'un import, avec un seul motif (voir l'en-tête). Lève le motif du refus, sans rien
 * écrire : saisie incomplète, import introuvable, moins de deux relevés en place, ou un relevé refusé.
 */
export async function annulerImport(
  coproprieteId: string,
  importId: string,
  saisie: SaisieAnnulation,
  options: OptionsEcriture = {},
): Promise<AnnulationImportFaite> {
  const valide = validerSaisieAnnulation(saisie),
    actor = options.actor ?? null
  const faites = await ajDb.transaction('rw', tables(), async () => {
    const { controle, ecritures } = await constaterImport(coproprieteId, importId)
    if (controle.refus) throw new Error(controle.refus)
    const annulations: AnnulationFaite[] = []
    for (const { releve, constat } of controle.releves) annulations.push(await ecrireAnnulation({ releve, constat, ecritures, saisie: valide, actor }))
    return annulations
  })
  const contraires = faites.flatMap((faite) => faite.contraires)
  ajouterAuStore(contraires)
  return { releves: faites.map((faite) => faite.releve), contraires }
}
