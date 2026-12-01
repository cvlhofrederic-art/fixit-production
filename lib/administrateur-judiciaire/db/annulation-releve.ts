import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { listerArretes } from '@/lib/administrateur-judiciaire/db/rapprochements'
import { marquerReleveAnnule } from '@/lib/administrateur-judiciaire/db/releves-importes'
import { repoEcritures } from '@/lib/administrateur-judiciaire/db/repositories'
import type { OptionsEcriture } from '@/lib/administrateur-judiciaire/db/repository'
import { ajDb, type Ecriture, type ReleveImporteEnregistre } from '@/lib/administrateur-judiciaire/db/schema'
import {
  constaterAnnulation,
  ecrituresContraires,
  validerSaisieAnnulation,
  type ConstatAnnulation,
  type SaisieAnnulation,
} from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'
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
 * Aucune migration : `annulation` est un champ non indexé du relevé gardé et de l'écriture (base en version 5, inchangée).
 */

const INTROUVABLE = 'Relevé introuvable pour cette copropriété.'

/** Constat d'une annulation, avec le relevé gardé qu'il concerne. */
export interface ControleAnnulation extends ConstatAnnulation {
  releve: ReleveImporteEnregistre
}

/** Tables lues par le constat, écrites par l'annulation. */
const tables = () => [ajDb.relevesImportes, ajDb.ecritures, ajDb.journaux, ajDb.rapprochements, ajDb.banques, ajDb.activityLog]

/** Relit ce que le constat demande et le rend avec les écritures du journal. À appeler dans une transaction. */
async function constater(coproprieteId: string, releveId: string): Promise<{ controle: ControleAnnulation; ecritures: Ecriture[] }> {
  const releve = await ajDb.relevesImportes.get(releveId)
  if (releve?.coproprieteId !== coproprieteId) throw new Error(INTROUVABLE)
  const journaux = await ajDb.journaux.where('coproprieteId').equals(coproprieteId).primaryKeys(),
    ecritures = await ajDb.ecritures.where('journalId').anyOf(journaux).toArray(),
    { arretes, illisibles } = await listerArretes(releve.banqueId),
    compte = await ajDb.banques.get(releve.banqueId),
    autresReleves = await ajDb.relevesImportes.where('coproprieteId').equals(coproprieteId).toArray()
  const constat = constaterAnnulation({ releve, ecritures, arretes, illisibles, compteCloture: compte?.actif === false, autresReleves })
  return { controle: { ...constat, releve }, ecritures }
}

/**
 * Constat en lecture seule, pour dire un refus avant d'ouvrir la confirmation. Lève « Relevé introuvable pour cette
 * copropriété. » pour un relevé inconnu ou d'une autre copropriété ; tout autre refus est rendu dans `refus`.
 */
export async function controlerAnnulationReleve(coproprieteId: string, releveId: string): Promise<ControleAnnulation> {
  return ajDb.transaction('r', tables(), async () => (await constater(coproprieteId, releveId)).controle)
}

export interface AnnulationFaite {
  /** Relevé gardé, marqué « Annulé ». */
  releve: ReleveImporteEnregistre
  /** Écritures contraires passées (512 puis 471). */
  contraires: Ecriture[]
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
  const { motif, precision } = validerSaisieAnnulation(saisie),
    actor = options.actor ?? null
  const faite = await ajDb.transaction('rw', tables(), async () => {
    const { controle, ecritures } = await constater(coproprieteId, releveId)
    if (controle.refus) throw new Error(controle.refus)
    const contraires: Ecriture[] = []
    for (const contraire of ecrituresContraires(ecritures, controle.releve, { le: AUJOURDHUI_ISO, motif }))
      contraires.push(await repoEcritures.create(contraire, { actor }))
    const releve = await marquerReleveAnnule(
      releveId,
      { le: AUJOURDHUI_ISO, motif, precision, lignes: controle.lignes, aVentiler: controle.aVentiler },
      { actor },
    )
    return { releve, contraires }
  })
  useDonneesStore.setState((etat) => ({ ecritures: [...etat.ecritures, ...faite.contraires] }))
  return faite
}
